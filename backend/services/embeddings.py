"""
Embedding service: all-MiniLM-L6-v2 run locally by fastembed (ONNX, no PyTorch).
"""
import asyncio
import threading
from typing import List
from loguru import logger

_model = None
_model_lock = threading.Lock()

def _get_model():
    global _model
    if _model is None:
        from fastembed import TextEmbedding
        logger.info("Loading embedding model (first time may take a minute)...")
        _model = TextEmbedding("sentence-transformers/all-MiniLM-L6-v2")
    return _model

def _encode(texts: List[str]) -> List[List[float]]:
    with _model_lock:
        # Small batches keep memory low enough for a 512 MB server
        return [v.tolist() for v in _get_model().embed(texts, batch_size=8)]

async def get_embeddings(texts: List[str]) -> List[List[float]]:
    # CPU-heavy: run in a thread so other requests keep being served
    return await asyncio.to_thread(_encode, texts)

async def get_query_embedding(query: str) -> List[float]:
    embeddings = await get_embeddings([query])
    return embeddings[0]
