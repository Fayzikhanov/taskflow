import logging
from aiogram import Bot
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.user import User
from app.models.task import Task
from app.i18n import t

log = logging.getLogger("taskflow.notifications")

PRIORITY_EMOJI = {
    "low": "\U0001f7e2",
    "medium": "\U0001f7e1",
    "high": "\U0001f7e0",
    "urgent": "\U0001f534",
}

PRIORITY_NAMES = {
    "low": "Низкий",
    "medium": "Средний",
    "high": "Высокий",
    "urgent": "Срочный",
}


async def notify_task_assigned(bot: Bot, session: AsyncSession, task: Task, assignee: User, creator: User):
    """Send notification to assignee when task is assigned to them."""
    if assignee.telegram_id == creator.telegram_id:
        return  # Don't notify yourself

    lang = getattr(assignee, "language", "ru") or "ru"
    prio_icon = PRIORITY_EMOJI.get(task.priority, "")
    prio_label = t(f"priorities.{task.priority}", lang) if task.priority else ""
    lines = [
        f"\U0001f4ec <b>{t('task_assigned.title', lang)}</b>",
        "",
        f"\U0001f4cb {task.title}",
        f"\U0001f464 {t('task_assigned.from_user', lang)}: {creator.full_name}",
        f"{prio_label}",
    ]
    if task.deadline:
        lines.append(f"\U0001f4c5 {t('task_assigned.deadline', lang)}: {task.deadline.strftime('%d.%m.%Y %H:%M')}")

    try:
        from app.bot.keyboards.inline import task_actions_kb
        await bot.send_message(
            chat_id=assignee.telegram_id,
            text="\n".join(lines),
            parse_mode="HTML",
            reply_markup=task_actions_kb(task.id, task.status),
        )
        log.info(f"Notified {assignee.telegram_id} about assignment of task #{task.id}")
    except Exception as e:
        log.error(f"Failed to notify {assignee.telegram_id}: {e}")


async def notify_task_completed(bot: Bot, session: AsyncSession, task: Task, completed_by_telegram_id: int):
    """Send notification to task creator when task is completed."""
    # Get creator
    stmt = select(User).where(User.id == task.creator_id)
    result = await session.execute(stmt)
    creator = result.scalar_one_or_none()
    if not creator:
        return

    # Don't notify if creator completed their own task
    if creator.telegram_id == completed_by_telegram_id:
        return

    # Get who completed it
    stmt2 = select(User).where(User.telegram_id == completed_by_telegram_id)
    result2 = await session.execute(stmt2)
    completer = result2.scalar_one_or_none()
    completer_name = completer.full_name if completer else "?"

    lang = getattr(creator, "language", "ru") or "ru"
    lines = [
        f"\u2705 <b>{t('task_completed.title', lang)}</b>",
        "",
        f"\U0001f4cb {task.title}",
        f"\U0001f464 {t('task_completed.completed_by', lang)}: {completer_name}",
    ]
    if task.completed_at:
        lines.append(f"\u23f0 {task.completed_at.strftime('%d.%m.%Y %H:%M')}")

    try:
        from app.bot.keyboards.inline import task_actions_kb
        await bot.send_message(
            chat_id=creator.telegram_id,
            text="\n".join(lines),
            parse_mode="HTML",
            reply_markup=task_actions_kb(task.id, task.status),
        )
        log.info(f"Notified creator {creator.telegram_id} about completion of task #{task.id}")
    except Exception as e:
        log.error(f"Failed to notify creator {creator.telegram_id}: {e}")
