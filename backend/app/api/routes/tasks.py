"""REST API for tasks — CRUD, status change, position update."""
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func, or_
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.task import Task
from app.models.user import User
from app.models.project import Project
from app.models.team import TeamMember
from app.i18n import t

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class TaskCreate(BaseModel):
    title: str
    description: str | None = None
    priority: str = "medium"
    assignee_id: int | None = None
    deadline: str | None = None
    project_id: int | None = None


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    status: str | None = None
    priority: str | None = None
    assignee_id: int | None = None
    deadline: str | None = None


class TaskPositionUpdate(BaseModel):
    status: str
    position: int


def task_to_dict(task: Task, assignee: User | None = None, creator: User | None = None, subtask_total: int = 0, subtask_done: int = 0, comment_count: int = 0) -> dict:
    return {
        "id": task.id,
        "title": task.title,
        "description": task.description,
        "status": task.status,
        "priority": task.priority,
        "creator_id": task.creator_id,
        "assignee_id": task.assignee_id,
        "assignee": {
            "id": assignee.id,
            "name": assignee.full_name,
            "username": assignee.username,
            "telegram_id": assignee.telegram_id,
            "avatar_url": assignee.avatar_url,
        } if assignee else None,
        "creator": {
            "id": creator.id,
            "name": creator.full_name,
            "username": creator.username,
            "avatar_url": creator.avatar_url,
        } if creator else None,
        "deadline": task.deadline.isoformat() if task.deadline else None,
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
        "position": task.position,
        "subtask_total": subtask_total,
        "subtask_done": subtask_done,
        "comment_count": comment_count,
        "project_id": task.project_id,
        "project_name": task.project.name if task.project else None,
        "tags": task.tags or [],
        "created_at": task.created_at.isoformat() if task.created_at else None,
        "updated_at": task.updated_at.isoformat() if task.updated_at else None,
        "deleted_at": task.deleted_at.isoformat() if task.deleted_at else None,
        "archived_at": task.archived_at.isoformat() if task.archived_at else None,
    }


@router.get("")
async def list_tasks(
    project_id: int | None = None,
    status: str | None = None,
    assignee_id: int | None = None,
    limit: int = 100,
    telegram_id: int | None = None,
):
    async with async_session() as session:
        # Get user
        if telegram_id:
            stmt_u = select(User).where(User.telegram_id == telegram_id)
            result_u = await session.execute(stmt_u)
            user = result_u.scalar_one_or_none()
            if not user:
                return {"tasks": []}
        else:
            return {"tasks": []}

        # Build query
        stmt = select(Task).options(selectinload(Task.project))

        # Exclude soft-deleted and archived tasks
        stmt = stmt.where(Task.deleted_at.is_(None))
        stmt = stmt.where(Task.archived_at.is_(None))

        if project_id:
            stmt = stmt.where(Task.project_id == project_id)
        else:
            # Get all projects user is member of
            member_stmt = select(TeamMember.project_id).where(TeamMember.user_id == user.id)
            result_m = await session.execute(member_stmt)
            project_ids = [r[0] for r in result_m.all()]
            if project_ids:
                stmt = stmt.where(Task.project_id.in_(project_ids))
            else:
                return {"tasks": []}

        if status:
            stmt = stmt.where(Task.status == status)
        if assignee_id:
            stmt = stmt.where(Task.assignee_id == assignee_id)

        stmt = stmt.order_by(Task.position, Task.created_at.desc()).limit(limit)
        result = await session.execute(stmt)
        tasks = result.scalars().all()

        # Fetch assignees
        user_ids = set()
        for t in tasks:
            if t.assignee_id:
                user_ids.add(t.assignee_id)
            user_ids.add(t.creator_id)

        users_map = {}
        if user_ids:
            stmt_users = select(User).where(User.id.in_(user_ids))
            res_users = await session.execute(stmt_users)
            for u in res_users.scalars().all():
                users_map[u.id] = u

        # Fetch subtask counts
        from app.models.subtask import Subtask
        subtask_counts = {}
        if tasks:
            task_ids = [t.id for t in tasks]
            stmt_sub = (
                select(
                    Subtask.task_id,
                    func.count(Subtask.id).label("total"),
                    func.count(Subtask.id).filter(Subtask.completed == True).label("done"),
                )
                .where(Subtask.task_id.in_(task_ids))
                .group_by(Subtask.task_id)
            )
            res_sub = await session.execute(stmt_sub)
            for row in res_sub.all():
                subtask_counts[row[0]] = {"total": row[1], "done": row[2]}

        # Fetch comment counts
        from app.models.comment import Comment
        comment_counts = {}
        if tasks:
            stmt_com = (
                select(Comment.task_id, func.count(Comment.id))
                .where(Comment.task_id.in_(task_ids))
                .group_by(Comment.task_id)
            )
            res_com = await session.execute(stmt_com)
            for row in res_com.all():
                comment_counts[row[0]] = row[1]

        return {
            "tasks": [
                task_to_dict(
                    t, users_map.get(t.assignee_id), users_map.get(t.creator_id),
                    subtask_counts.get(t.id, {}).get("total", 0),
                    subtask_counts.get(t.id, {}).get("done", 0),
                    comment_counts.get(t.id, 0),
                )
                for t in tasks
            ]
        }


@router.post("")
async def create_task(data: TaskCreate, telegram_id: int | None = None):
    async with async_session() as session:
        if not telegram_id:
            raise HTTPException(400, "telegram_id required")

        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        # Get project
        pid = data.project_id
        if not pid:
            from app.services.project_service import get_or_create_default_project
            project = await get_or_create_default_project(session, user.id)
            pid = project.id

        # Get max position
        stmt_pos = select(func.coalesce(func.max(Task.position), 0)).where(
            Task.project_id == pid, Task.status == "todo"
        )
        max_pos = (await session.execute(stmt_pos)).scalar() or 0

        deadline = None
        if data.deadline:
            try:
                deadline = datetime.fromisoformat(data.deadline)
            except ValueError:
                pass

        task = Task(
            project_id=pid,
            title=data.title,
            description=data.description,
            creator_id=user.id,
            assignee_id=data.assignee_id,
            priority=data.priority,
            deadline=deadline,
            position=max_pos + 1,
        )
        session.add(task)
        await session.flush()

        await session.commit()

        # Audit log
        try:
            from app.utils.audit import log_action
            project = (await session.execute(select(Project).where(Project.id == pid))).scalar_one_or_none()
            ws_id = project.workspace_id if project else 0
            await log_action(session, ws_id or 0, user.id, "task_create",
                             project_id=pid, details=task.title)
            await session.commit()
        except Exception:
            pass

        # Re-fetch with project eagerly loaded
        stmt_task = select(Task).options(selectinload(Task.project)).where(Task.id == task.id)
        task = (await session.execute(stmt_task)).scalar_one()

        return task_to_dict(task)



@router.post("/{task_id}/archive")
async def archive_task(task_id: int, telegram_id: int | None = None):
    """Archive a task — move to bin with archived status."""
    async with async_session() as session:
        if not telegram_id:
            raise HTTPException(400, "telegram_id required")
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        # Permission: owner/admin or creator
        tm = (await session.execute(
            select(TeamMember).where(TeamMember.user_id == user.id, TeamMember.project_id == task.project_id)
        )).scalar_one_or_none()
        role = tm.role if tm else "member"
        is_admin = role in ("owner", "admin")
        is_creator = user.id == task.creator_id
        if not is_admin and not is_creator:
            raise HTTPException(403, "Нет прав для архивации")

        task.archived_at = datetime.utcnow()
        await session.commit()

        # Audit log
        try:
            from app.utils.audit import log_action
            project = (await session.execute(select(Project).where(Project.id == task.project_id))).scalar_one_or_none()
            ws_id = project.workspace_id if project else 0
            await log_action(session, ws_id or 0, user.id, "task_archive",
                             project_id=task.project_id, details=task.title)
            await session.commit()
        except Exception:
            pass

        return {"ok": True}


@router.patch("/{task_id}/unarchive")
async def unarchive_task(task_id: int):
    """Unarchive a task — return to board."""
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")
        if task.archived_at is None:
            raise HTTPException(400, "Task is not archived")
        task.archived_at = None
        await session.commit()
        return {"ok": True}


@router.get("/bin")
async def list_bin_tasks(
    project_id: int | None = None,
    telegram_id: int | None = None,
):
    """List tasks in bin — both deleted and archived."""
    async with async_session() as session:
        if not telegram_id:
            return {"tasks": []}

        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"tasks": []}

        stmt = select(Task).options(selectinload(Task.project))
        stmt = stmt.where(or_(Task.deleted_at.is_not(None), Task.archived_at.is_not(None)))

        if project_id:
            stmt = stmt.where(Task.project_id == project_id)
        else:
            member_stmt = select(TeamMember.project_id).where(TeamMember.user_id == user.id)
            result_m = await session.execute(member_stmt)
            project_ids = [r[0] for r in result_m.all()]
            if project_ids:
                stmt = stmt.where(Task.project_id.in_(project_ids))
            else:
                return {"tasks": []}

        stmt = stmt.order_by(Task.updated_at.desc())
        result = await session.execute(stmt)
        tasks = result.scalars().all()

        # Fetch users
        user_ids = set()
        for t in tasks:
            if t.assignee_id:
                user_ids.add(t.assignee_id)
            user_ids.add(t.creator_id)

        users_map = {}
        if user_ids:
            stmt_users = select(User).where(User.id.in_(user_ids))
            res_users = await session.execute(stmt_users)
            for u in res_users.scalars().all():
                users_map[u.id] = u

        result_tasks = []
        for t in tasks:
            d = task_to_dict(t, users_map.get(t.assignee_id), users_map.get(t.creator_id))
            # Compute bin_status
            if t.deleted_at:
                d["bin_status"] = "deleted"
            elif t.archived_at and t.status == "done":
                d["bin_status"] = "archived_done"
            else:
                d["bin_status"] = "archived"
            result_tasks.append(d)

        return {"tasks": result_tasks}


@router.get("/deleted")
async def list_deleted_tasks(
    project_id: int | None = None,
    telegram_id: int | None = None,
):
    """List soft-deleted tasks (trash/recycle bin)."""
    async with async_session() as session:
        if not telegram_id:
            return {"tasks": []}

        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"tasks": []}

        stmt = select(Task).options(selectinload(Task.project))
        stmt = stmt.where(Task.deleted_at.is_not(None))

        if project_id:
            stmt = stmt.where(Task.project_id == project_id)
        else:
            member_stmt = select(TeamMember.project_id).where(TeamMember.user_id == user.id)
            result_m = await session.execute(member_stmt)
            project_ids = [r[0] for r in result_m.all()]
            if project_ids:
                stmt = stmt.where(Task.project_id.in_(project_ids))
            else:
                return {"tasks": []}

        stmt = stmt.order_by(Task.deleted_at.desc())
        result = await session.execute(stmt)
        tasks = result.scalars().all()

        # Fetch users
        user_ids = set()
        for t in tasks:
            if t.assignee_id:
                user_ids.add(t.assignee_id)
            user_ids.add(t.creator_id)

        users_map = {}
        if user_ids:
            stmt_users = select(User).where(User.id.in_(user_ids))
            res_users = await session.execute(stmt_users)
            for u in res_users.scalars().all():
                users_map[u.id] = u

        return {
            "tasks": [
                task_to_dict(t, users_map.get(t.assignee_id), users_map.get(t.creator_id))
                for t in tasks
            ]
        }


@router.get("/{task_id}")
async def get_task(task_id: int):
    async with async_session() as session:
        stmt = select(Task).options(selectinload(Task.project)).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        assignee = None
        if task.assignee_id:
            assignee = (await session.execute(select(User).where(User.id == task.assignee_id))).scalar_one_or_none()

        creator = (await session.execute(select(User).where(User.id == task.creator_id))).scalar_one_or_none()

        return task_to_dict(task, assignee, creator)


@router.patch("/{task_id}")
async def update_task(task_id: int, data: TaskUpdate, telegram_id: int | None = None):
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        # Permission check
        editor = None
        editor_role = None
        if telegram_id:
            editor = (await session.execute(
                select(User).where(User.telegram_id == telegram_id)
            )).scalar_one_or_none()
            if editor:
                tm = (await session.execute(
                    select(TeamMember).where(
                        TeamMember.user_id == editor.id,
                        TeamMember.project_id == task.project_id,
                    )
                )).scalar_one_or_none()
                editor_role = tm.role if tm else "member"

                is_creator = editor.id == task.creator_id
                is_admin = editor_role in ("owner", "admin")
                # All members can now edit tasks freely

        # Collect changes for notification
        changes = []
        if data.title is not None and data.title != task.title:
            changes.append(("Название", task.title, data.title))
            task.title = data.title
        if data.description is not None and data.description != (task.description or ""):
            changes.append(("Описание", "...", "..."))
            task.description = data.description
        if data.status is not None and data.status != task.status:
            status_labels = {"todo": "К выполнению", "in_progress": "В работе", "review": "На проверке", "done": "Готово"}
            changes.append(("Статус", status_labels.get(task.status, task.status), status_labels.get(data.status, data.status)))
            task.status = data.status
            if data.status == "done":
                task.completed_at = datetime.utcnow()
            elif task.completed_at:
                task.completed_at = None
        if data.priority is not None and data.priority != task.priority:
            prio_labels = {"low": "Низкий", "medium": "Средний", "high": "Высокий", "urgent": "Срочный"}
            changes.append(("Приоритет", prio_labels.get(task.priority, task.priority), prio_labels.get(data.priority, data.priority)))
            task.priority = data.priority
        if data.assignee_id is not None and data.assignee_id != task.assignee_id:
            # Resolve names for notification
            old_assignee_name = "—"
            new_assignee_name = "—"
            if task.assignee_id:
                old_a = (await session.execute(select(User).where(User.id == task.assignee_id))).scalar_one_or_none()
                if old_a: old_assignee_name = old_a.full_name
            if data.assignee_id:
                new_a = (await session.execute(select(User).where(User.id == data.assignee_id))).scalar_one_or_none()
                if new_a: new_assignee_name = new_a.full_name
            changes.append(("Исполнитель", old_assignee_name, new_assignee_name))
            task.assignee_id = data.assignee_id
        if data.deadline is not None:
            old_dl = task.deadline.strftime("%d.%m.%Y %H:%M") if task.deadline else "—"
            try:
                new_dl_dt = datetime.fromisoformat(data.deadline) if data.deadline else None
                new_dl = new_dl_dt.strftime("%d.%m.%Y %H:%M") if new_dl_dt else "—"
                if str(task.deadline) != str(new_dl_dt):
                    changes.append(("Дедлайн", old_dl, new_dl))
                task.deadline = new_dl_dt
            except ValueError:
                task.deadline = None

        # Audit log for task updates
        if changes:
            try:
                from app.utils.audit import log_action
                project = (await session.execute(select(Project).where(Project.id == task.project_id))).scalar_one_or_none()
                ws_id = project.workspace_id if project else 0
                change_summary = ", ".join([f"{c[0]}: {c[1]}→{c[2]}" for c in changes[:3]])
                await log_action(session, ws_id or 0, editor.id if editor else 0, "task_update",
                                 project_id=task.project_id, details=f"{task.title}: {change_summary}")
            except Exception:
                pass

        await session.commit()

        # Send notifications about task changes
        if editor and changes:
            try:
                from app.bot.bot import bot as tg_bot
                from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

                change_lines = "\n".join([f"• {c[0]}: {c[1]} → <b>{c[2]}</b>" for c in changes])
                kb = InlineKeyboardMarkup(inline_keyboard=[
                    [InlineKeyboardButton(text="📋 Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
                ])

                # 1. Send to group chat
                project = (await session.execute(
                    select(Project).where(Project.id == task.project_id)
                )).scalar_one_or_none()
                if project and project.group_chat_id:
                    await tg_bot.send_message(
                        chat_id=project.group_chat_id,
                        text=f"{t('task_changed.title', 'ru')}\n\n"
                             f"\U0001f4cb {task.title}\n"
                             f"\U0001f464 {t('task_changed.changed_by', 'ru')}: {editor.full_name}\n\n{change_lines}",
                        parse_mode="HTML",
                        reply_markup=kb,
                    )

                # 2. Notify task creator (if not the editor)
                if task.creator_id != editor.id:
                    creator = (await session.execute(
                        select(User).where(User.id == task.creator_id)
                    )).scalar_one_or_none()
                    if creator and creator.telegram_id:
                        _clang = getattr(creator, "language", "ru") or "ru"
                        await tg_bot.send_message(
                            chat_id=creator.telegram_id,
                            text=f"{t('task_changed.title', _clang)}\n\n"
                                 f"\U0001f4cb {task.title}\n"
                                 f"\U0001f464 {t('task_changed.changed_by', _clang)}: {editor.full_name}\n\n{change_lines}",
                            parse_mode="HTML",
                            reply_markup=kb,
                        )

                # 3. Notify assignee (if different from creator and editor)
                if task.assignee_id and task.assignee_id not in (task.creator_id, editor.id):
                    assignee = (await session.execute(
                        select(User).where(User.id == task.assignee_id)
                    )).scalar_one_or_none()
                    if assignee and assignee.telegram_id:
                        _alang = getattr(assignee, "language", "ru") or "ru"
                        await tg_bot.send_message(
                            chat_id=assignee.telegram_id,
                            text=f"{t('task_changed.title', _alang)}\n\n"
                                 f"\U0001f4cb {task.title}\n"
                                 f"\U0001f464 {t('task_changed.changed_by', _alang)}: {editor.full_name}\n\n{change_lines}",
                            parse_mode="HTML",
                            reply_markup=kb,
                        )

                # 4. Notify project leader (owner role in team, not director/admin)
                leader_stmt = (
                    select(User)
                    .join(TeamMember, TeamMember.user_id == User.id)
                    .where(
                        TeamMember.project_id == task.project_id,
                        TeamMember.role == "owner",
                    )
                )
                leaders = (await session.execute(leader_stmt)).scalars().all()
                notified_ids = {editor.id, task.creator_id, task.assignee_id or 0}
                for leader in leaders:
                    if leader.id not in notified_ids and leader.telegram_id:
                        _llang = getattr(leader, "language", "ru") or "ru"
                        await tg_bot.send_message(
                            chat_id=leader.telegram_id,
                            text=f"{t('task_changed.title', _llang)}\n\n"
                                 f"\U0001f4cb {task.title}\n"
                                 f"\U0001f464 {t('task_changed.changed_by', _llang)}: {editor.full_name}\n\n{change_lines}",
                            parse_mode="HTML",
                            reply_markup=kb,
                        )
            except Exception:
                pass  # Don't fail on notification errors

        # Re-fetch with project eagerly loaded
        stmt_fresh = select(Task).options(selectinload(Task.project)).where(Task.id == task_id)
        task = (await session.execute(stmt_fresh)).scalar_one()

        return task_to_dict(task)


@router.patch("/{task_id}/position")
async def update_position(task_id: int, data: TaskPositionUpdate):
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        task.status = data.status
        task.position = data.position
        if data.status == "done":
            task.completed_at = datetime.utcnow()
        elif task.completed_at and data.status != "done":
            task.completed_at = None

        await session.commit()
        return {"ok": True}


@router.patch("/{task_id}/restore")
async def restore_task(task_id: int):
    """Restore a soft-deleted task from trash."""
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")
        if task.deleted_at is None and task.archived_at is None:
            raise HTTPException(400, "Task is not deleted or archived")
        task.deleted_at = None
        task.archived_at = None
        await session.commit()

        # Audit log
        try:
            from app.utils.audit import log_action
            project = (await session.execute(select(Project).where(Project.id == task.project_id))).scalar_one_or_none()
            ws_id = project.workspace_id if project else 0
            await log_action(session, ws_id or 0, 0, "task_restore",
                             project_id=task.project_id, details=task.title)
            await session.commit()
        except Exception:
            pass

        return {"ok": True}




@router.delete("/{task_id}")
async def delete_task(task_id: int):
    """Soft delete — move task to trash."""
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        now = datetime.utcnow()
        task.deleted_at = now

        await session.commit()

        # Audit log (separate session to avoid FK issues)
        try:
            from app.utils.audit import log_action
            async with async_session() as audit_s:
                project = (await audit_s.execute(select(Project).where(Project.id == task.project_id))).scalar_one_or_none()
                ws_id = project.workspace_id if project else 0
                await log_action(audit_s, ws_id or 0, task.creator_id or 0, "task_delete",
                                 project_id=task.project_id, details=task.title)
                await audit_s.commit()
        except Exception:
            pass

        return {"ok": True}


@router.delete("/{task_id}/permanent")
async def permanent_delete_task(task_id: int):
    """Permanently delete a task (no recovery)."""
    async with async_session() as session:
        stmt = select(Task).where(Task.id == task_id)
        task = (await session.execute(stmt)).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")
        await session.delete(task)
        await session.commit()
        return {"ok": True}
