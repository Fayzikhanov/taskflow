"""REST API for task comments."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.comment import Comment
from app.models.user import User

router = APIRouter(prefix="/api/tasks", tags=["comments"])


class CommentCreate(BaseModel):
    text: str


@router.get("/{task_id}/comments")
async def list_comments(task_id: int):
    async with async_session() as session:
        stmt = (
            select(Comment, User)
            .join(User, Comment.user_id == User.id)
            .where(Comment.task_id == task_id)
            .order_by(Comment.created_at.asc())
        )
        result = await session.execute(stmt)

        return {
            "comments": [
                {
                    "id": c.id,
                    "text": c.text,
                    "user": {
                        "id": u.id,
                        "name": u.full_name,
                        "username": u.username,
                        "avatar_url": u.avatar_url,
                    },
                    "created_at": c.created_at.isoformat() if c.created_at else None,
                }
                for c, u in result.all()
            ]
        }


@router.post("/{task_id}/comments")
async def create_comment(task_id: int, data: CommentCreate, telegram_id: int | None = None):
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        comment = Comment(task_id=task_id, user_id=user.id, text=data.text.strip())
        session.add(comment)
        await session.commit()
        await session.refresh(comment)

        return {
            "id": comment.id,
            "text": comment.text,
            "user": {
                "id": user.id,
                "name": user.full_name,
                "username": user.username,
                "avatar_url": user.avatar_url,
            },
            "created_at": comment.created_at.isoformat() if comment.created_at else None,
        }


@router.delete("/{task_id}/comments/{comment_id}")
async def delete_comment(task_id: int, comment_id: int):
    async with async_session() as session:
        stmt = select(Comment).where(Comment.id == comment_id, Comment.task_id == task_id)
        comment = (await session.execute(stmt)).scalar_one_or_none()
        if not comment:
            raise HTTPException(404, "Comment not found")
        await session.delete(comment)
        await session.commit()
        return {"ok": True}
