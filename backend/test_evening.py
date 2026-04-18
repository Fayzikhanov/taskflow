"""Test evening notifications to Murad."""
import asyncio, sys, random
sys.path.insert(0, "/opt/taskflow/backend")
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict

TZ = ZoneInfo("Asia/Tashkent")
TARGET = 829988791

EVENING_QUOTES = ["Всем хорошо отдохнуть, завтра продолжим! \U0001f31b"]

async def main():
    from app.bot.bot import bot
    from app.utils.db import async_session
    from app.models.task import Task
    from app.models.event import Event
    from app.models.user import User
    from app.models.project import Project
    from app.models.team import TeamMember
    from app.models.calendar_project import CalendarProject, CalendarProjectSubtask
    from sqlalchemy import select
    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

    async with async_session() as session:
        now = datetime.now(TZ).replace(tzinfo=None)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        tomorrow_start = today_end
        tomorrow_end = tomorrow_start + timedelta(days=1)

        proj = (await session.execute(select(Project).where(Project.id == 1))).scalar_one()

        completed = (await session.execute(
            select(Task, User).outerjoin(User, Task.assignee_id == User.id)
            .where(Task.project_id == 1, Task.status == "done", Task.deleted_at.is_(None))
            .limit(5)
        )).all()

        in_progress = (await session.execute(
            select(Task, User).outerjoin(User, Task.assignee_id == User.id)
            .where(Task.project_id == 1, Task.status.in_(["in_progress", "review"]), Task.deleted_at.is_(None))
        )).all()

        overdue = (await session.execute(
            select(Task, User).outerjoin(User, Task.assignee_id == User.id)
            .where(Task.project_id == 1, Task.status.in_(["todo", "in_progress", "review"]),
                   Task.deadline.isnot(None), Task.deadline < now, Task.deleted_at.is_(None))
        )).all()

        tomorrow_tasks = (await session.execute(
            select(Task, User).outerjoin(User, Task.assignee_id == User.id)
            .where(Task.project_id == 1, Task.status.in_(["todo", "in_progress", "review"]),
                   Task.deadline >= tomorrow_start, Task.deadline < tomorrow_end, Task.deleted_at.is_(None))
            .order_by(Task.deadline)
        )).all()

        tomorrow_events = (await session.execute(
            select(Event).where(Event.project_id == 1, Event.start_at >= tomorrow_start, Event.start_at < tomorrow_end)
            .order_by(Event.start_at)
        )).scalars().all()

        members = (await session.execute(
            select(User).join(TeamMember, TeamMember.user_id == User.id).where(TeamMember.project_id == 1)
        )).scalars().all()

        active_cps = (await session.execute(
            select(CalendarProject).where(
                CalendarProject.project_id == 1,
                CalendarProject.start_date <= now.date(),
                CalendarProject.end_date >= now.date(),
                CalendarProject.status != "done",
            ).order_by(CalendarProject.end_date)
        )).scalars().all()

        kb = InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text="\U0001f4cb Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
        ])

        # ── GROUP MESSAGE ──
        lines = [f"\U0001f4ca <b>Итоги дня \u2014 {proj.name}</b>\n"]
        lines.append(f"\u2705 Выполнено: {len(completed)}")
        lines.append(f"\u23f3 В работе: {len(in_progress)}")
        if overdue:
            lines.append(f"\u26a0\ufe0f Просрочено: {len(overdue)}")
        lines.append("")

        if members:
            lines.append("<b>По участникам:</b>")
            for m in members:
                m_done = sum(1 for t, u in completed if t.assignee_id == m.id)
                m_active = sum(1 for t, u in in_progress if t.assignee_id == m.id)
                m_overdue = sum(1 for t, u in overdue if t.assignee_id == m.id)
                parts = []
                if m_done: parts.append(f"\u2705 {m_done} выполнил")
                if m_active: parts.append(f"\u23f3 {m_active} в работе")
                if m_overdue: parts.append(f"\u26a0\ufe0f {m_overdue} просрочено")
                if parts:
                    lines.append(f"\U0001f464 {m.full_name.split()[0]} \u2014 {' | '.join(parts)}")
            lines.append("")

        if tomorrow_tasks or tomorrow_events:
            lines.append("\U0001f4c5 <b>Завтра:</b>")
            for t, u in tomorrow_tasks:
                name = u.full_name.split()[0] if u else ""
                dl = t.deadline.strftime("%H:%M") if t.deadline else ""
                lines.append(f"\u2022 {t.title} ({name}) \u2014 до {dl}")
            for ev in tomorrow_events:
                lines.append(f"\u2022 {ev.start_at.strftime('%H:%M')} \u2014 {ev.title}")
            lines.append("")

        lines.append(f"<i>{EVENING_QUOTES[0]}</i>")

        await bot.send_message(chat_id=TARGET, text="\n".join(lines), parse_mode="HTML", reply_markup=kb)
        print("✓ Evening summary sent!")

        # ── PROJECTS MESSAGE ──
        if active_cps:
            proj_lines = [f"\U0001f4ca <b>Активные проекты \u2014 {proj.name}</b>\n"]
            for cp in active_cps:
                subtasks = (await session.execute(
                    select(CalendarProjectSubtask)
                    .where(CalendarProjectSubtask.calendar_project_id == cp.id)
                    .order_by(CalendarProjectSubtask.position)
                )).scalars().all()
                total_sub = len(subtasks)
                done_sub = sum(1 for s in subtasks if s.completed)
                pct = round((done_sub / total_sub) * 100) if total_sub > 0 else 0
                filled = round(pct / 10)
                bar = "\u2588" * filled + "\u2591" * (10 - filled)
                days_left = (cp.end_date - now.date()).days
                days_text = f"{days_left}д" if days_left > 0 else "\u26a0\ufe0f просрочен"
                proj_lines.append(f"\U0001f4cc <b>{cp.title}</b>")
                proj_lines.append(f"{bar} {pct}% ({done_sub}/{total_sub})")
                proj_lines.append(f"\U0001f4c5 {cp.start_date.strftime('%d.%m')} \u2014 {cp.end_date.strftime('%d.%m')} ({days_text})")
                if subtasks:
                    proj_lines.append("<blockquote expandable>")
                    for s in subtasks:
                        icon = "\u2705" if s.completed else "\u274c"
                        proj_lines.append(f"{icon} {s.title}")
                    proj_lines.append("</blockquote>")
                proj_lines.append("")
            await bot.send_message(chat_id=TARGET, text="\n".join(proj_lines), parse_mode="HTML", reply_markup=kb)
            print("✓ Evening projects sent!")

        # ── PERSONAL DM ──
        m_done = [(t, u) for t, u in completed if t.assignee_id == 1]
        m_active = [(t, u) for t, u in in_progress if t.assignee_id == 1]
        m_overdue = [(t, u) for t, u in overdue if t.assignee_id == 1]
        m_tomorrow = [(t, u) for t, u in tomorrow_tasks if t.assignee_id == 1]

        dm_lines = [f"\U0001f4ca <b>Ваши итоги дня \u2014 {proj.name}</b>\n"]
        dm_lines.append(f"\u2705 Выполнено: {len(m_done)}")
        dm_lines.append(f"\u23f3 В работе: {len(m_active)}")
        if m_overdue:
            dm_lines.append(f"\u26a0\ufe0f Просрочено: {len(m_overdue)}")
            for t, _ in m_overdue:
                days = (now - t.deadline).days
                dm_lines.append(f"  \u2022 {t.title} (просрочено {days}д)")
        dm_lines.append("")

        if m_tomorrow:
            dm_lines.append("\U0001f4c5 <b>Ваши задачи на завтра:</b>")
            for t, _ in m_tomorrow:
                dl = t.deadline.strftime("%H:%M") if t.deadline else ""
                dm_lines.append(f"\u2022 {t.title} \u2014 до {dl}")
            dm_lines.append("")

        dm_lines.append(f"<i>{EVENING_QUOTES[0]}</i>")

        await bot.send_message(chat_id=TARGET, text="\n".join(dm_lines), parse_mode="HTML", reply_markup=kb)
        print("✓ Evening personal DM sent!")

    await bot.session.close()
    print("\n✅ All evening test notifications sent!")

asyncio.run(main())
