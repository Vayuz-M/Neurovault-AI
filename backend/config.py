import secrets
from typing import List

from loguru import logger
from pydantic_settings import BaseSettings, SettingsConfigDict

PLACEHOLDER_SECRETS = {"", "change-me-in-production", "your-secret-key"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=True, extra="ignore")

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:password@localhost:5432/neurovault"

    # JWT
    SECRET_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # Groq
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"

    # Pinecone
    PINECONE_API_KEY: str = ""
    PINECONE_ENVIRONMENT: str = "us-east-1"
    PINECONE_INDEX_NAME: str = "neurovault"

    # File uploads
    MAX_UPLOAD_SIZE_MB: int = 50
    UPLOAD_DIR: str = "./uploads"

    # CORS
    ALLOWED_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "https://neurovault-ai.vercel.app",
        "https://neurovault-frontend.onrender.com",
    ]

    # Embedding model cache; empty uses the Hugging Face default
    HF_HOME: str = ""


settings = Settings()

# Hosting providers hand out postgres:// URLs, but the app needs the async driver.
for prefix in ("postgres://", "postgresql://"):
    if settings.DATABASE_URL.startswith(prefix):
        settings.DATABASE_URL = "postgresql+asyncpg://" + settings.DATABASE_URL[len(prefix):]

# A publicly known key would let anyone forge a login for any user.
if settings.SECRET_KEY in PLACEHOLDER_SECRETS:
    settings.SECRET_KEY = secrets.token_hex(32)
    logger.warning(
        "SECRET_KEY is not set: using a random one. Users will be signed out on every restart."
    )
