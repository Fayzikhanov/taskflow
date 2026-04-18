"""Bot callback handler for change request approve/reject buttons."""
from datetime import datetime

from aiogram import Router, F
from aiogram.types import CallbackQuery
from sqlalchemy import select, and_

from app.utils.db import async_session
from app.models.change_request import ChangeRequest
from app.models.task import Task
from app.models.user import User
from app.models.team import TeamMember

router = Router()

FIELD_LABELS = {"priority": "Приоритет", "deadline": "Дедлайн", "status": "Статус", "general": "Общее"}
PRIORITY_LABELS = {"low": "Низкий", "medium": "Средний", "high": "Высокий", "urgent": "Срочный"}


@router.callback_query(F.data.startswith("cr_approve:"))
async def cb_approve(callback: CallbackQuery):
    cr_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        cr = (await session.execute(
            select(ChangeRequest).where(ChangeRequest.id == cr_id)
        )).scalar_one_or_none()
        if not cr:
            await callback.answer("Запрос не найден")
            return
        if cr.status != "pending":
            await callback.answer("Запрос уже обработан")
            await callback.message.edit_reply_markup(reply_markup=None)
            return

        # Verify caller is owner/admin
        reviewer = (await session.execute(
            select(User).where(User.telegram_id == callback.from_user.id)
        )).scalar_one_or_none()
        if not reviewer:
            await callback.answer("Вы не зарегистрированы")
            return

        task = (await session.execute(
            select(Task).where(Task.id == cr.task_id)
        )).scalar_one_or_none()
        if not task:
            await callback.answer("Задача не найдена")
            return

        tm = (await session.execute(
            select(TeamMember).where(and_(
                TeamMember.user_id == reviewer.id,
                TeamMember.project_id == task.project_id,
            ))
        )).scalar_one_or_none()
        if not tm or tm.role not in ("owner", "admin"):
            await callback.answer("Нет прав на одобрение")
            return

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

        cr.status = "approved"
        cr.reviewer_id = reviewer.id
        cr.resolved_at = datetime.utcnow()
        await session.commit()

        # Notify requester
        requester = (await session.execute(
            select(User).where(User.id == cr.requester_id)
        )).scalar_one_or_none()
        if requester and requester.telegram_id:
            field_label = FIELD_LABELS.get(cr.field, cr.field)
            try:
                await callback.bot.send_message(
                    chat_id=requester.telegram_id,
                    text=f"✅ <b>Запрос одобрен!</b>\n\n"
                         f"Задача: <b>{task.title}</b>\n"
                         f"Поле «{field_label}» изменено\n"
                         f"Одобрил: {reviewer.full_name}",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    # Update message
    await callback.message.edit_text(
        callback.message.text + f"\n\n✅ <b>Одобрено</b> ({reviewer.full_name})",
        parse_mode="HTML",
        reply_markup=None,
    )
    await callback.answer("✅ Одобрено!")


@router.callback_query(F.data.startswith("cr_reject:"))
async def cb_reject(callback: CallbackQuery):
    cr_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        cr = (await session.execute(
            select(ChangeRequest).where(ChangeRequest.id == cr_id)
        )).scalar_one_or_none()
        if not cr:
            await callback.answer("Запрос не найден")
            return
        if cr.status != "pending":
            await callback.answer("Запрос уже обработан")
            await callback.message.edit_reply_markup(reply_markup=None)
            return

        reviewer = (await session.execute(
            select(User).where(User.telegram_id == callback.from_user.id)
        )).scalar_one_or_none()
        if not reviewer:
            await callback.answer("Вы не зарегистрированы")
            return

        task = (await session.execute(
            select(Task).where(Task.id == cr.task_id)
        )).scalar_one_or_none()

        if task:
            tm = (await session.execute(
                select(TeamMember).where(and_(
                    TeamMember.user_id == reviewer.id,
                    TeamMember.project_id == task.project_id,
                ))
            )).scalar_one_or_none()
            if not tm or tm.role not in ("owner", "admin"):
                await callback.answer("Нет прав")
                return

        cr.status = "rejected"
        cr.reviewer_id = reviewer.id
        cr.resolved_at = datetime.utcnow()
        await session.commit()

        # Notify requester
        requester = (await session.execute(
            select(User).where(User.id == cr.requester_id)
        )).scalar_one_or_none()
        if requester and requester.telegram_id:
            field_label = FIELD_LABELS.get(cr.field, cr.field)
            try:
                await callback.bot.send_message(
                    chat_id=requester.telegram_id,
                    text=f"❌ <b>Запрос отклонён</b>\n\n"
                         f"Задача: <b>{task.title if task else '?'}</b>\n"
                         f"Поле «{field_label}» не изменено\n"
                         f"Отклонил: {reviewer.full_name}",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    await callback.message.edit_text(
        callback.message.text + f"\n\n❌ <b>Отклонено</b> ({reviewer.full_name})",
        parse_mode="HTML",
        reply_markup=None,
    )
    await callback.answer("❌ Отклонено")
