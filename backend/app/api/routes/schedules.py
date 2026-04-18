"""REST API for project schedule (working hours/days)."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.schedule import ProjectSchedule

router = APIRouter(prefix="/api/projects", tags=["schedules"])


class ScheduleUpdate(BaseModel):
    work_days: list[int] | None = None  # 1=Mon ... 7=Sun
    work_start: str | None = None
    work_end: str | None = None
    morning_notify: bool | None = None
    evening_notify: bool | None = None
    deadline_notify: bool | None = None
    event_remind: bool | None = None


@router.get("/{project_id}/schedule")
async def get_schedule(project_id: int):
    """Get project work schedule."""
    async with async_session() as session:
        stmt = select(ProjectSchedule).where(ProjectSchedule.project_id == project_id)
        schedule = (await session.execute(stmt)).scalar_one_or_none()

        if not schedule:
            # Return defaults
            return {
                "project_id": project_id,
                "work_days": [1, 2, 3, 4, 5],
                "work_start": "09:00",
                "work_end": "18:00",
                "morning_notify": True,
                "evening_notify": True,
                "deadline_notify": True,
                "event_remind": True,
            }

        return {
            "project_id": schedule.project_id,
            "work_days": schedule.work_days,
            "work_start": schedule.work_start,
            "work_end": schedule.work_end,
            "morning_notify": schedule.morning_notify,
            "evening_notify": schedule.evening_notify,
            "deadline_notify": schedule.deadline_notify,
            "event_remind": schedule.event_remind,
        }


@router.patch("/{project_id}/schedule")
async def update_schedule(project_id: int, data: ScheduleUpdate, telegram_id: int | None = None):
    """Update project work schedule."""
    async with async_session() as session:
        stmt = select(ProjectSchedule).where(ProjectSchedule.project_id == project_id)
        schedule = (await session.execute(stmt)).scalar_one_or_none()

        if not schedule:
            schedule = ProjectSchedule(project_id=project_id)
            session.add(schedule)

        if data.work_days is not None:
            schedule.work_days = data.work_days
        if data.work_start is not None:
            schedule.work_start = data.work_start
        if data.work_end is not None:
            schedule.work_end = data.work_end
        if data.morning_notify is not None:
            schedule.morning_notify = data.morning_notify
        if data.evening_notify is not None:
            schedule.evening_notify = data.evening_notify
        if data.deadline_notify is not None:
            schedule.deadline_notify = data.deadline_notify
        if data.event_remind is not None:
            schedule.event_remind = data.event_remind

        await session.commit()

        # Audit log for schedule change
        if telegram_id:
            from app.models.user import User
            from app.models.project import Project
            from app.utils.audit import log_action
            user = (await session.execute(
                select(User).where(User.telegram_id == telegram_id)
            )).scalar_one_or_none()
            proj = (await session.execute(
                select(Project).where(Project.id == project_id)
            )).scalar_one_or_none()
            if user and proj:
                import json
                changes = data.model_dump(exclude_none=True)
                await log_action(session, proj.workspace_id or 0, user.id, "schedule_change",
                                 project_id=project_id, details=json.dumps(changes, ensure_ascii=False))
                await session.commit()
        return {
            "project_id": schedule.project_id,
            "work_days": schedule.work_days,
            "work_start": schedule.work_start,
            "work_end": schedule.work_end,
            "morning_notify": schedule.morning_notify,
            "evening_notify": schedule.evening_notify,
            "deadline_notify": schedule.deadline_notify,
            "event_remind": schedule.event_remind,
        }
