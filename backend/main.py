"""
NeuroVault AI – FastAPI Application Entry Point
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import os

from config import settings
from sqlalchemy import update
from database import engine, Base, AsyncSessionLocal
from models import Document
from routes import auth, documents, chat, search, dashboard
from middleware.rate_limit import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from loguru import logger


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    logger.info("🚀 Starting NeuroVault AI...")
    # Create tables if not exists (there are no migrations: alter existing tables by hand)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    # Processing runs in memory, so anything unfinished died with the last process
    async with AsyncSessionLocal() as db:
        await db.execute(
            update(Document)
            .where(Document.status == "processing")
            .values(status="error", error_msg="Processing was interrupted. Please upload the file again.")
        )
        await db.commit()
    # Ensure upload directory exists
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    logger.info("✅ Database tables ready")
    yield
    logger.info("🛑 Shutting down NeuroVault AI")


app = FastAPI(
    title="NeuroVault AI",
    description="Intelligent Knowledge Retrieval Platform – RAG-powered document Q&A",
    version="1.0.0",
    lifespan=lifespan,
)

# ── Rate limiting ──────────────────────────────────────────
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ── CORS ──────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────
app.include_router(auth.router,      prefix="/auth",      tags=["Authentication"])
app.include_router(documents.router, prefix="/documents", tags=["Documents"])
app.include_router(chat.router,      prefix="/chat",      tags=["Chat"])
app.include_router(search.router,    prefix="/search",    tags=["Search"])
app.include_router(dashboard.router, prefix="/dashboard", tags=["Dashboard"])


@app.get("/", tags=["Health"])
async def root():
    return {"status": "ok", "app": "NeuroVault AI", "version": "1.0.0"}


@app.get("/health", tags=["Health"])
async def health():
    return {"status": "healthy"}
