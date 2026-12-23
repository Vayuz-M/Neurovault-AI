"""
Chat routes: session management + streaming RAG-powered responses.
"""
import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel, Field
from typing import List, Optional
from loguru import logger

from database import DbSession, AsyncSessionLocal
from models import ChatSession, ChatMessage, Document, UsageLog, utcnow
from utils.auth import get_current_user
from models import User
from services.embeddings import get_query_embedding
from services.vector_store import query_similar
from services.rag import stream_answer
from middleware.rate_limit import limiter

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class NewSessionRequest(BaseModel):
    title: str = Field("New Chat", min_length=1, max_length=500)


class UpdateTitleRequest(BaseModel):
    title: str = Field(min_length=1, max_length=500)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    session_id: Optional[uuid.UUID] = None
    document_ids: Optional[List[uuid.UUID]] = None   # filter to specific docs


# ── Session Endpoints ──────────────────────────────────────────────────────────

@router.post("/sessions", status_code=201)
async def create_session(
    body: NewSessionRequest,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    session = ChatSession(user_id=current_user.id, title=body.title)
    db.add(session)
    await db.flush()
    await db.refresh(session)
    return {"id": str(session.id), "title": session.title, "created_at": session.created_at.isoformat()}


@router.get("/sessions")
async def list_sessions(
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ChatSession)
        .where(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .limit(50)
    )
    sessions = result.scalars().all()
    return [
        {"id": str(s.id), "title": s.title, "created_at": s.created_at.isoformat(), "updated_at": s.updated_at.isoformat()}
        for s in sessions
    ]


@router.get("/sessions/{session_id}/messages")
async def get_session_messages(
    session_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    # Verify ownership
    result = await db.execute(
        select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Session not found")

    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    messages = result.scalars().all()
    return [
        {
            "id": str(m.id),
            "role": m.role,
            "content": m.content,
            "sources": m.sources,
            "created_at": m.created_at.isoformat(),
        }
        for m in messages
    ]


@router.delete("/sessions/{session_id}", status_code=204)
async def delete_session(
    session_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Session not found")
    await db.delete(session)


@router.put("/sessions/{session_id}/title")
async def update_session_title(
    session_id: uuid.UUID,
    body: UpdateTitleRequest,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Session not found")
    session.title = body.title
    await db.flush()
    return {"title": session.title}


# ── Chat Message Endpoint (Streaming) ─────────────────────────────────────────

@router.post("/message")
@limiter.limit("60/minute")
async def send_message(
    request: Request,
    body: ChatRequest,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """
    Send a message and get a streaming RAG-powered response.
    Creates a new session if session_id is not provided.
    """
    user_id = str(current_user.id)

    # Get or create session
    if body.session_id:
        result = await db.execute(
            select(ChatSession).where(ChatSession.id == body.session_id, ChatSession.user_id == current_user.id)
        )
        session = result.scalar_one_or_none()
        if not session:
            raise HTTPException(404, "Session not found")
    else:
        # Auto-create session with truncated message as title
        title = body.message[:60] + ("..." if len(body.message) > 60 else "")
        session = ChatSession(user_id=current_user.id, title=title)
        db.add(session)
        await db.flush()
        await db.refresh(session)

    chat_id, owner_id = session.id, current_user.id
    session_id = str(chat_id)

    # Load the most recent messages for context, oldest first
    hist_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(10)
    )
    history = [
        {"role": m.role, "content": m.content} for m in reversed(hist_result.scalars().all())
    ]

    # Only search documents that still exist, belong to this user and are ready
    doc_query = select(Document.id).where(
        Document.user_id == current_user.id, Document.status == "ready"
    )
    if body.document_ids:
        doc_query = doc_query.where(Document.id.in_(body.document_ids))
    document_ids = [str(d) for d in (await db.execute(doc_query)).scalars().all()]

    # Save user message
    user_msg = ChatMessage(
        session_id=session.id,
        user_id=current_user.id,
        role="user",
        content=body.message,
    )
    db.add(user_msg)
    await db.flush()

    # Commit before streaming so the user message is persisted
    await db.commit()

    async def event_stream():
        try:
            chunks = []
            if document_ids:
                # 1. Embed query
                query_embedding = await get_query_embedding(body.message)

                # 2. Retrieve relevant chunks
                chunks = await query_similar(
                    query_embedding=query_embedding,
                    user_id=user_id,
                    top_k=5,
                    document_ids=document_ids,
                )

            # Send sources first as a metadata event
            sources_data = json.dumps({"type": "sources", "data": chunks, "session_id": session_id})
            yield f"data: {sources_data}\n\n"

            # 3. Stream LLM response
            full_response = ""
            async for token in stream_answer(body.message, chunks, history):
                full_response += token
                token_data = json.dumps({"type": "token", "data": token})
                yield f"data: {token_data}\n\n"

            if not full_response:
                raise RuntimeError("The language model returned an empty reply")

            # 4. Persist assistant message. The request's own session is already
            # closed while the response streams, so open a new one.
            async with AsyncSessionLocal() as stream_db:
                stream_db.add(ChatMessage(
                    session_id=chat_id,
                    user_id=owner_id,
                    role="assistant",
                    content=full_response,
                    sources=chunks,
                ))
                stream_db.add(UsageLog(
                    user_id=owner_id,
                    event_type="query",
                    session_id=chat_id,
                ))
                await stream_db.execute(
                    update(ChatSession)
                    .where(ChatSession.id == chat_id)
                    .values(updated_at=utcnow())
                )
                await stream_db.commit()

            done_data = json.dumps({"type": "done", "session_id": session_id})
            yield f"data: {done_data}\n\n"

        except Exception as e:
            logger.exception(f"Streaming error: {e}")
            error_data = json.dumps({
                "type": "error",
                "session_id": session_id,
                "data": "Could not generate an answer. Please try again.",
            })
            yield f"data: {error_data}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/history")
async def get_recent_history(
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Get recent messages across all sessions."""
    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(20)
    )
    messages = result.scalars().all()
    return [
        {
            "id": str(m.id),
            "session_id": str(m.session_id),
            "role": m.role,
            "content": m.content[:200],
            "created_at": m.created_at.isoformat(),
        }
        for m in messages
    ]
