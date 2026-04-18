import re
from datetime import datetime, timedelta, date

from aiogram import Router, F
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message, CallbackQuery

from app.utils.db import async_session
from app.services.user_service import get_or_create_user, get_user_by_username
from app.services.project_service import get_or_create_default_project
from app.services.task_service import (
    create_task, get_task, update_task_status, get_active_tasks,
)
from app.services.notification_service import notify_task_assigned, notify_task_completed
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
from app.bot.keyboards.inline import (
    task_actions_kb, priority_kb,
    PRIORITY_EMOJI, STATUS_EMOJI,
)
from app.bot.keyboards.calendar import calendar_kb, MONTHS_RU

router = Router()

PRIORITY_NAMES = {
    "low": "Низкий",
    "medium": "Средний",
    "high": "Высокий",
    "urgent": "Срочный",
}


def format_task(task, show_project=False) -> str:
    status_icon = STATUS_EMOJI.get(task.status, "")
    prio_icon = PRIORITY_EMOJI.get(task.priority, "")
    lines = [f"{status_icon} <b>{task.title}</b>"]
    lines.append(f"{prio_icon} {PRIORITY_NAMES.get(task.priority, task.priority)}")
    if task.deadline:
        dl = task.deadline.strftime("%d.%m.%Y")
        lines.append(f"\U0001f4c5 До: {dl}")
    return "\n".join(lines)


# ========================
# Quick create helpers
# ========================

PRIORITY_WORDS = {
    "urgent": ["срочно", "urgent", "asap", "горит"],
    "high": ["важно", "high"],
    "low": ["неважно", "low", "потом"],
}


def detect_priority(text: str) -> tuple[str, str]:
    lower = text.lower()
    for prio, words in PRIORITY_WORDS.items():
        for w in words:
            if w in lower:
                text = re.sub(re.escape(w), "", text, flags=re.IGNORECASE).strip()
                return prio, text
    return "medium", text


def parse_deadline(text: str) -> datetime | None:
    text = text.strip().lower()
    now = datetime.utcnow()
    mapping = {
        "сегодня": now.replace(hour=23, minute=59),
        "завтра": (now + timedelta(days=1)).replace(hour=23, minute=59),
        "послезавтра": (now + timedelta(days=2)).replace(hour=23, minute=59),
    }
    if text in mapping:
        return mapping[text]
    m = re.match(r"через\s+(\d+)\s+дн", text)
    if m:
        return (now + timedelta(days=int(m.group(1)))).replace(hour=23, minute=59)
    for fmt in ("%d.%m.%Y", "%d.%m", "%d/%m/%Y"):
        try:
            d = datetime.strptime(text, fmt)
            if d.year == 1900:
                d = d.replace(year=now.year)
            return d.replace(hour=23, minute=59)
        except ValueError:
            continue
    days_ru = {
        "понедельник": 0, "понедельника": 0,
        "вторник": 1, "вторника": 1,
        "среда": 2, "среду": 2, "среды": 2,
        "четверг": 3, "четверга": 3,
        "пятница": 4, "пятницу": 4, "пятницы": 4,
        "суббота": 5, "субботу": 5, "субботы": 5,
        "воскресенье": 6, "воскресенья": 6,
    }
    if text in days_ru:
        target = days_ru[text]
        current = now.weekday()
        diff = (target - current) % 7
        if diff == 0:
            diff = 7
        return (now + timedelta(days=diff)).replace(hour=23, minute=59)
    return None


# ========================
# /task with args (quick)
# ========================

@router.message(Command("task"))
async def cmd_task(message: Message, state: FSMContext):
    args = message.text.split(maxsplit=1)

    if len(args) < 2:
        await state.set_state(TaskCreate.title)
        await message.answer(
            "\U0001f4cb <b>Новая задача</b>\n\nВведи название задачи:",
            parse_mode="HTML",
        )
        return

    # Quick create
    raw = args[1]
    priority, raw = detect_priority(raw)

    assignee_match = re.search(r"@(\w+)", raw)
    assignee_username = assignee_match.group(1) if assignee_match else None
    if assignee_username:
        raw = raw.replace(f"@{assignee_username}", "").strip()

    deadline = None
    dl_match = re.search(r"(?:до|until)\s+(.+?)$", raw, re.IGNORECASE)
    if dl_match:
        deadline = parse_deadline(dl_match.group(1))
        raw = raw[:dl_match.start()].strip()

    title = raw.strip()
    if not title:
        await message.answer("\u274c Укажи название задачи")
        return

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        project = await get_or_create_default_project(session, user.id)

        assignee_id = None
        assignee_name = None
        if assignee_username:
            assignee_user = await get_user_by_username(session, assignee_username)
            if assignee_user:
                assignee_id = assignee_user.id
                assignee_name = assignee_user.full_name

        task = await create_task(
            session,
            project_id=project.id,
            title=title,
            creator_id=user.id,
            assignee_id=assignee_id,
            priority=priority,
            deadline=deadline,
        )

        # Notify assignee
        if assignee_id and assignee_user:
            from app.bot.bot import bot as tg_bot
            await notify_task_assigned(tg_bot, session, task, assignee_user, user)

    prio_icon = PRIORITY_EMOJI.get(priority, "")
    lines = [
        f"\u2705 <b>Задача #{task.id} создана</b>",
        "",
        f"\U0001f4cb {title}",
    ]
    if assignee_name:
        lines.append(f"\U0001f464 Исполнитель: {assignee_name}")
    elif assignee_username:
        lines.append(f"\U0001f464 @{assignee_username} (не найден в системе)")
    lines.append(f"{prio_icon} Приоритет: {PRIORITY_NAMES.get(priority, priority)}")
    if deadline:
        lines.append(f"\U0001f4c5 Дедлайн: {deadline.strftime('%d.%m.%Y %H:%M')}")
    lines.append(f"\U0001f4c1 Проект: {project.name}")

    await message.answer(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, "todo"),
    )


# ========================
# FSM wizard
# ========================

class TaskCreate(StatesGroup):
    title = State()
    priority = State()
    deadline = State()
    time = State()


@router.message(TaskCreate.title)
async def fsm_title(message: Message, state: FSMContext):
    await state.update_data(title=message.text.strip())
    await state.set_state(TaskCreate.priority)
    await message.answer(
        "\u2705 Приоритет:",
        reply_markup=priority_kb(),
    )


@router.callback_query(F.data.startswith("priority:"), TaskCreate.priority)
async def fsm_priority(callback: CallbackQuery, state: FSMContext):
    priority = callback.data.split(":")[1]
    await state.update_data(priority=priority)
    await state.set_state(TaskCreate.deadline)
    await callback.message.edit_text(
        f"{PRIORITY_EMOJI[priority]} Приоритет: {PRIORITY_NAMES[priority]}\n\n"
        f"\U0001f4c5 Выбери дедлайн:",
        reply_markup=calendar_kb(),
    )
    await callback.answer()


# Calendar navigation (prev/next month)
@router.callback_query(F.data.startswith("cal_nav:"), TaskCreate.deadline)
async def fsm_cal_nav(callback: CallbackQuery, state: FSMContext):
    _, year, month, direction = callback.data.split(":")
    year, month, direction = int(year), int(month), int(direction)
    month += direction
    if month > 12:
        month = 1
        year += 1
    elif month < 1:
        month = 12
        year -= 1

    data = await state.get_data()
    prio = data.get("priority", "medium")

    await callback.message.edit_text(
        f"{PRIORITY_EMOJI[prio]} Приоритет: {PRIORITY_NAMES[prio]}\n\n"
        f"\U0001f4c5 Выбери дедлайн:",
        reply_markup=calendar_kb(year, month),
    )
    await callback.answer()


# Ignore clicks on day names / empty cells
@router.callback_query(F.data == "cal_ignore", TaskCreate.deadline)
async def fsm_cal_ignore(callback: CallbackQuery):
    await callback.answer()


# Day selected -> go to time picker
@router.callback_query(F.data.startswith("cal_day:"), TaskCreate.deadline)
async def fsm_cal_day(callback: CallbackQuery, state: FSMContext):
    raw = callback.data.replace("cal_day:", "")

    if raw == "none":
        # No deadline — skip time, create task immediately
        await state.update_data(deadline_date=None)
        await _create_task_from_fsm(callback, state)
        return

    parts = raw.split(":")
    year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
    await state.update_data(deadline_date=f"{year}-{month:02d}-{day:02d}")
    await state.set_state(TaskCreate.time)

    data = await state.get_data()
    prio = data.get("priority", "medium")
    selected_date = f"{day:02d}.{month:02d}.{year}"

    await callback.message.edit_text(
        f"{PRIORITY_EMOJI[prio]} Приоритет: {PRIORITY_NAMES[prio]}\n"
        f"\U0001f4c5 Дата: {selected_date}\n\n"
        f"\U0001f552 Выбери время:",
        reply_markup=time_picker_kb(),
    )
    await callback.answer()


def time_picker_kb() -> InlineKeyboardMarkup:
    """Grid of common times."""
    rows = [
        [
            InlineKeyboardButton(text="09:00", callback_data="time:09:00"),
            InlineKeyboardButton(text="10:00", callback_data="time:10:00"),
            InlineKeyboardButton(text="11:00", callback_data="time:11:00"),
            InlineKeyboardButton(text="12:00", callback_data="time:12:00"),
        ],
        [
            InlineKeyboardButton(text="13:00", callback_data="time:13:00"),
            InlineKeyboardButton(text="14:00", callback_data="time:14:00"),
            InlineKeyboardButton(text="15:00", callback_data="time:15:00"),
            InlineKeyboardButton(text="16:00", callback_data="time:16:00"),
        ],
        [
            InlineKeyboardButton(text="17:00", callback_data="time:17:00"),
            InlineKeyboardButton(text="18:00", callback_data="time:18:00"),
            InlineKeyboardButton(text="19:00", callback_data="time:19:00"),
            InlineKeyboardButton(text="20:00", callback_data="time:20:00"),
        ],
        [
            InlineKeyboardButton(text="21:00", callback_data="time:21:00"),
            InlineKeyboardButton(text="23:59", callback_data="time:23:59"),
        ],
        [
            InlineKeyboardButton(text="\U0001f4ac Ввести вручную (HH:MM)", callback_data="time:custom"),
        ],
    ]
    return InlineKeyboardMarkup(inline_keyboard=rows)


@router.callback_query(F.data.startswith("time:"), TaskCreate.time)
async def fsm_time_pick(callback: CallbackQuery, state: FSMContext):
    raw = callback.data.replace("time:", "")

    if raw == "custom":
        await callback.message.edit_text(
            "\U0001f552 Введи время в формате <b>HH:MM</b> (например 14:30):",
            parse_mode="HTML",
        )
        await callback.answer()
        return  # Stay in TaskCreate.time, wait for text message

    hour, minute = int(raw.split(":")[0]), int(raw.split(":")[1])
    await state.update_data(deadline_hour=hour, deadline_minute=minute)
    await _create_task_from_fsm(callback, state)


@router.message(TaskCreate.time)
async def fsm_time_manual(message: Message, state: FSMContext):
    """Handle manually typed time like 14:30."""
    import re as _re
    match = _re.match(r"^(\d{1,2}):(\d{2})$", message.text.strip())
    if not match:
        await message.answer("\u274c Неверный формат. Введи время как <b>HH:MM</b> (например 14:30):", parse_mode="HTML")
        return

    hour, minute = int(match.group(1)), int(match.group(2))
    if hour > 23 or minute > 59:
        await message.answer("\u274c Неверное время. Введи от 00:00 до 23:59:")
        return

    await state.update_data(deadline_hour=hour, deadline_minute=minute)

    # Create task (need to fake a callback — send as message instead)
    data = await state.get_data()
    await state.clear()

    deadline = None
    date_str = data.get("deadline_date")
    if date_str:
        y, m, d = map(int, date_str.split("-"))
        deadline = datetime(y, m, d, hour, minute)

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        project = await get_or_create_default_project(session, user.id)
        task = await create_task(
            session,
            project_id=project.id,
            title=data["title"],
            creator_id=user.id,
            priority=data.get("priority", "medium"),
            deadline=deadline,
        )

    prio = data.get("priority", "medium")
    lines = [
        f"\u2705 <b>Задача #{task.id} создана</b>",
        "",
        f"\U0001f4cb {data['title']}",
        f"{PRIORITY_EMOJI[prio]} Приоритет: {PRIORITY_NAMES[prio]}",
    ]
    if deadline:
        lines.append(f"\U0001f4c5 Дедлайн: {deadline.strftime('%d.%m.%Y %H:%M')}")
    lines.append(f"\U0001f4c1 Проект: {project.name}")

    await message.answer(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, "todo"),
    )


async def _create_task_from_fsm(callback: CallbackQuery, state: FSMContext):
    """Shared logic to create task at end of FSM (from time pick or no deadline)."""
    data = await state.get_data()
    await state.clear()

    deadline = None
    date_str = data.get("deadline_date")
    if date_str:
        y, m, d = map(int, date_str.split("-"))
        hour = data.get("deadline_hour", 23)
        minute = data.get("deadline_minute", 59)
        deadline = datetime(y, m, d, hour, minute)

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, callback.from_user.id, callback.from_user.full_name, callback.from_user.username,
        )
        project = await get_or_create_default_project(session, user.id)
        task = await create_task(
            session,
            project_id=project.id,
            title=data["title"],
            creator_id=user.id,
            priority=data.get("priority", "medium"),
            deadline=deadline,
        )

    prio = data.get("priority", "medium")
    lines = [
        f"\u2705 <b>Задача #{task.id} создана</b>",
        "",
        f"\U0001f4cb {data['title']}",
        f"{PRIORITY_EMOJI[prio]} Приоритет: {PRIORITY_NAMES[prio]}",
    ]
    if deadline:
        lines.append(f"\U0001f4c5 Дедлайн: {deadline.strftime('%d.%m.%Y %H:%M')}")
    lines.append(f"\U0001f4c1 Проект: {project.name}")

    await callback.message.edit_text(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, "todo"),
    )
    await callback.answer()


# ========================
# /tasks
# ========================

@router.message(Command("tasks"))
async def cmd_tasks(message: Message):
    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        tasks = await get_active_tasks(session, user.id)

    if not tasks:
        await message.answer(
            "\U0001f389 У тебя нет активных задач!\nСоздай первую: /task"
        )
        return

    lines = [f"\U0001f4cb <b>Активные задачи ({len(tasks)}):</b>\n"]
    for t in tasks:
        lines.append(format_task(t))
        lines.append("")

    await message.answer("\n".join(lines), parse_mode="HTML")

    for t in tasks[:5]:
        await message.answer(
            f"<b>#{t.id}</b> {t.title}",
            parse_mode="HTML",
            reply_markup=task_actions_kb(t.id, t.status),
        )


# ========================
# Status change callbacks
# ========================

@router.callback_query(F.data.startswith("status:"))
async def cb_status_change(callback: CallbackQuery):
    parts = callback.data.split(":")
    task_id = int(parts[1])
    new_status = parts[2]

    async with async_session() as session:
        task = await update_task_status(session, task_id, new_status)

        if not task:
            await callback.answer("\u274c Задача не найдена")
            return

        # Notify creator when task is completed
        if new_status == "done":
            from app.bot.bot import bot as tg_bot
            await notify_task_completed(tg_bot, session, task, callback.from_user.id)

    status_label = {
        "todo": "\U0001f4ec To Do",
        "in_progress": "\U0001f528 В работе",
        "review": "\U0001f440 На проверке",
        "done": "\u2705 Готово",
    }

    prio_icon = PRIORITY_EMOJI.get(task.priority, "")
    lines = [
        f"<b>#{task.id} {task.title}</b>",
        "",
        f"Статус: {status_label.get(new_status, new_status)}",
        f"Приоритет: {prio_icon} {PRIORITY_NAMES.get(task.priority, task.priority)}",
    ]
    if task.deadline:
        lines.append(f"\U0001f4c5 Дедлайн: {task.deadline.strftime('%d.%m.%Y %H:%M')}")
    if task.completed_at:
        lines.append(f"\u2705 Завершено: {task.completed_at.strftime('%d.%m.%Y %H:%M')}")

    await callback.message.edit_text(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, new_status),
    )
    await callback.answer(f"\u2705 {status_label.get(new_status, new_status)}")


# ========================
# Task detail
# ========================

@router.callback_query(F.data.startswith("detail:"))
async def cb_detail(callback: CallbackQuery):
    task_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        task = await get_task(session, task_id)

    if not task:
        await callback.answer("\u274c Задача не найдена")
        return

    status_label = {
        "todo": "\U0001f4ec To Do",
        "in_progress": "\U0001f528 В работе",
        "review": "\U0001f440 На проверке",
        "done": "\u2705 Готово",
    }
    prio_icon = PRIORITY_EMOJI.get(task.priority, "")

    lines = [
        f"\U0001f4cb <b>Задача #{task.id}</b>",
        "",
        f"<b>{task.title}</b>",
    ]
    if task.description:
        lines.append(f"\n{task.description}")
    lines.append("")
    lines.append(f"Статус: {status_label.get(task.status, task.status)}")
    lines.append(f"Приоритет: {prio_icon} {PRIORITY_NAMES.get(task.priority, task.priority)}")
    if task.deadline:
        lines.append(f"\U0001f4c5 Дедлайн: {task.deadline.strftime('%d.%m.%Y %H:%M')}")
    lines.append(f"\U0001f4c6 Создано: {task.created_at.strftime('%d.%m.%Y %H:%M')}")
    if task.completed_at:
        lines.append(f"\u2705 Завершено: {task.completed_at.strftime('%d.%m.%Y %H:%M')}")

    await callback.message.edit_text(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, task.status),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("meeting:"))
async def cb_meeting_status(callback: CallbackQuery):
    """Handle meeting status buttons: meeting:event_id:held or meeting:event_id:not_held"""
    parts = callback.data.split(":")
    event_id = int(parts[1])
    status = parts[2]  # "held" or "not_held"

    async with async_session() as session:
        from app.models.event import Event
        from sqlalchemy import select
        event = (await session.execute(select(Event).where(Event.id == event_id))).scalar_one_or_none()
        if not event:
            await callback.answer("\u274c Событие не найдено")
            return

        event.meeting_status = status
        await session.commit()

    if status == "held":
        text = f"\u2705 <b>Встреча проведена</b>\n\n\U0001f4cb {event.title}\n\U0001f552 {event.start_at.strftime('%H:%M')}\u2013{event.end_at.strftime('%H:%M')}"
        await callback.answer("\u2705 Отмечено: проведена")
    else:
        text = f"\u274c <b>Встреча не проведена</b>\n\n\U0001f4cb {event.title}\n\U0001f552 {event.start_at.strftime('%H:%M')}\u2013{event.end_at.strftime('%H:%M')}"
        await callback.answer("\u274c Отмечено: не проведена")

    await callback.message.edit_text(text, parse_mode="HTML")

