"""REST API for subtasks."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.subtask import Subtask

router = APIRouter(prefix="/api/tasks", tags=["subtasks"])


class SubtaskCreate(BaseModel):
    title: str


class SubtaskUpdate(BaseModel):
    title: str | None = None
    completed: bool | None = None


@router.get("/{task_id}/subtasks")
async def list_subtasks(task_id: int):
    async with async_session() as session:
        stmt = select(Subtask).where(Subtask.task_id == task_id).order_by(Subtask.position, Subtask.id)
        result = await session.execute(stmt)
        subtasks = result.scalars().all()
        return {
            "subtasks": [
                {"id": s.id, "title": s.title, "completed": s.completed, "position": s.position}
                for s in subtasks
            ]
        }


@router.post("/{task_id}/subtasks")
async def create_subtask(task_id: int, data: SubtaskCreate):
    async with async_session() as session:
        # Get max position
        stmt = select(func.coalesce(func.max(Subtask.position), 0)).where(Subtask.task_id == task_id)
        max_pos = (await session.execute(stmt)).scalar() or 0

        subtask = Subtask(task_id=task_id, title=data.title, position=max_pos + 1)
        session.add(subtask)
        await session.commit()
        await session.refresh(subtask)
        return {"id": subtask.id, "title": subtask.title, "completed": subtask.completed, "position": subtask.position}


@router.patch("/{task_id}/subtasks/{subtask_id}")
async def update_subtask(task_id: int, subtask_id: int, data: SubtaskUpdate):
    async with async_session() as session:
        stmt = select(Subtask).where(Subtask.id == subtask_id, Subtask.task_id == task_id)
        subtask = (await session.execute(stmt)).scalar_one_or_none()
        if not subtask:
            raise HTTPException(404, "Subtask not found")

        if data.title is not None:
            subtask.title = data.title
        if data.completed is not None:
            subtask.completed = data.completed

        await session.commit()
        return {"id": subtask.id, "title": subtask.title, "completed": subtask.completed, "position": subtask.position}


@router.delete("/{task_id}/subtasks/{subtask_id}")
async def delete_subtask(task_id: int, subtask_id: int):
    async with async_session() as session:
        stmt = select(Subtask).where(Subtask.id == subtask_id, Subtask.task_id == task_id)
        subtask = (await session.execute(stmt)).scalar_one_or_none()
        if not subtask:
            raise HTTPException(404, "Subtask not found")
        await session.delete(subtask)
        await session.commit()
        return {"ok": True}
