"""REST API for audit logs."""
from fastapi import APIRouter, HTTPException
from sqlalchemy import select, func, desc
from datetime import datetime

from app.utils.db import async_session
from app.models.audit_log import AuditLog
from app.models.user import User
from app.models.project import Project
from app.models.workspace_member import WorkspaceMember

router = APIRouter(prefix="/api", tags=["audit"])

ACTION_LABELS = {
    "role_change": "Смена роли",
    "member_remove": "Исключение",
    "member_add": "Добавление",
    "schedule_change": "Смена графика",
    "task_create": "Создание задачи",
    "task_update": "Изменение задачи",
    "task_delete": "Удаление задачи",
    "task_archive": "Архивация задачи",
    "task_restore": "Восстановление задачи",
    "project_create": "Создание проекта",
    "project_delete": "Удаление проекта",
    "project_archive": "Архивация проекта",
    "calendar_project_create": "Создание календ. проекта",
    "calendar_project_delete": "Удаление календ. проекта",
    "workspace_rename": "Переименование команды",
    "director_transfer": "Передача директора",
}


@router.get("/audit-logs")
async def get_audit_logs(
    telegram_id: int,
    start: str | None = None,
    end: str | None = None,
    action: str | None = None,
    limit: int = 30,
    offset: int = 0,
    workspace_id: int | None = None,
):
    """Fetch audit logs. Only director/admin can view."""
    async with async_session() as session:
        # Auth
        user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        # Check workspace role — use explicit workspace_id if provided
        wm_q = select(WorkspaceMember).where(WorkspaceMember.user_id == user.id)
        if workspace_id:
            wm_q = wm_q.where(WorkspaceMember.workspace_id == workspace_id)
        wm = (await session.execute(wm_q)).scalar_one_or_none()
        if not wm:
            raise HTTPException(403, "Not a workspace member")

        from app.models.workspace import Workspace
        ws = (await session.execute(
            select(Workspace).where(Workspace.id == wm.workspace_id)
        )).scalar_one_or_none()

        is_director = ws and ws.owner_id == user.id
        is_admin = wm.role in ("owner", "admin")

        if not is_director and not is_admin:
            raise HTTPException(403, "Only director or admin can view audit logs")

        # Build query
        query = select(AuditLog).where(AuditLog.workspace_id == wm.workspace_id)

        if start:
            try:
                query = query.where(AuditLog.created_at >= datetime.fromisoformat(start))
            except ValueError:
                pass
        if end:
            try:
                query = query.where(AuditLog.created_at <= datetime.fromisoformat(end + "T23:59:59"))
            except ValueError:
                pass
        if action:
            # Group related actions
            action_groups = {"role_change": ["role_change", "director_transfer"]}
            actions = action_groups.get(action, [action])
            query = query.where(AuditLog.action.in_(actions))

        # Total count
        count_q = select(func.count()).select_from(query.subquery())
        total = (await session.execute(count_q)).scalar() or 0

        # Fetch logs
        query = query.order_by(desc(AuditLog.created_at)).limit(limit).offset(offset)
        logs = (await session.execute(query)).scalars().all()

        # Resolve user names in batch
        user_ids = set()
        project_ids = set()
        for log in logs:
            user_ids.add(log.user_id)
            if log.target_user_id:
                user_ids.add(log.target_user_id)
            if log.project_id:
                project_ids.add(log.project_id)

        users_map = {}
        if user_ids:
            users = (await session.execute(
                select(User).where(User.id.in_(user_ids))
            )).scalars().all()
            users_map = {u.id: u for u in users}

        projects_map = {}
        if project_ids:
            projects = (await session.execute(
                select(Project).where(Project.id.in_(project_ids))
            )).scalars().all()
            projects_map = {p.id: p for p in projects}

        items = []
        for log in logs:
            actor = users_map.get(log.user_id)
            target = users_map.get(log.target_user_id) if log.target_user_id else None
            project = projects_map.get(log.project_id) if log.project_id else None

            items.append({
                "id": log.id,
                "action": log.action,
                "action_label": ACTION_LABELS.get(log.action, log.action),
                "user_name": actor.full_name if actor else "Неизвестный",
                "user_avatar": actor.avatar_url if actor else None,
                "target_user_name": target.full_name if target else None,
                "project_name": project.name if project else None,
                "details": log.details,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            })

        return {"logs": items, "total": total}
