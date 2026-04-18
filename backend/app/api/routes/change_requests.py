"""REST API for change requests — members request task changes, owners approve/reject."""
from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, and_
from sqlalchemy.orm import selectinload

from app.utils.db import async_session
from app.models.change_request import ChangeRequest
from app.models.task import Task
from app.models.user import User
from app.models.team import TeamMember

router = APIRouter(prefix="/api", tags=["change-requests"])

RESTRICTED_FIELDS = {"priority", "deadline", "status", "general"}

FIELD_LABELS = {
    "priority": "Приоритет",
    "deadline": "Дедлайн",
    "status": "Статус",
}

PRIORITY_LABELS = {
    "low": "Низкий",
    "medium": "Средний",
    "high": "Высокий",
    "urgent": "Срочный",
}


class ChangeRequestCreate(BaseModel):
    field: str
    new_value: str
    reason: str | None = None


def cr_to_dict(cr: ChangeRequest, requester_name: str = "", task_title: str = "") -> dict:
    return {
        "id": cr.id,
        "task_id": cr.task_id,
        "task_title": task_title,
        "requester_id": cr.requester_id,
        "requester_name": requester_name,
        "field": cr.field,
        "field_label": FIELD_LABELS.get(cr.field, cr.field),
        "old_value": cr.old_value,
        "new_value": cr.new_value,
        "reason": cr.reason,
        "status": cr.status,
        "reviewer_id": cr.reviewer_id,
        "resolved_at": cr.resolved_at.isoformat() if cr.resolved_at else None,
        "created_at": cr.created_at.isoformat() if cr.created_at else None,
    }


async def get_user_role(session, user_id: int, project_id: int) -> str | None:
    """Get user's role in a project. Returns None if not a member."""
    stmt = select(TeamMember).where(
        and_(TeamMember.user_id == user_id, TeamMember.project_id == project_id)
    )
    tm = (await session.execute(stmt)).scalar_one_or_none()
    return tm.role if tm else None


@router.post("/tasks/{task_id}/change-request")
async def create_change_request(task_id: int, data: ChangeRequestCreate, telegram_id: int | None = None):
    """Member creates a change request for a restricted field."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    if data.field not in RESTRICTED_FIELDS:
        raise HTTPException(400, f"Field '{data.field}' does not require approval")

    async with async_session() as session:
        # Get user
        user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        # Get task
        task = (await session.execute(
            select(Task).where(Task.id == task_id)
        )).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        # Get current value
        old_value = None
        if data.field == "priority":
            old_value = task.priority
        elif data.field == "deadline":
            old_value = task.deadline.isoformat() if task.deadline else None
        elif data.field == "status":
            old_value = task.status

        # Cancel old pending request for same field (replace with new one)
        existing = (await session.execute(
            select(ChangeRequest).where(and_(
                ChangeRequest.task_id == task_id,
                ChangeRequest.field == data.field,
                ChangeRequest.status == "pending",
            ))
        )).scalar_one_or_none()
        if existing:
            existing.status = "replaced"
            existing.resolved_at = datetime.utcnow()

        cr = ChangeRequest(
            task_id=task_id,
            requester_id=user.id,
            field=data.field,
            old_value=old_value,
            new_value=data.new_value,
            reason=data.reason,
            status="pending",
        )
        session.add(cr)
        await session.commit()
        await session.refresh(cr)

        # Notify project owners via bot
        try:
            owners_stmt = select(TeamMember, User).join(
                User, TeamMember.user_id == User.id
            ).where(and_(
                TeamMember.project_id == task.project_id,
                TeamMember.role.in_(("owner", "admin")),
            ))
            owners = (await session.execute(owners_stmt)).all()

            from app.bot.bot import bot as tg_bot
            from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

            field_label = FIELD_LABELS.get(data.field, data.field)
            old_display = old_value or "—"
            new_display = data.new_value
            if data.field == "priority":
                old_display = PRIORITY_LABELS.get(old_value, old_value or "—")
                new_display = PRIORITY_LABELS.get(data.new_value, data.new_value)
            elif data.field == "deadline":
                try:
                    from datetime import datetime as dt_cls
                    if old_value:
                        old_display = dt_cls.fromisoformat(old_value).strftime("%d.%m.%Y %H:%M")
                    if data.new_value:
                        new_display = dt_cls.fromisoformat(data.new_value).strftime("%d.%m.%Y %H:%M")
                    else:
                        new_display = "Убрать"
                except Exception:
                    pass
            elif data.field == "status":
                status_labels = {"todo": "К выполнению", "in_progress": "В работе", "review": "На проверке", "done": "Готово"}
                old_display = status_labels.get(old_value, old_value or "—")
                new_display = status_labels.get(data.new_value, data.new_value)

            text = (
                f"📋 <b>Запрос на изменение</b>\n\n"
                f"Задача: <b>{task.title}</b> (#{task.id})\n"
                f"От: {user.full_name}\n\n"
                f"Поле: <b>{field_label}</b>\n"
                f"Было: {old_display}\n"
                f"Новое: <b>{new_display}</b>"
            )
            if data.reason:
                text += f"\n\nПричина: {data.reason}"

            kb = InlineKeyboardMarkup(inline_keyboard=[
                [
                    InlineKeyboardButton(text="✅ Одобрить", callback_data=f"cr_approve:{cr.id}"),
                    InlineKeyboardButton(text="❌ Отклонить", callback_data=f"cr_reject:{cr.id}"),
                ]
            ])

            for _, owner_user in owners:
                if owner_user.telegram_id != user.telegram_id:
                    try:
                        await tg_bot.send_message(
                            chat_id=owner_user.telegram_id, text=text,
                            parse_mode="HTML", reply_markup=kb,
                        )
                    except Exception:
                        pass
        except Exception:
            pass  # Don't fail if notification fails

        return cr_to_dict(cr, user.full_name, task.title)


@router.get("/tasks/{task_id}/change-requests")
async def list_task_change_requests(task_id: int):
    """List change requests for a task."""
    async with async_session() as session:
        stmt = (
            select(ChangeRequest, User)
            .join(User, ChangeRequest.requester_id == User.id)
            .where(ChangeRequest.task_id == task_id)
            .order_by(ChangeRequest.created_at.desc())
        )
        result = await session.execute(stmt)

        task = (await session.execute(
            select(Task).where(Task.id == task_id)
        )).scalar_one_or_none()
        task_title = task.title if task else ""

        return {
            "change_requests": [
                cr_to_dict(cr, u.full_name, task_title)
                for cr, u in result.all()
            ]
        }


@router.get("/change-requests/pending")
async def list_pending_requests(project_id: int | None = None, telegram_id: int | None = None):
    """List all pending change requests (for owners/admins)."""
    async with async_session() as session:
        stmt = (
            select(ChangeRequest, User, Task)
            .join(User, ChangeRequest.requester_id == User.id)
            .join(Task, ChangeRequest.task_id == Task.id)
            .where(ChangeRequest.status == "pending")
        )
        if project_id:
            stmt = stmt.where(Task.project_id == project_id)

        stmt = stmt.order_by(ChangeRequest.created_at.desc())
        result = await session.execute(stmt)

        return {
            "change_requests": [
                cr_to_dict(cr, u.full_name, t.title)
                for cr, u, t in result.all()
            ]
        }


@router.patch("/change-requests/{cr_id}/approve")
async def approve_change_request(cr_id: int, telegram_id: int | None = None):
    """Owner approves a change request — applies the change to the task."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    async with async_session() as session:
        reviewer = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not reviewer:
            raise HTTPException(404, "User not found")

        cr = (await session.execute(
            select(ChangeRequest).where(ChangeRequest.id == cr_id)
        )).scalar_one_or_none()
        if not cr:
            raise HTTPException(404, "Change request not found")
        if cr.status != "pending":
            raise HTTPException(400, "Запрос уже обработан")

        # Verify reviewer is owner/admin of the task's project
        task = (await session.execute(
            select(Task).where(Task.id == cr.task_id)
        )).scalar_one_or_none()
        if not task:
            raise HTTPException(404, "Task not found")

        role = await get_user_role(session, reviewer.id, task.project_id)
        if role not in ("owner", "admin"):
            raise HTTPException(403, "Только руководитель может одобрять запросы")

        # Apply the change
        if cr.field == "priority":
            task.priority = cr.new_value
        elif cr.field == "deadline":
            try:
                task.deadline = datetime.fromisoformat(cr.new_value) if cr.new_value else None
            except ValueError:
                pass
        elif cr.field == "status":
            task.status = cr.new_value
            if cr.new_value == "done":
                task.completed_at = datetime.utcnow()

        cr.status = "approved"
        cr.reviewer_id = reviewer.id
        cr.resolved_at = datetime.utcnow()

        await session.commit()

        # Notify requester
        try:
            requester = (await session.execute(
                select(User).where(User.id == cr.requester_id)
            )).scalar_one_or_none()
            if requester and requester.telegram_id:
                from app.bot.bot import bot as tg_bot
                field_label = FIELD_LABELS.get(cr.field, cr.field)
                await tg_bot.send_message(
                    chat_id=requester.telegram_id,
                    text=f"✅ <b>Запрос одобрен!</b>\n\n"
                         f"Задача: <b>{task.title}</b>\n"
                         f"Поле «{field_label}» изменено на: <b>{cr.new_value}</b>\n"
                         f"Одобрил: {reviewer.full_name}",
                    parse_mode="HTML",
                )
        except Exception:
            pass

        return {"ok": True, "status": "approved"}


@router.patch("/change-requests/{cr_id}/reject")
async def reject_change_request(cr_id: int, telegram_id: int | None = None):
    """Owner rejects a change request."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    async with async_session() as session:
        reviewer = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not reviewer:
            raise HTTPException(404, "User not found")

        cr = (await session.execute(
            select(ChangeRequest).where(ChangeRequest.id == cr_id)
        )).scalar_one_or_none()
        if not cr:
            raise HTTPException(404, "Change request not found")
        if cr.status != "pending":
            raise HTTPException(400, "Запрос уже обработан")

        task = (await session.execute(
            select(Task).where(Task.id == cr.task_id)
        )).scalar_one_or_none()

        role = await get_user_role(session, reviewer.id, task.project_id) if task else None
        if role not in ("owner", "admin"):
            raise HTTPException(403, "Только руководитель может отклонять запросы")

        cr.status = "rejected"
        cr.reviewer_id = reviewer.id
        cr.resolved_at = datetime.utcnow()

        await session.commit()

        # Notify requester
        try:
            requester = (await session.execute(
                select(User).where(User.id == cr.requester_id)
            )).scalar_one_or_none()
            if requester and requester.telegram_id:
                from app.bot.bot import bot as tg_bot
                field_label = FIELD_LABELS.get(cr.field, cr.field)
                await tg_bot.send_message(
                    chat_id=requester.telegram_id,
                    text=f"❌ <b>Запрос отклонён</b>\n\n"
                         f"Задача: <b>{task.title if task else '?'}</b>\n"
                         f"Поле «{field_label}» не изменено\n"
                         f"Отклонил: {reviewer.full_name}",
                    parse_mode="HTML",
                )
        except Exception:
            pass

        return {"ok": True, "status": "rejected"}
