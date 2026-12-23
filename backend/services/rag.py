"""
RAG pipeline using Groq LLM + streaming.
"""
from typing import List, Dict, AsyncIterator
from config import settings

# Longer documents are summarized from their first part only
MAX_SUMMARY_CHARS = 12000

SYSTEM_PROMPT = """You are NeuroVault AI, an intelligent document assistant.
Answer questions strictly based on the provided context from the user's documents.
If the answer cannot be found in the context, say so clearly.
The app lists the source documents below your answer, so never add source tags, source numbers,
document IDs or citation markers such as [Source 1] or 【Source 1】.
When it matters which document says something, name it in plain words.
Be concise, accurate, and helpful."""


def _build_context(chunks: List[Dict]) -> str:
    parts = []
    for i, chunk in enumerate(chunks, 1):
        doc_id = chunk.get("document_id", "unknown")
        text = chunk.get("text", "")
        parts.append(f"[Source {i} | Doc: {doc_id[:8]}...]\n{text}")
    return "\n\n---\n\n".join(parts)


def _build_messages(question: str, context: str, history: List[Dict]) -> List[Dict]:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for msg in history[-6:]:
        messages.append({"role": msg["role"], "content": msg["content"]})
    user_message = f"""Context from documents:
{context}

---

Question: {question}"""
    messages.append({"role": "user", "content": user_message})
    return messages


_client = None


def _get_client():
    global _client
    if _client is None:
        from groq import AsyncGroq
        _client = AsyncGroq(api_key=settings.GROQ_API_KEY, timeout=60)
    return _client


def _model_args() -> Dict:
    args = {"model": settings.GROQ_MODEL}
    # gpt-oss models spend output tokens on reasoning before answering
    if "gpt-oss" in settings.GROQ_MODEL:
        args["reasoning_effort"] = "low"
    return args


async def stream_answer(question: str, chunks: List[Dict], history: List[Dict] = None) -> AsyncIterator[str]:
    context = _build_context(chunks)
    messages = _build_messages(question, context, history or [])
    client = _get_client()
    stream = await client.chat.completions.create(
        **_model_args(),
        messages=messages,
        temperature=0.2,
        max_completion_tokens=3000,
        stream=True,
    )
    async for chunk in stream:
        delta = chunk.choices[0].delta.content if chunk.choices else None
        if delta:
            yield delta


async def summarize_document(text: str) -> str:
    truncated = text[:MAX_SUMMARY_CHARS]
    client = _get_client()
    response = await client.chat.completions.create(
        **_model_args(),
        messages=[
            {"role": "system", "content": "You are a document summarization expert. Provide a structured, comprehensive summary."},
            {"role": "user", "content": f"Please summarize the following document:\n\n{truncated}"},
        ],
        temperature=0.3,
        max_completion_tokens=2000,
    )
    return response.choices[0].message.content


async def extract_key_insights(text: str) -> str:
    truncated = text[:MAX_SUMMARY_CHARS]
    client = _get_client()
    response = await client.chat.completions.create(
        **_model_args(),
        messages=[
            {"role": "system", "content": "Extract the most important insights, facts, and conclusions. Format as bullet points."},
            {"role": "user", "content": truncated},
        ],
        temperature=0.2,
        max_completion_tokens=2000,
    )
    return response.choices[0].message.content
