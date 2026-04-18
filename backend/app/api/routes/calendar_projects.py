"""REST API for calendar projects (big tasks shown as bars on calendar)."""
from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, and_, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.calendar_project import CalendarProject, CalendarProjectParticipant, CalendarProjectSubtask
from app.models.user import User

router = APIRouter(prefix="/api/calendar-projects", tags=["calendar-projects"])


def parse_date(s: str) -> date:
    """Parse ISO date string."""
    return date.fromisoformat(s.strip())


class SubtaskIn(BaseModel):
    title: str
    completed: bool = False
    position: int = 0


class CalendarProjectCreate(BaseModel):
    title: str
    description: str | None = None
    start_date: str  # ISO date
    end_date: str
    project_id: int
    assignee_id: int | None = None
    participant_ids: list[int] = []
    subtasks: list[SubtaskIn] = []


class SubtaskUpdate(BaseModel):
    id: int | None = None  # existing subtask id, None = new
    title: str
    completed: bool = False
    position: int = 0


class CalendarProjectUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    assignee_id: int | None = None
    status: str | None = None
    participant_ids: list[int] | None = None
    subtasks: list[SubtaskUpdate] | None = None


def cp_to_dict(
    cp: CalendarProject,
    participants: list[dict] | None = None,
    subtasks: list[dict] | None = None,
    subtask_total: int = 0,
    subtask_done: int = 0,
) -> dict:
    return {
        "id": cp.id,
        "project_id": cp.project_id,
        "title": cp.title,
        "description": cp.description,
        "start_date": cp.start_date.isoformat() if cp.start_date else None,
        "end_date": cp.end_date.isoformat() if cp.end_date else None,
        "creator_id": cp.creator_id,
        "assignee_id": cp.assignee_id,
        "status": cp.status,
        "participants": participants or [],
        "subtasks": subtasks or [],
        "subtask_total": subtask_total,
        "subtask_done": subtask_done,
        "created_at": cp.created_at.isoformat() if cp.created_at else None,
    }


async def _get_participants(session, cp_id: int) -> list[dict]:
    stmt = (
        select(CalendarProjectParticipant, User)
        .join(User, CalendarProjectParticipant.user_id == User.id)
        .where(CalendarProjectParticipant.calendar_project_id == cp_id)
    )
    result = await session.execute(stmt)
    return [
        {"id": u.id, "name": u.full_name, "username": u.username}
        for _, u in result.all()
    ]


async def _get_subtasks(session, cp_id: int) -> list[dict]:
    stmt = (
        select(CalendarProjectSubtask)
        .where(CalendarProjectSubtask.calendar_project_id == cp_id)
        .order_by(CalendarProjectSubtask.position)
    )
    result = await session.execute(stmt)
    return [
        {
            "id": s.id,
            "title": s.title,
            "completed": s.completed,
            "position": s.position,
        }
        for s in result.scalars().all()
    ]


async def _auto_status(session, cp: CalendarProject):
    """Auto-update status based on subtask completion."""
    stmt = select(CalendarProjectSubtask).where(
        CalendarProjectSubtask.calendar_project_id == cp.id
    )
    result = await session.execute(stmt)
    subtasks = result.scalars().all()
    if not subtasks:
        return
    all_done = all(s.completed for s in subtasks)
    any_done = any(s.completed for s in subtasks)
    if all_done:
        cp.status = "done"
    elif any_done:
        cp.status = "in_progress"


@router.get("")
async def list_calendar_projects(
    project_id: int | None = None,
    start: str | None = None,
    end: str | None = None,
    telegram_id: int | None = None,
):
    """List calendar projects, optionally filtered by project and date range overlap."""
    async with async_session() as session:
        stmt = select(CalendarProject)

        if project_id:
            stmt = stmt.where(CalendarProject.project_id == project_id)

        if start:
            try:
                start_d = parse_date(start)
                stmt = stmt.where(CalendarProject.end_date >= start_d)
            except ValueError:
                pass

        if end:
            try:
                end_d = parse_date(end)
                stmt = stmt.where(CalendarProject.start_date <= end_d)
            except ValueError:
                pass

        stmt = stmt.order_by(CalendarProject.start_date)
        result = await session.execute(stmt)
        cps = result.scalars().all()

        items = []
        for cp in cps:
            participants = await _get_participants(session, cp.id)
            subtasks = await _get_subtasks(session, cp.id)
            subtask_done = sum(1 for s in subtasks if s["completed"])
            items.append(cp_to_dict(cp, participants, subtasks, len(subtasks), subtask_done))

        return {"calendar_projects": items}


@router.post("")
async def create_calendar_project(data: CalendarProjectCreate, telegram_id: int | None = None):
    """Create a new calendar project. Minimum 2 subtasks required."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    if len(data.subtasks) < 2:
        raise HTTPException(400, "At least 2 subtasks required")

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        try:
            start_d = parse_date(data.start_date)
            end_d = parse_date(data.end_date)
        except ValueError:
            raise HTTPException(400, "Invalid date format")

        if end_d < start_d:
            raise HTTPException(400, "end_date must be on or after start_date")

        cp = CalendarProject(
            project_id=data.project_id,
            title=data.title.strip(),
            description=data.description,
            start_date=start_d,
            end_date=end_d,
            creator_id=user.id,
            assignee_id=data.assignee_id,
            status="todo",
        )
        session.add(cp)
        await session.flush()

        # Add creator as participant
        session.add(CalendarProjectParticipant(calendar_project_id=cp.id, user_id=user.id))

        # Add other participants
        for uid in data.participant_ids:
            if uid != user.id:
                session.add(CalendarProjectParticipant(calendar_project_id=cp.id, user_id=uid))

        # Add subtasks
        for i, st in enumerate(data.subtasks):
            session.add(CalendarProjectSubtask(
                calendar_project_id=cp.id,
                title=st.title.strip(),
                completed=st.completed,
                position=st.position if st.position else i,
            ))

        await session.commit()
        await session.refresh(cp)

        # Audit log
        try:
            from app.utils.audit import log_action
            from app.models.project import Project
            proj = (await session.execute(
                __import__("sqlalchemy").select(Project).where(Project.id == data.project_id)
            )).scalar_one_or_none()
            ws_id = proj.workspace_id if proj else 0
            await log_action(session, ws_id or 0, user.id, "calendar_project_create",
                             project_id=data.project_id, details=data.title)
            await session.commit()
        except Exception:
            pass

        participants = await _get_participants(session, cp.id)
        subtasks = await _get_subtasks(session, cp.id)
        return cp_to_dict(cp, participants, subtasks, len(subtasks), 0)


@router.patch("/{cp_id}")
async def update_calendar_project(cp_id: int, data: CalendarProjectUpdate):
    """Update a calendar project."""
    async with async_session() as session:
        stmt = select(CalendarProject).where(CalendarProject.id == cp_id)
        cp = (await session.execute(stmt)).scalar_one_or_none()
        if not cp:
            raise HTTPException(404, "Calendar project not found")

        if data.title is not None:
            cp.title = data.title.strip()
        if data.description is not None:
            cp.description = data.description
        if data.start_date is not None:
            cp.start_date = parse_date(data.start_date)
        if data.end_date is not None:
            cp.end_date = parse_date(data.end_date)
        if data.assignee_id is not None:
            cp.assignee_id = data.assignee_id
        if data.status is not None:
            cp.status = data.status

        # Update participants if provided
        if data.participant_ids is not None:
            old = await session.execute(
                select(CalendarProjectParticipant).where(
                    CalendarProjectParticipant.calendar_project_id == cp_id
                )
            )
            for p in old.scalars().all():
                await session.delete(p)
            for uid in data.participant_ids:
                session.add(CalendarProjectParticipant(calendar_project_id=cp_id, user_id=uid))

        # Update subtasks if provided
        if data.subtasks is not None:
            # Remove old subtasks
            old_st = await session.execute(
                select(CalendarProjectSubtask).where(
                    CalendarProjectSubtask.calendar_project_id == cp_id
                )
            )
            for s in old_st.scalars().all():
                await session.delete(s)
            # Add new
            for i, st in enumerate(data.subtasks):
                session.add(CalendarProjectSubtask(
                    calendar_project_id=cp_id,
                    title=st.title.strip(),
                    completed=st.completed,
                    position=st.position if st.position else i,
                ))

        await session.commit()
        await session.refresh(cp)

        participants = await _get_participants(session, cp.id)
        subtasks = await _get_subtasks(session, cp.id)
        subtask_done = sum(1 for s in subtasks if s["completed"])
        return cp_to_dict(cp, participants, subtasks, len(subtasks), subtask_done)


@router.delete("/{cp_id}")
async def delete_calendar_project(cp_id: int):
    """Delete a calendar project."""
    async with async_session() as session:
        stmt = select(CalendarProject).where(CalendarProject.id == cp_id)
        cp = (await session.execute(stmt)).scalar_one_or_none()
        if not cp:
            raise HTTPException(404, "Calendar project not found")
        # Audit log
        try:
            from app.utils.audit import log_action
            from app.models.project import Project
            proj = (await session.execute(
                __import__("sqlalchemy").select(Project).where(Project.id == cp.project_id)
            )).scalar_one_or_none()
            ws_id = proj.workspace_id if proj else 0
            await log_action(session, ws_id or 0, 0, "calendar_project_delete",
                             project_id=cp.project_id, details=cp.title)
            await session.flush()
        except Exception:
            pass

        await session.delete(cp)
        await session.commit()
        return {"ok": True}


@router.patch("/{cp_id}/subtasks/{subtask_id}")
async def toggle_subtask(cp_id: int, subtask_id: int):
    """Toggle subtask completed status. Auto-updates parent status."""
    async with async_session() as session:
        stmt = select(CalendarProjectSubtask).where(
            and_(
                CalendarProjectSubtask.id == subtask_id,
                CalendarProjectSubtask.calendar_project_id == cp_id,
            )
        )
        subtask = (await session.execute(stmt)).scalar_one_or_none()
        if not subtask:
            raise HTTPException(404, "Subtask not found")

        subtask.completed = not subtask.completed

        # Auto-update parent status
        cp_stmt = select(CalendarProject).where(CalendarProject.id == cp_id)
        cp = (await session.execute(cp_stmt)).scalar_one_or_none()
        if cp:
            await _auto_status(session, cp)

        await session.commit()

        return {
            "id": subtask.id,
            "title": subtask.title,
            "completed": subtask.completed,
            "position": subtask.position,
            "parent_status": cp.status if cp else None,
        }
