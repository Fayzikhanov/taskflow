from datetime import datetime
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.task import Task


async def create_task(
    session: AsyncSession,
    project_id: int,
    title: str,
    creator_id: int,
    assignee_id: int | None = None,
    priority: str = "medium",
    deadline: datetime | None = None,
    description: str | None = None,
) -> Task:
    # Get max position
    stmt = select(func.coalesce(func.max(Task.position), 0)).where(
        Task.project_id == project_id, Task.status == "todo"
    )
    result = await session.execute(stmt)
    max_pos = result.scalar() or 0

    task = Task(
        project_id=project_id,
        title=title,
        creator_id=creator_id,
        assignee_id=assignee_id,
        priority=priority,
        deadline=deadline,
        description=description,
        position=max_pos + 1,
    )
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task


async def get_task(session: AsyncSession, task_id: int) -> Task | None:
    stmt = select(Task).where(Task.id == task_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def update_task_status(session: AsyncSession, task_id: int, new_status: str) -> Task | None:
    task = await get_task(session, task_id)
    if not task:
        return None
    task.status = new_status
    if new_status == "done":
        task.completed_at = datetime.utcnow()
    elif task.completed_at and new_status != "done":
        task.completed_at = None
    await session.commit()
    await session.refresh(task)
    return task


async def get_user_tasks(
    session: AsyncSession,
    user_id: int,
    status: str | None = None,
    project_id: int | None = None,
    limit: int = 20,
) -> list[Task]:
    stmt = select(Task).where(
        (Task.assignee_id == user_id) | (Task.creator_id == user_id)
    )
    if status:
        stmt = stmt.where(Task.status == status)
    if project_id:
        stmt = stmt.where(Task.project_id == project_id)
    stmt = stmt.order_by(Task.created_at.desc()).limit(limit)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_active_tasks(session: AsyncSession, user_id: int, limit: int = 20) -> list[Task]:
    stmt = (
        select(Task)
        .where(
            (Task.assignee_id == user_id) | (Task.creator_id == user_id),
            Task.status.in_(["todo", "in_progress", "review"]),
        )
        .order_by(
            Task.priority.desc(),
            Task.deadline.asc().nullslast(),
            Task.created_at.desc(),
        )
        .limit(limit)
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())
