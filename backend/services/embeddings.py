"""
Embedding service using SentenceTransformers (local, free).
"""
import asyncio
import os
import threading
from typing import List
from loguru import logger

from config import settings

if settings.HF_HOME:
    os.environ["HF_HOME"] = settings.HF_HOME

_model = None
_model_lock = threading.Lock()

def _get_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer
        logger.info("Loading SentenceTransformer model (first time may take a minute)...")
        _model = SentenceTransformer("all-MiniLM-L6-v2")
    return _model

def _encode(texts: List[str]) -> List[List[float]]:
    with _model_lock:
        return _get_model().encode(texts, convert_to_numpy=True).tolist()

async def get_embeddings(texts: List[str]) -> List[List[float]]:
    # CPU-heavy: run in a thread so other requests keep being served
    return await asyncio.to_thread(_encode, texts)

async def get_query_embedding(query: str) -> List[float]:
    embeddings = await get_embeddings([query])
    return embeddings[0]
