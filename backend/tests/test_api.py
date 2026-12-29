"""
API tests. They need a PostgreSQL database (DATABASE_URL) and use a new user
per test, so they never touch existing rows. External services are faked.
"""
import json
import os
import sys
import tempfile
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp()

from main import app, limiter  # noqa: E402
from services import chunker, embeddings, rag, vector_store  # noqa: E402

TEXT = b"NeuroVault stores documents. " * 60


class FakeIndex:
    def __init__(self):
        self.vectors = {}

    def upsert(self, vectors):
        self.vectors.update({v["id"]: v["metadata"] for v in vectors})

    def query(self, vector, top_k, filter, include_metadata):
        allowed = filter.get("document_id", {}).get("$in")
        hits = [m for m in self.vectors.values()
                if m["user_id"] == filter["user_id"]["$eq"]
                and (allowed is None or m["document_id"] in allowed)]
        return SimpleNamespace(matches=[SimpleNamespace(score=0.9, metadata=m) for m in hits[:top_k]])

    def delete(self, ids):
        for i in ids:
            self.vectors.pop(i, None)


class FakeGroq:
    """Records requests; answers 'Hello world' streamed or whole."""

    def __init__(self):
        self.calls, self.fail = [], False
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.fail:
            raise RuntimeError("secret provider detail")
        if not kwargs.get("stream"):
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="A summary"))])

        async def tokens():
            yield SimpleNamespace(choices=[])
            for t in ("Hello ", None, "world"):
                yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=t))])
        return tokens()


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    index, groq = FakeIndex(), FakeGroq()
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.setattr(vector_store, "_get_index", lambda: index)
    monkeypatch.setattr(rag, "_get_client", lambda: groq)
    monkeypatch.setattr(embeddings, "_encode", lambda texts: [[0.0] * 384 for _ in texts])
    return SimpleNamespace(index=index, groq=groq)


@pytest.fixture
def auth(client):
    return new_user(client)


def new_user(client):
    res = client.post("/auth/register", json={
        "email": f"{uuid.uuid4()}@example.com", "full_name": "Test User", "password": "testpass123"})
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def upload(client, auth, content=TEXT):
    res = client.post("/documents/upload", headers=auth, files={"file": ("notes.txt", content, "text/plain")})
    assert res.status_code == 202, res.text
    return res.json()["id"]


def ask(client, auth, message="Hi", **body):
    res = client.post("/chat/message", headers=auth, json={"message": message, **body})
    assert res.status_code == 200, res.text
    return [json.loads(line[6:]) for line in res.text.splitlines() if line.startswith("data: ")]


def test_health(client):
    assert client.get("/health").json() == {"status": "healthy"}


def test_register_login_and_profile(client):
    email = f"{uuid.uuid4()}@example.com"
    body = {"email": email, "full_name": "Ann", "password": "testpass123"}
    assert client.post("/auth/register", json=body).status_code == 201
    assert client.post("/auth/register", json=body).status_code == 400
    assert client.post("/auth/login", data={"username": email, "password": "wrong"}).status_code == 401
    token = client.post("/auth/login", data={"username": email, "password": "testpass123"}).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.put("/auth/me", headers=headers, json={"full_name": "Bea"}).status_code == 200
    assert client.get("/auth/me", headers=headers).json()["full_name"] == "Bea"


def test_short_password_rejected(client):
    res = client.post("/auth/register", json={"email": "a@example.com", "full_name": "A", "password": "short"})
    assert res.status_code == 422


def test_requires_login(client):
    for path in ("/documents/", "/chat/sessions", "/dashboard/stats", "/search/?q=hello"):
        assert client.get(path).status_code == 401


def test_token_signed_with_public_default_key_is_rejected(client):
    from jose import jwt
    token = jwt.encode({"sub": str(uuid.uuid4())}, "change-me-in-production", algorithm="HS256")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_document_lifecycle(client, auth, fakes):
    doc_id = upload(client, auth)
    doc = client.get("/documents/", headers=auth).json()[0]
    assert doc["status"] == "ready" and doc["chunk_count"] == len(fakes.index.vectors) > 0
    assert client.get("/search/?q=stores", headers=auth).json()["total"] > 0
    assert client.post(f"/documents/{doc_id}/summarize", headers=auth).json() == {"summary": "A summary", "partial": False}
    assert client.post(f"/documents/{doc_id}/insights", headers=auth).json() == {"insights": "A summary", "partial": False}
    assert client.get(f"/documents/{doc_id}/file", headers=auth).content == TEXT

    assert client.delete(f"/documents/{doc_id}", headers=auth).status_code == 204
    assert fakes.index.vectors == {}
    assert client.get("/search/?q=stores", headers=auth).json() == {"results": [], "query": "stores", "total": 0}


def boom(*args, **kwargs):
    raise RuntimeError("pinecone is down")


def test_document_is_kept_if_vectors_cannot_be_deleted(client, auth, fakes, monkeypatch):
    doc_id = upload(client, auth)
    with monkeypatch.context() as m:
        m.setattr(fakes.index, "delete", boom)
        res = client.delete(f"/documents/{doc_id}", headers=auth)
    assert res.status_code == 503 and "pinecone" not in res.text
    assert client.get(f"/documents/{doc_id}/file", headers=auth).content == TEXT
    # Trying again works
    assert client.delete(f"/documents/{doc_id}", headers=auth).status_code == 204
    assert not fakes.index.vectors


def test_partly_stored_document_can_be_deleted_completely(client, auth, fakes, monkeypatch):
    store = fakes.index.upsert

    def store_then_fail(vectors):
        store(vectors)
        boom()

    monkeypatch.setattr(fakes.index, "upsert", store_then_fail)
    doc_id = upload(client, auth)
    assert client.get(f"/documents/{doc_id}", headers=auth).json()["status"] == "error"
    assert fakes.index.vectors
    assert client.delete(f"/documents/{doc_id}", headers=auth).status_code == 204
    assert not fakes.index.vectors


def test_deleting_while_processing_leaves_no_vectors(client, auth, fakes, monkeypatch):
    store = fakes.index.upsert

    def delete_then_store(vectors):
        doc_id = vectors[0]["metadata"]["document_id"]
        assert client.delete(f"/documents/{doc_id}", headers=auth).status_code == 204
        store(vectors)

    monkeypatch.setattr(fakes.index, "upsert", delete_then_store)
    upload(client, auth)
    assert client.get("/documents/", headers=auth).json() == []
    assert not fakes.index.vectors


def test_summary_survives_losing_the_uploaded_file(client, auth):
    doc_id = upload(client, auth, b"Long text. " * 2000)
    for path in Path(os.environ["UPLOAD_DIR"]).iterdir():
        path.unlink()
    res = client.post(f"/documents/{doc_id}/summarize", headers=auth)
    assert res.json() == {"summary": "A summary", "partial": True}


def test_email_ignores_case(client):
    name = f"Mixed.{uuid.uuid4()}"
    body = {"email": f"{name}@Example.com", "full_name": "Ann", "password": "testpass123"}
    assert client.post("/auth/register", json=body).status_code == 201
    assert client.post("/auth/register", json={**body, "email": f"{name.lower()}@example.com"}).status_code == 400
    assert client.post("/auth/login", data={"username": f"{name.upper()}@example.com", "password": "testpass123"}).status_code == 200


def test_change_password_signs_out_other_devices(client, auth):
    change = lambda old: client.post("/auth/password", headers=auth, json={"current_password": old, "new_password": "newpass456"})
    assert change("wrong").status_code == 400
    token = change("testpass123").json()["access_token"]
    assert client.get("/auth/me", headers=auth).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_delete_account_removes_everything(client, auth, fakes):
    upload(client, auth)
    ask(client, auth)
    other = new_user(client)
    upload(client, other)
    kept = client.get("/auth/me", headers=other).json()["id"]
    delete = lambda pw: client.post("/auth/delete-account", headers=auth, json={"password": pw})
    assert delete("wrong").status_code == 400
    assert delete("testpass123").status_code == 204
    assert client.get("/auth/me", headers=auth).status_code == 401
    assert {v["user_id"] for v in fakes.index.vectors.values()} == {kept}
    assert len(client.get("/documents/", headers=other).json()) == 1


def test_account_is_kept_if_vectors_cannot_be_deleted(client, auth, fakes, monkeypatch):
    upload(client, auth)
    def boom(ids):
        raise RuntimeError("down")
    monkeypatch.setattr(fakes.index, "delete", boom)
    assert client.post("/auth/delete-account", headers=auth, json={"password": "testpass123"}).status_code == 503
    assert len(client.get("/documents/", headers=auth).json()) == 1


def test_documents_are_private(client, auth):
    doc_id = upload(client, auth)
    stored = os.listdir(os.environ["UPLOAD_DIR"])
    other = new_user(client)
    for path in (f"/documents/{doc_id}", f"/documents/{doc_id}/file"):
        assert client.get(path, headers=other).status_code == 404
    assert client.delete(f"/documents/{doc_id}", headers=other).status_code == 404
    assert all(client.get(f"/uploads/{name}").status_code == 404 for name in stored)


def test_bad_ids_are_422_not_500(client, auth):
    assert client.get("/documents/nope", headers=auth).status_code == 422
    assert client.get("/chat/sessions/nope/messages", headers=auth).status_code == 422


def test_empty_document_reports_error(client, auth):
    upload(client, auth, b"   ")
    doc = client.get("/documents/", headers=auth).json()[0]
    assert doc["status"] == "error" and "No text" in doc["error_msg"]


def test_short_document_is_still_searchable():
    assert chunker.chunk_text("Wifi code: 1234") == ["Wifi code: 1234"]


def test_chat_streams_and_persists(client, auth):
    upload(client, auth)
    events = ask(client, auth)
    assert [e["type"] for e in events] == ["sources", "token", "token", "done"]
    assert events[0]["data"]
    session_id = events[0]["session_id"]
    messages = client.get(f"/chat/sessions/{session_id}/messages", headers=auth).json()
    assert [(m["role"], m["content"]) for m in messages] == [("user", "Hi"), ("assistant", "Hello world")]
    stats = client.get("/dashboard/stats", headers=auth).json()
    assert stats["trend"][-1]["queries"] == 1 and stats["usage"]["queries_this_week"] == 1


def test_chat_uses_latest_history_and_bumps_session(client, auth, fakes):
    first = ask(client, auth, "message 0")[0]["session_id"]
    ask(client, auth, "another chat")
    for i in range(1, 9):
        ask(client, auth, f"message {i}", session_id=first)
    history = [m["content"] for m in fakes.groq.calls[-1]["messages"]]
    assert "message 7" in history and "message 0" not in history
    assert client.get("/chat/sessions", headers=auth).json()[0]["id"] == first


def test_chat_ignores_vectors_of_deleted_documents(client, auth, fakes):
    upload(client, auth)
    orphans = {f"old_{k}": {**v, "document_id": str(uuid.uuid4())} for k, v in fakes.index.vectors.items()}
    live = {v["document_id"] for v in fakes.index.vectors.values()}
    fakes.index.vectors = {**orphans, **fakes.index.vectors}
    assert {c["document_id"] for c in ask(client, auth)[0]["data"]} == live


def test_chat_error_hides_details(client, auth, fakes):
    fakes.groq.fail = True
    last = ask(client, auth)[-1]
    assert last["type"] == "error" and "secret" not in last["data"]
