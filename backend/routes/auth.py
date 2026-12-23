"""
Authentication routes: register, login, profile, password, account deletion
"""
import asyncio
from pathlib import Path
from loguru import logger
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete
from pydantic import BaseModel, EmailStr, Field

from database import DbSession
from models import User, Document
from config import settings
from services.vector_store import delete_document_vectors
from utils.auth import hash_password, verify_password, create_user_token, get_current_user
from middleware.rate_limit import limiter

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=8, max_length=128)


class UpdateProfileRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=255)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    plan: str
    created_at: str


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenResponse, status_code=201)
@limiter.limit("10/minute")
async def register(request: Request, body: RegisterRequest, db: AsyncSession = DbSession):
    """Create a new user account."""
    result = await db.execute(select(User).where(func.lower(User.email) == body.email.lower()))
    if result.scalars().first():
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        email=body.email.lower(),
        full_name=body.full_name,
        hashed_password=hash_password(body.password),
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)

    token = create_user_token(user)
    return TokenResponse(
        access_token=token,
        user={"id": str(user.id), "email": user.email, "full_name": user.full_name, "plan": user.plan},
    )


@router.post("/login", response_model=TokenResponse)
@limiter.limit("20/minute")
async def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = DbSession):
    """Login with email + password, returns JWT."""
    result = await db.execute(select(User).where(func.lower(User.email) == form_data.username.strip().lower()))
    user = result.scalars().first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled")

    token = create_user_token(user)
    return TokenResponse(
        access_token=token,
        user={"id": str(user.id), "email": user.email, "full_name": user.full_name, "plan": user.plan},
    )


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    """Get current authenticated user."""
    return UserOut(
        id=str(current_user.id),
        email=current_user.email,
        full_name=current_user.full_name,
        plan=current_user.plan,
        created_at=current_user.created_at.isoformat(),
    )


@router.put("/me")
async def update_me(
    body: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = DbSession,
):
    """Update current user's name."""
    current_user.full_name = body.full_name
    await db.flush()
    return {"message": "Profile updated"}


@router.post("/password")
@limiter.limit("10/minute")
async def change_password(
    request: Request,
    body: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = DbSession,
):
    """Change the password. Other devices are signed out; this one gets a new token."""
    # 400, not 401: the session itself is fine
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="That isn't your current password")
    current_user.hashed_password = hash_password(body.new_password)
    await db.flush()
    return {"access_token": create_user_token(current_user), "token_type": "bearer"}


@router.post("/delete-account", status_code=204)
@limiter.limit("10/minute")
async def delete_account(
    request: Request,
    body: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = DbSession,
):
    """Permanently delete the user with their documents, chats and vectors."""
    if not verify_password(body.password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="That isn't your password")

    docs = (await db.execute(select(Document).where(Document.user_id == current_user.id))).scalars().all()
    # Vectors hold document text, so keep the account if they cannot be removed
    try:
        for doc in docs:
            await delete_document_vectors(str(doc.id), doc.chunk_count)
    except Exception:
        logger.exception("Could not delete vectors while deleting an account")
        raise HTTPException(status_code=503, detail="We couldn't delete everything just now. Please try again.")
    for doc in docs:
        await asyncio.to_thread((Path(settings.UPLOAD_DIR) / doc.filename).unlink, missing_ok=True)
    # The database removes documents, texts, chats and usage along with the user
    await db.execute(delete(User).where(User.id == current_user.id))
