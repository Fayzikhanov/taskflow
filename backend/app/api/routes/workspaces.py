"""REST API for workspaces."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.workspace import Workspace
from app.models.workspace_member import WorkspaceMember
from app.models.project import Project
from app.models.task import Task
from app.models.user import User
from app.i18n import t
from app.services.workspace_service import (
    create_workspace, get_user_workspaces, get_workspace_by_id,
    get_workspace_by_invite, join_workspace, get_or_create_default_workspace,
)

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


class WorkspaceCreate(BaseModel):
    name: str


@router.get("")
async def list_workspaces(telegram_id: int):
    """Get all workspaces for current user."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"workspaces": []}

        workspaces = await get_user_workspaces(session, user.id)

        items = []
        for ws in workspaces:
            # Count projects
            project_count = (await session.execute(
                select(func.count()).where(Project.workspace_id == ws.id, Project.is_archived == False)
            )).scalar() or 0

            # Count members
            member_count = (await session.execute(
                select(func.count()).where(WorkspaceMember.workspace_id == ws.id)
            )).scalar() or 0

            # Get user's role
            role_stmt = select(WorkspaceMember.role).where(
                WorkspaceMember.workspace_id == ws.id,
                WorkspaceMember.user_id == user.id,
            )
            role = (await session.execute(role_stmt)).scalar() or "member"

            items.append({
                "id": ws.id,
                "name": ws.name,
                "plan": ws.plan,
                "invite_code": ws.invite_code if role in ("owner", "admin") else None,
                "role": role,
                "project_count": project_count,
                "member_count": member_count,
                "created_at": ws.created_at.isoformat() if ws.created_at else None,
            })

        return {"workspaces": items}


@router.post("")
async def create_workspace_endpoint(data: WorkspaceCreate, telegram_id: int):
    """Create a new workspace."""
    if not data.name.strip():
        raise HTTPException(400, "Name required")

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        workspace = await create_workspace(session, data.name.strip(), user.id)

        return {
            "id": workspace.id,
            "name": workspace.name,
            "plan": workspace.plan,
            "invite_code": workspace.invite_code,
        }


@router.get("/{workspace_id}")
async def get_workspace(workspace_id: int, telegram_id: int):
    """Get workspace details with stats."""
    async with async_session() as session:
        ws = await get_workspace_by_id(session, workspace_id)
        if not ws:
            raise HTTPException(404, "Workspace not found")

        # Verify access
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        role_stmt = select(WorkspaceMember.role).where(
            WorkspaceMember.workspace_id == workspace_id,
            WorkspaceMember.user_id == user.id,
        )
        role = (await session.execute(role_stmt)).scalar()
        if not role:
            raise HTTPException(403, "Not a member of this workspace")

        # Stats
        project_count = (await session.execute(
            select(func.count()).where(Project.workspace_id == ws.id, Project.is_archived == False)
        )).scalar() or 0

        member_count = (await session.execute(
            select(func.count()).where(WorkspaceMember.workspace_id == ws.id)
        )).scalar() or 0

        total_tasks = (await session.execute(
            select(func.count())
            .select_from(Task)
            .join(Project, Task.project_id == Project.id)
            .where(Project.workspace_id == ws.id)
        )).scalar() or 0

        done_tasks = (await session.execute(
            select(func.count())
            .select_from(Task)
            .join(Project, Task.project_id == Project.id)
            .where(Project.workspace_id == ws.id, Task.status == "done")
        )).scalar() or 0

        return {
            "id": ws.id,
            "name": ws.name,
            "plan": ws.plan,
            "invite_code": ws.invite_code if role in ("owner", "admin") else None,
            "role": role,
            "project_count": project_count,
            "member_count": member_count,
            "total_tasks": total_tasks,
            "done_tasks": done_tasks,
            "created_at": ws.created_at.isoformat() if ws.created_at else None,
        }


@router.post("/join/{invite_code}")
async def join_workspace_endpoint(invite_code: str, telegram_id: int):
    """Join workspace by invite code."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        ws = await get_workspace_by_invite(session, invite_code)
        if not ws:
            raise HTTPException(404, "Invalid invite code")

        success = await join_workspace(session, ws.id, user.id)

        # Audit log
        if success:
            try:
                from app.utils.audit import log_action
                await log_action(session, ws.id, user.id, "member_add",
                                 target_user_id=user.id, details=f"Присоединился по инвайту")
                await session.commit()
            except Exception:
                pass

        return {
            "joined": success,
            "workspace": {"id": ws.id, "name": ws.name},
        }


@router.get("/{workspace_id}/members")
async def workspace_members(workspace_id: int, telegram_id: int | None = None):
    """Get members of workspace — filtered by visibility (tree).

    Workspace owner sees everyone.
    Others see: themselves + members of projects where they have owner/admin role +
    members of all descendant projects of those.
    """
    async with async_session() as session:
        # Find viewer
        viewer = None
        viewer_ws_role = None
        if telegram_id:
            viewer = (await session.execute(
                select(User).where(User.telegram_id == telegram_id)
            )).scalar_one_or_none()
            if viewer:
                viewer_ws_role = (await session.execute(
                    select(WorkspaceMember.role).where(
                        WorkspaceMember.workspace_id == workspace_id,
                        WorkspaceMember.user_id == viewer.id,
                    )
                )).scalar()

        # Owner/admin of workspace sees everyone
        show_all = (not viewer) or viewer_ws_role in ("owner", "admin")

        allowed_user_ids: set[int] | None = None
        if not show_all and viewer:
            # Compute visible user ids via project tree
            from app.models.project import Project
            from app.models.team import TeamMember
            # Projects where viewer is member
            direct_rows = (await session.execute(
                select(Project, TeamMember.role)
                .join(TeamMember, TeamMember.project_id == Project.id)
                .where(TeamMember.user_id == viewer.id, Project.is_archived == False)
            )).all()
            direct_project_ids = {p.id for p, _ in direct_rows}
            admin_project_ids = [p.id for p, role in direct_rows if role in ("owner", "admin")]

            visible_project_ids = set(direct_project_ids)
            if admin_project_ids:
                to_visit = list(admin_project_ids)
                while to_visit:
                    batch = to_visit
                    to_visit = []
                    children = (await session.execute(
                        select(Project.id).where(
                            Project.parent_id.in_(batch),
                            Project.is_archived == False,
                        )
                    )).scalars().all()
                    for cid in children:
                        if cid not in visible_project_ids:
                            visible_project_ids.add(cid)
                            to_visit.append(cid)

            if visible_project_ids:
                user_ids = (await session.execute(
                    select(TeamMember.user_id).where(TeamMember.project_id.in_(visible_project_ids))
                )).scalars().all()
                allowed_user_ids = set(user_ids)
                allowed_user_ids.add(viewer.id)
            else:
                allowed_user_ids = {viewer.id}

        stmt = (
            select(WorkspaceMember, User)
            .join(User, WorkspaceMember.user_id == User.id)
            .where(WorkspaceMember.workspace_id == workspace_id)
            .order_by(WorkspaceMember.role.desc(), WorkspaceMember.joined_at)
        )
        result = await session.execute(stmt)

        members = []
        for wm, user in result.all():
            if allowed_user_ids is not None and user.id not in allowed_user_ids:
                continue
            members.append({
                "id": user.id,
                "telegram_id": user.telegram_id,
                "name": user.full_name,
                "username": user.username,
                "role": wm.role,
                "avatar_url": user.avatar_url,
            })

        return {"members": members}


class WorkspaceRename(BaseModel):
    name: str


@router.patch("/{workspace_id}")
async def rename_workspace(workspace_id: int, data: WorkspaceRename, telegram_id: int):
    """Rename workspace. Only owner/admin can do this."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        # Check role
        role = (await session.execute(
            select(WorkspaceMember.role).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == user.id,
            )
        )).scalar()
        if role not in ("owner", "admin"):
            raise HTTPException(403, "Only owner or admin can rename workspace")

        ws = await get_workspace_by_id(session, workspace_id)
        if not ws:
            raise HTTPException(404, "Workspace not found")

        ws.name = data.name.strip()
        await session.commit()
        return {"ok": True, "name": ws.name}


class RoleChange(BaseModel):
    role: str  # owner, admin, member


@router.patch("/{workspace_id}/members/{user_id}/role")
async def change_member_role(workspace_id: int, user_id: int, data: RoleChange, telegram_id: int):
    """Change member's role. Only owner can do this."""
    if data.role not in ("owner", "admin", "member"):
        raise HTTPException(400, "Invalid role")

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        current_user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not current_user:
            raise HTTPException(404, "User not found")

        # Check that current user is owner
        my_role = (await session.execute(
            select(WorkspaceMember.role).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == current_user.id,
            )
        )).scalar()
        if my_role != "owner":
            raise HTTPException(403, "Only owner can change roles")

        # Find target member
        target_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == user_id,
            )
        )).scalar_one_or_none()
        if not target_wm:
            raise HTTPException(404, "Member not found")

        # If making someone else owner, transfer ownership
        if data.role == "owner":
            # Current owner becomes admin
            my_wm = (await session.execute(
                select(WorkspaceMember).where(
                    WorkspaceMember.workspace_id == workspace_id,
                    WorkspaceMember.user_id == current_user.id,
                )
            )).scalar_one_or_none()
            if my_wm:
                my_wm.role = "admin"

            # Update workspace owner_id
            ws = await get_workspace_by_id(session, workspace_id)
            if ws:
                ws.owner_id = user_id

        old_role = target_wm.role
        target_wm.role = data.role

        # Audit log
        try:
            from app.utils.audit import log_action
            await log_action(session, workspace_id, current_user.id, "role_change",
                             target_user_id=user_id, details=f"{old_role} → {data.role}")
        except Exception:
            pass

        await session.commit()

        return {"ok": True, "user_id": user_id, "new_role": data.role}


@router.delete("/{workspace_id}/members/{user_id}")
async def remove_member(workspace_id: int, user_id: int, telegram_id: int):
    """Remove member from workspace. Owner/admin can do this."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        current_user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not current_user:
            raise HTTPException(404, "User not found")

        my_role = (await session.execute(
            select(WorkspaceMember.role).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == current_user.id,
            )
        )).scalar()
        if my_role not in ("owner", "admin"):
            raise HTTPException(403, "Only owner or admin can remove members")

        # Can't remove owner
        target_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == user_id,
            )
        )).scalar_one_or_none()
        if not target_wm:
            raise HTTPException(404, "Member not found")
        if target_wm.role == "owner":
            raise HTTPException(400, "Cannot remove workspace owner")

        # Audit log
        try:
            from app.utils.audit import log_action
            await log_action(session, workspace_id, current_user.id, "member_remove",
                             target_user_id=user_id)
            await session.flush()
        except Exception:
            pass

        await session.delete(target_wm)
        await session.commit()
        return {"ok": True}


@router.post("/transfer-director")
async def transfer_director(data: dict, telegram_id: int):
    """Transfer director role to another workspace member. Only current director can do this."""
    target_user_id = data.get("user_id")
    if not target_user_id:
        raise HTTPException(400, "user_id required")

    async with async_session() as session:
        from app.models.workspace import Workspace

        # Find current user
        current_user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not current_user:
            raise HTTPException(404, "User not found")

        # Find workspace where current user is owner (director)
        ws = (await session.execute(
            select(Workspace).where(Workspace.owner_id == current_user.id)
        )).scalar_one_or_none()
        if not ws:
            raise HTTPException(403, "Вы не являетесь директором")

        # Can't transfer to self
        if target_user_id == current_user.id:
            raise HTTPException(400, "Нельзя передать роль самому себе")

        # Check target is workspace member
        target_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == ws.id,
                WorkspaceMember.user_id == target_user_id,
            )
        )).scalar_one_or_none()
        if not target_wm:
            raise HTTPException(404, "Пользователь не является участником команды")

        target_user = (await session.execute(
            select(User).where(User.id == target_user_id)
        )).scalar_one_or_none()
        if not target_user:
            raise HTTPException(404, "Пользователь не найден")

        # Transfer: update workspace owner
        ws.owner_id = target_user_id

        # Update roles: new director -> owner, old director -> admin
        target_wm.role = "owner"

        current_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == ws.id,
                WorkspaceMember.user_id == current_user.id,
            )
        )).scalar_one_or_none()
        if current_wm:
            current_wm.role = "admin"

        # Audit log
        try:
            from app.utils.audit import log_action
            await log_action(
                session, ws.id, current_user.id, "director_transfer",
                target_user_id=target_user_id,
                details=f"{current_user.full_name} → {target_user.full_name}",
            )
        except Exception:
            pass

        await session.commit()

        # Send Telegram notifications
        try:
            from app.bot.bot import bot as tg_bot
            # Notify new director
            if target_user.telegram_id:
                await tg_bot.send_message(
                    chat_id=target_user.telegram_id,
                    text=f"\U0001f451 <b>{t('director_transfer.you_are_director', getattr(target_user, 'language', 'ru') or 'ru')}</b>\n\n"
                         f"{current_user.full_name} \u2192 <b>{ws.name}</b>\n\n"
                         f"{t('director_transfer.full_control', getattr(target_user, 'language', 'ru') or 'ru')}",
                    parse_mode="HTML",
                )
            # Notify old director (confirmation)
            if current_user.telegram_id:
                await tg_bot.send_message(
                    chat_id=current_user.telegram_id,
                    text=f"\u2705 <b>{t('director_transfer.role_transferred', getattr(current_user, 'language', 'ru') or 'ru')}</b>\n\n"
                         f"<b>{ws.name}</b> \u2192 {target_user.full_name}\n"
                         f"{t('director_transfer.your_new_role_admin', getattr(current_user, 'language', 'ru') or 'ru')}",
                    parse_mode="HTML",
                )
        except Exception:
            pass  # Don't fail on notification errors

        return {
            "ok": True,
            "new_director": {"id": target_user.id, "name": target_user.full_name},
            "your_new_role": "admin",
        }



# === Workspace Schedule ===

class WorkspaceScheduleUpdate(BaseModel):
    work_days: list[int] | None = None
    work_start: str | None = None
    work_end: str | None = None
    morning_notify: bool | None = None
    evening_notify: bool | None = None
    deadline_notify: bool | None = None
    event_remind: bool | None = None


@router.get("/{workspace_id}/schedule")
async def get_workspace_schedule(workspace_id: int):
    """Get workspace work schedule."""
    from app.models.schedule import WorkspaceSchedule

    async with async_session() as session:
        stmt = select(WorkspaceSchedule).where(WorkspaceSchedule.workspace_id == workspace_id)
        schedule = (await session.execute(stmt)).scalar_one_or_none()

        if not schedule:
            return {
                "workspace_id": workspace_id,
                "work_days": [1, 2, 3, 4, 5],
                "work_start": "09:00",
                "work_end": "18:00",
                "morning_notify": True,
                "evening_notify": True,
                "deadline_notify": True,
                "event_remind": True,
            }

        return {
            "workspace_id": schedule.workspace_id,
            "work_days": schedule.work_days,
            "work_start": schedule.work_start,
            "work_end": schedule.work_end,
            "morning_notify": schedule.morning_notify,
            "evening_notify": schedule.evening_notify,
            "deadline_notify": schedule.deadline_notify,
            "event_remind": schedule.event_remind,
        }


@router.patch("/{workspace_id}/schedule")
async def update_workspace_schedule(workspace_id: int, data: WorkspaceScheduleUpdate, telegram_id: int | None = None):
    """Update workspace work schedule."""
    from app.models.schedule import WorkspaceSchedule

    async with async_session() as session:
        stmt = select(WorkspaceSchedule).where(WorkspaceSchedule.workspace_id == workspace_id)
        schedule = (await session.execute(stmt)).scalar_one_or_none()

        if not schedule:
            schedule = WorkspaceSchedule(workspace_id=workspace_id)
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

        if telegram_id:
            try:
                from app.utils.audit import log_action
                import json
                user = (await session.execute(
                    select(User).where(User.telegram_id == telegram_id)
                )).scalar_one_or_none()
                if user:
                    changes = data.model_dump(exclude_none=True)
                    await log_action(session, workspace_id, user.id, "schedule_change",
                                     details=json.dumps(changes, ensure_ascii=False))
                    await session.commit()
            except Exception:
                pass

        return {
            "workspace_id": schedule.workspace_id,
            "work_days": schedule.work_days,
            "work_start": schedule.work_start,
            "work_end": schedule.work_end,
            "morning_notify": schedule.morning_notify,
            "evening_notify": schedule.evening_notify,
            "deadline_notify": schedule.deadline_notify,
            "event_remind": schedule.event_remind,
        }
