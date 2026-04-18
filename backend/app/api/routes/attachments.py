"""REST API for task attachments — upload, list, delete."""
import os
import uuid
from fastapi import APIRouter, HTTPException, UploadFile, File
from sqlalchemy import select

from app.utils.db import async_session
from app.models.attachment import Attachment
from app.models.user import User
from app.models.task import Task

router = APIRouter(tags=["attachments"])

UPLOAD_DIR = "/var/www/fayzikhanovsystems/taskflow/uploads"
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp"}
MAX_SIZE = 10 * 1024 * 1024  # 10MB


def attachment_to_dict(att: Attachment) -> dict:
    return {
        "id": att.id,
        "task_id": att.task_id,
        "filename": att.filename,
        "original_name": att.original_name,
        "file_url": att.file_url,
        "file_type": att.file_type,
        "file_size": att.file_size,
        "created_at": att.created_at.isoformat() if att.created_at else None,
    }


@router.post("/api/tasks/{task_id}/attachments")
async def upload_attachment(task_id: int, file: UploadFile = File(...), telegram_id: int = 0):
    # Validate file type
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(400, "Only image files allowed (jpg, png, gif, webp)")

    # Read and validate size
    contents = await file.read()
    if len(contents) > MAX_SIZE:
        raise HTTPException(400, "File too large (max 10MB)")

    # Verify task exists
    async with async_session() as session:
        task = (await session.execute(select(Task).where(Task.id == task_id))).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        # Save file
        task_dir = os.path.join(UPLOAD_DIR, str(task_id))
        os.makedirs(task_dir, exist_ok=True)

        ext = file.filename.split(".")[-1].lower() if file.filename and "." in file.filename else "jpg"
        unique_name = f"{uuid.uuid4().hex}.{ext}"
        file_path = os.path.join(task_dir, unique_name)

        with open(file_path, "wb") as f:
            f.write(contents)

        file_url = f"/taskflow/uploads/{task_id}/{unique_name}"

        # Find user
        user = None
        if telegram_id:
            user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()

        att = Attachment(
            task_id=task_id,
            filename=unique_name,
            original_name=file.filename,
            file_url=file_url,
            file_type=file.content_type,
            file_size=len(contents),
            uploaded_by=user.id if user else None,
        )
        session.add(att)
        await session.commit()
        await session.refresh(att)

        return attachment_to_dict(att)


@router.get("/api/tasks/{task_id}/attachments")
async def list_attachments(task_id: int, telegram_id: int = 0):
    async with async_session() as session:
        result = await session.execute(
            select(Attachment).where(Attachment.task_id == task_id).order_by(Attachment.created_at)
        )
        attachments = result.scalars().all()
        return {"attachments": [attachment_to_dict(a) for a in attachments]}


@router.delete("/api/attachments/{attachment_id}")
async def delete_attachment(attachment_id: int, telegram_id: int = 0):
    async with async_session() as session:
        att = (await session.execute(select(Attachment).where(Attachment.id == attachment_id))).scalar_one_or_none()
        if not att:
            raise HTTPException(404, "Attachment not found")

        # Delete file from disk
        file_path = os.path.join(UPLOAD_DIR, str(att.task_id), att.filename)
        if os.path.exists(file_path):
            os.remove(file_path)

        await session.delete(att)
        await session.commit()
        return {"ok": True}
