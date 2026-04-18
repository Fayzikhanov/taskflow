"""Admin metrics API for TaskFlow dashboard."""
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import select, func, cast, Date

from app.utils.db import async_session
from app.models.user import User
from app.models.workspace import Workspace
from app.models.workspace_member import WorkspaceMember
from app.models.project import Project
from app.models.task import Task
from app.models.event import Event

router = APIRouter(prefix="/api/admin", tags=["admin"])

ADMIN_PASSWORD = "taskflow_admin_2026"


@router.get("/metrics")
async def admin_metrics(password: str = Query("")):
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Invalid password")

    async with async_session() as session:
        now = datetime.utcnow()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        week_ago = today_start - timedelta(days=7)
        month_ago = today_start - timedelta(days=30)

        # ── Users ──
        total_users = (await session.execute(select(func.count()).select_from(User))).scalar() or 0
        users_today = (await session.execute(
            select(func.count()).select_from(User).where(User.created_at >= today_start)
        )).scalar() or 0
        users_week = (await session.execute(
            select(func.count()).select_from(User).where(User.created_at >= week_ago)
        )).scalar() or 0
        users_month = (await session.execute(
            select(func.count()).select_from(User).where(User.created_at >= month_ago)
        )).scalar() or 0

        # By role type
        role_rows = (await session.execute(
            select(User.user_role_type, func.count())
            .group_by(User.user_role_type)
        )).all()
        by_role_type = {}
        for role, cnt in role_rows:
            by_role_type[role or "unknown"] = cnt

        # By language
        lang_rows = (await session.execute(
            select(User.language, func.count())
            .group_by(User.language)
        )).all()
        by_language = {lang or "unknown": cnt for lang, cnt in lang_rows}

        # User growth (last 30 days)
        growth_rows = (await session.execute(
            select(
                cast(User.created_at, Date).label("date"),
                func.count().label("count"),
            )
            .where(User.created_at >= month_ago)
            .group_by(cast(User.created_at, Date))
            .order_by(cast(User.created_at, Date))
        )).all()
        user_growth = [{"date": str(d), "count": c} for d, c in growth_rows]

        # ── Workspaces ──
        total_ws = (await session.execute(select(func.count()).select_from(Workspace))).scalar() or 0
        ws_today = (await session.execute(
            select(func.count()).select_from(Workspace).where(Workspace.created_at >= today_start)
        )).scalar() or 0
        ws_week = (await session.execute(
            select(func.count()).select_from(Workspace).where(Workspace.created_at >= week_ago)
        )).scalar() or 0

        # ── Projects ──
        total_proj = (await session.execute(select(func.count()).select_from(Project))).scalar() or 0
        proj_today = (await session.execute(
            select(func.count()).select_from(Project).where(Project.created_at >= today_start)
        )).scalar() or 0
        proj_week = (await session.execute(
            select(func.count()).select_from(Project).where(Project.created_at >= week_ago)
        )).scalar() or 0

        # ── Tasks ──
        _task_base = [Task.deleted_at.is_(None)]
        total_tasks = (await session.execute(
            select(func.count()).select_from(Task).where(*_task_base)
        )).scalar() or 0
        tasks_today = (await session.execute(
            select(func.count()).select_from(Task)
            .where(Task.created_at >= today_start, *_task_base)
        )).scalar() or 0
        tasks_week = (await session.execute(
            select(func.count()).select_from(Task)
            .where(Task.created_at >= week_ago, *_task_base)
        )).scalar() or 0
        tasks_completed = (await session.execute(
            select(func.count()).select_from(Task)
            .where(Task.status == "done", Task.deleted_at.is_(None))
        )).scalar() or 0
        tasks_overdue = (await session.execute(
            select(func.count()).select_from(Task)
            .where(
                Task.deadline < now,
                Task.status != "done",
                Task.deleted_at.is_(None),
            )
        )).scalar() or 0

        # By status
        status_rows = (await session.execute(
            select(Task.status, func.count())
            .where(Task.deleted_at.is_(None))
            .group_by(Task.status)
        )).all()
        by_status = {s: c for s, c in status_rows}

        # By priority
        prio_rows = (await session.execute(
            select(Task.priority, func.count())
            .where(Task.deleted_at.is_(None))
            .group_by(Task.priority)
        )).all()
        by_priority = {p: c for p, c in prio_rows}

        # Tasks created per day (last 30 days)
        tasks_per_day_rows = (await session.execute(
            select(
                cast(Task.created_at, Date).label("date"),
                func.count().label("count"),
            )
            .where(Task.created_at >= month_ago, Task.deleted_at.is_(None))
            .group_by(cast(Task.created_at, Date))
            .order_by(cast(Task.created_at, Date))
        )).all()
        tasks_per_day = [{"date": str(d), "count": c} for d, c in tasks_per_day_rows]

        # ── Events ──
        total_events = (await session.execute(select(func.count()).select_from(Event))).scalar() or 0
        events_week = (await session.execute(
            select(func.count()).select_from(Event).where(Event.created_at >= week_ago)
        )).scalar() or 0

        # ── Activity (users who created/updated tasks recently) ──
        # Activity: count distinct users who created tasks (including recurrence)
        active_today = (await session.execute(
            select(func.count(func.distinct(Task.creator_id)))
            .where(Task.created_at >= today_start)
        )).scalar() or 0
        active_week = (await session.execute(
            select(func.count(func.distinct(Task.creator_id)))
            .where(Task.created_at >= week_ago)
        )).scalar() or 0
        active_month = (await session.execute(
            select(func.count(func.distinct(Task.creator_id)))
            .where(Task.created_at >= month_ago)
        )).scalar() or 0

        # ── Top Workspaces ──
        top_ws_rows = (await session.execute(
            select(
                Workspace.id,
                Workspace.name,
                func.count(func.distinct(WorkspaceMember.user_id)).label("members"),
            )
            .outerjoin(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
            .group_by(Workspace.id, Workspace.name)
            .order_by(func.count(func.distinct(WorkspaceMember.user_id)).desc())
            .limit(10)
        )).all()

        top_workspaces = []
        for ws_id, ws_name, member_count in top_ws_rows:
            proj_count = (await session.execute(
                select(func.count()).select_from(Project).where(Project.workspace_id == ws_id)
            )).scalar() or 0
            task_count = (await session.execute(
                select(func.count()).select_from(Task)
                .join(Project, Task.project_id == Project.id)
                .where(Project.workspace_id == ws_id, Task.deleted_at.is_(None))
            )).scalar() or 0
            top_workspaces.append({
                "name": ws_name,
                "members": member_count,
                "projects": proj_count,
                "tasks": task_count,
            })

    return {
        "users": {
            "total": total_users,
            "today": users_today,
            "this_week": users_week,
            "this_month": users_month,
            "by_role_type": by_role_type,
            "by_language": by_language,
            "growth": user_growth,
        },
        "workspaces": {
            "total": total_ws,
            "today": ws_today,
            "this_week": ws_week,
        },
        "projects": {
            "total": total_proj,
            "today": proj_today,
            "this_week": proj_week,
        },
        "tasks": {
            "total": total_tasks,
            "today": tasks_today,
            "this_week": tasks_week,
            "completed": tasks_completed,
            "overdue": tasks_overdue,
            "by_status": by_status,
            "by_priority": by_priority,
            "created_per_day": tasks_per_day,
        },
        "events": {
            "total": total_events,
            "this_week": events_week,
        },
        "activity": {
            "active_today": active_today,
            "active_this_week": active_week,
            "active_this_month": active_month,
        },
        "top_workspaces": top_workspaces,
    }
