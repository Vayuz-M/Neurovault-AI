"""
Document management routes: upload, list, delete, summarize.
"""
import uuid
import asyncio
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, Request
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from loguru import logger

from database import DbSession
from models import Document, DocumentText, UsageLog
from utils.auth import get_current_user
from models import User
from config import settings
from services.extractor import extract_text
from services.chunker import chunk_text
from services.embeddings import get_embeddings
from services.vector_store import upsert_chunks, delete_document_vectors
from services.rag import summarize_document, extract_key_insights, MAX_SUMMARY_CHARS
from middleware.rate_limit import limiter

router = APIRouter()

ALLOWED_TYPES = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
}


# ── Background processing ─────────────────────────────────────────────────────

async def process_document(document_id: str, file_path: str, file_type: str, user_id: str):
    """
    Background task: extract text → chunk → embed → store in Pinecone.
    Updates document status in DB.
    """
    from database import AsyncSessionLocal
    stored_chunks = 0
    async with AsyncSessionLocal() as db:
        try:
            # Fetch document
            result = await db.execute(select(Document).where(Document.id == document_id))
            doc = result.scalar_one_or_none()
            if not doc:
                return

            logger.info(f"Processing document {document_id} ({file_type})")

            # 1. Extract text
            text, page_count = await asyncio.to_thread(extract_text, file_path, file_type)
            text = text.replace("\x00", "")  # PostgreSQL cannot store NUL
            if not text.strip():
                raise ValueError("No text could be extracted from document")

            # 2. Chunk
            chunks = chunk_text(text)
            logger.info(f"Created {len(chunks)} chunks")

            # 3. Embed
            embeddings = await get_embeddings(chunks)

            # 4. Store in Pinecone. Save the count first, so a partly stored
            # document can still be removed completely.
            doc.chunk_count = len(chunks)
            await db.commit()
            stored_chunks = len(chunks)
            await upsert_chunks(document_id, user_id, chunks, embeddings)

            # 5. Update document record
            db.add(DocumentText(document_id=doc.id, text=text))
            doc.status = "ready"
            doc.page_count = page_count
            await db.commit()

            # 6. Log usage
            db.add(UsageLog(user_id=user_id, event_type="upload", document_id=document_id))
            await db.commit()

            logger.info(f"Document {document_id} processed successfully")

        except Exception as e:
            logger.exception(f"Error processing document {document_id}: {e}")
            await db.rollback()
            result = await db.execute(select(Document).where(Document.id == document_id))
            doc = result.scalar_one_or_none()
            if doc:
                doc.status = "error"
                doc.error_msg = (
                    str(e) if isinstance(e, ValueError)
                    else "Processing failed. Please try uploading the file again."
                )
                await db.commit()
            elif stored_chunks:
                # The user deleted the document while it was being stored
                await delete_document_vectors(document_id, stored_chunks)


# ── Helpers ───────────────────────────────────────────────────────────────────

async def _get_owned_document(doc_id: uuid.UUID, db: AsyncSession, user: User) -> Document:
    result = await db.execute(
        select(Document).where(Document.id == doc_id, Document.user_id == user.id)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(404, "Document not found")
    return doc


def _stored_file(doc: Document) -> Path:
    path = Path(settings.UPLOAD_DIR) / doc.filename
    if not path.is_file():
        raise HTTPException(410, "The original file is no longer stored. Please upload it again.")
    return path


async def _read_document(doc: Document, db: AsyncSession) -> str:
    if doc.status != "ready":
        raise HTTPException(400, "Document is not ready yet")
    saved = await db.get(DocumentText, doc.id)
    if saved:
        return saved.text
    # Added before texts were saved: fall back to the uploaded file
    text, _ = await asyncio.to_thread(extract_text, str(_stored_file(doc)), doc.file_type)
    return text


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/upload", status_code=202)
@limiter.limit("20/hour")
async def upload_document(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Upload a PDF, DOCX, or TXT document for processing."""
    # Validate file type
    content_type = file.content_type or ""
    file_type = ALLOWED_TYPES.get(content_type)
    if not file_type:
        # Try by extension
        ext = Path(file.filename).suffix.lower().lstrip(".")
        if ext in ["pdf", "docx", "txt"]:
            file_type = ext
        else:
            raise HTTPException(400, f"Unsupported file type: {content_type}")

    # Validate file size
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(413, f"File exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit")

    # Save file
    stored_name = f"{uuid.uuid4()}.{file_type}"
    upload_path = Path(settings.UPLOAD_DIR) / stored_name
    await asyncio.to_thread(upload_path.write_bytes, content)

    # Create DB record
    doc = Document(
        user_id=current_user.id,
        filename=stored_name,
        original_name=file.filename,
        file_type=file_type,
        file_size=len(content),
        status="processing",
    )
    db.add(doc)
    await db.flush()
    await db.refresh(doc)
    doc_id = str(doc.id)

    # Process in background
    background_tasks.add_task(
        process_document, doc_id, str(upload_path), file_type, str(current_user.id)
    )

    return {
        "id": doc_id,
        "filename": file.filename,
        "status": "processing",
        "message": "Document uploaded and being processed",
    }


@router.get("/")
async def list_documents(
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """List all documents for the current user."""
    result = await db.execute(
        select(Document)
        .where(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
    )
    docs = result.scalars().all()
    return [
        {
            "id": str(d.id),
            "original_name": d.original_name,
            "file_type": d.file_type,
            "file_size": d.file_size,
            "page_count": d.page_count,
            "chunk_count": d.chunk_count,
            "status": d.status,
            "error_msg": d.error_msg,
            "created_at": d.created_at.isoformat(),
        }
        for d in docs
    ]


@router.get("/{doc_id}")
async def get_document(
    doc_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Get a single document's details."""
    doc = await _get_owned_document(doc_id, db, current_user)
    return {
        "id": str(doc.id),
        "original_name": doc.original_name,
        "file_type": doc.file_type,
        "file_size": doc.file_size,
        "page_count": doc.page_count,
        "chunk_count": doc.chunk_count,
        "status": doc.status,
        "created_at": doc.created_at.isoformat(),
        "preview_url": f"/documents/{doc.id}/file",
    }


@router.get("/{doc_id}/file")
async def download_document(
    doc_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Download the original file. Only its owner can."""
    doc = await _get_owned_document(doc_id, db, current_user)
    return FileResponse(_stored_file(doc), filename=doc.original_name)


@router.delete("/{doc_id}", status_code=204)
async def delete_document(
    doc_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Delete a document and its vectors."""
    doc = await _get_owned_document(doc_id, db, current_user)

    # Vectors hold document text, so keep the document if they cannot be removed
    try:
        await delete_document_vectors(str(doc.id), doc.chunk_count)
    except Exception:
        logger.exception(f"Could not delete vectors for document {doc.id}")
        raise HTTPException(503, "We couldn't delete that file just now. Please try again.")

    # Delete file from disk
    (Path(settings.UPLOAD_DIR) / doc.filename).unlink(missing_ok=True)

    await db.delete(doc)


@router.post("/{doc_id}/summarize")
@limiter.limit("20/minute")
async def summarize(
    request: Request,
    doc_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Generate an AI summary of the document."""
    doc = await _get_owned_document(doc_id, db, current_user)
    text = await _read_document(doc, db)
    return {"summary": await summarize_document(text), "partial": len(text) > MAX_SUMMARY_CHARS}


@router.post("/{doc_id}/insights")
@limiter.limit("20/minute")
async def insights(
    request: Request,
    doc_id: uuid.UUID,
    db: AsyncSession = DbSession,
    current_user: User = Depends(get_current_user),
):
    """Extract key insights from the document."""
    doc = await _get_owned_document(doc_id, db, current_user)
    text = await _read_document(doc, db)
    return {"insights": await extract_key_insights(text), "partial": len(text) > MAX_SUMMARY_CHARS}
