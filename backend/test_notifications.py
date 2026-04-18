"""Test script — send sample morning notifications to Murad (829988791)."""
import asyncio
import sys
sys.path.insert(0, "/opt/taskflow/backend")

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict

TZ = ZoneInfo("Asia/Tashkent")

PRIORITY_EMOJI = {"urgent": "\U0001f534", "high": "\U0001f7e1", "medium": "\U0001f7e2", "low": "\u26aa"}
PRIORITY_LABEL = {"urgent": "Срочные", "high": "Высокие", "medium": "Средние", "low": "Низкие"}

MORNING_QUOTES = [
    "Давайте сделаем этот день лучше вчерашнего! \U0001f31f",
]

TARGET_TG_ID = 829988791  # Murad


async def main():
    from app.bot.bot import bot
    from app.utils.db import async_session
    from app.models.task import Task
    from app.models.event import Event
    from app.models.user import User
    from app.models.project import Project
    from app.models.team import TeamMember
    from app.models.calendar_project import CalendarProject, CalendarProjectSubtask
    from sqlalchemy import select, and_
    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

    async with async_session() as session:
        now = datetime.now(TZ).replace(tzinfo=None)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        week_end = today_start + timedelta(days=7)

        proj = (await session.execute(select(Project).where(Project.id == 1))).scalar_one()

        # ── TASKS ──
        overdue_tasks = (await session.execute(
            select(Task, User)
            .outerjoin(User, Task.assignee_id == User.id)
            .where(
                Task.project_id == proj.id,
                Task.status.in_(["todo", "in_progress", "review"]),
                Task.deadline.isnot(None),
                Task.deadline < now,
                Task.deleted_at.is_(None),
            ).order_by(Task.deadline)
        )).all()

        today_tasks = (await session.execute(
            select(Task, User)
            .outerjoin(User, Task.assignee_id == User.id)
            .where(
                Task.project_id == proj.id,
                Task.status.in_(["todo", "in_progress", "review"]),
                Task.deadline >= today_start,
                Task.deadline < today_end,
                Task.deleted_at.is_(None),
            ).order_by(Task.deadline)
        )).all()

        # Week tasks (excluding today and overdue)
        listed_ids = [t.id for t, _ in overdue_tasks + today_tasks]
        week_tasks = (await session.execute(
            select(Task, User)
            .outerjoin(User, Task.assignee_id == User.id)
            .where(
                Task.project_id == proj.id,
                Task.status.in_(["todo", "in_progress", "review"]),
                Task.deadline >= today_end,
                Task.deadline < week_end,
                Task.deleted_at.is_(None),
                ~Task.id.in_(listed_ids) if listed_ids else True,
            ).order_by(Task.deadline)
        )).all()

        other_ids = listed_ids + [t.id for t, _ in week_tasks]
        other_tasks = (await session.execute(
            select(Task, User)
            .outerjoin(User, Task.assignee_id == User.id)
            .where(
                Task.project_id == proj.id,
                Task.status.in_(["in_progress", "review"]),
                Task.deleted_at.is_(None),
                ~Task.id.in_(other_ids) if other_ids else True,
            ).limit(10)
        )).all()

        # Events today
        today_events = (await session.execute(
            select(Event)
            .where(Event.project_id == proj.id, Event.start_at >= today_start, Event.start_at < today_end)
            .order_by(Event.start_at)
        )).scalars().all()

        # ── Calendar Projects (active) ──
        active_cps = (await session.execute(
            select(CalendarProject)
            .where(
                CalendarProject.project_id == proj.id,
                CalendarProject.start_date <= now.date(),
                CalendarProject.end_date >= now.date(),
                CalendarProject.status != "done",
            ).order_by(CalendarProject.end_date)
        )).scalars().all()

        # ══════════════════════════════════════
        # MESSAGE 1: Morning plan (tasks)
        # ══════════════════════════════════════
        kb = InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text="\U0001f4cb Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
        ])

        lines = [f"\U0001f4cb <b>Доброе утро! План на сегодня — {proj.name}</b>\n"]

        if overdue_tasks:
            lines.append("\U0001f534 <b>Просрочено:</b>")
            for t, u in overdue_tasks:
                name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                days = (now - t.deadline).days
                dl = t.deadline.strftime("%d.%m %H:%M")
                lines.append(f"\u2022 {t.title} — {name} (просрочено {days}д, до {dl})")
            lines.append("")

        if today_tasks:
            by_prio = defaultdict(list)
            for t, u in today_tasks:
                by_prio[t.priority].append((t, u))
            for prio in ["urgent", "high", "medium", "low"]:
                if prio not in by_prio:
                    continue
                emoji = PRIORITY_EMOJI[prio]
                label = PRIORITY_LABEL[prio]
                lines.append(f"{emoji} <b>{label}:</b>")
                for t, u in by_prio[prio]:
                    name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                    dl = t.deadline.strftime("%H:%M") if t.deadline else ""
                    lines.append(f"\u2022 {t.title} — {name} (до {dl})")
                lines.append("")

        if today_events:
            lines.append("\U0001f4c5 <b>События сегодня:</b>")
            for ev in today_events:
                start = ev.start_at.strftime("%H:%M")
                end = ev.end_at.strftime("%H:%M")
                lines.append(f"\u2022 {start}\u2013{end} — {ev.title}")
            lines.append("")

        if other_tasks:
            lines.append("\U0001f528 <b>В работе:</b>")
            for t, u in other_tasks:
                name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                lines.append(f"\u2022 {t.title} — {name}")
            lines.append("")

        # Week tasks as expandable blockquote
        if week_tasks:
            lines.append("<b>\U0001f4c5 Задачи на этой неделе:</b>")
            lines.append("<blockquote expandable>")
            for t, u in week_tasks:
                name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                dl = t.deadline.strftime("%d.%m %H:%M") if t.deadline else ""
                prio_icon = PRIORITY_EMOJI.get(t.priority, "")
                lines.append(f"{prio_icon} {t.title} — {name} (до {dl})")
            lines.append("</blockquote>")
            lines.append("")

        total = len(overdue_tasks) + len(today_tasks) + len(other_tasks)
        lines.append(f"Всего задач: {total} | Срочных: {sum(1 for t, _ in today_tasks if t.priority == 'urgent')} | Просроченных: {len(overdue_tasks)}")
        lines.append("")
        lines.append(f"<i>{MORNING_QUOTES[0]}</i>")

        print("Sending morning tasks message...")
        await bot.send_message(chat_id=TARGET_TG_ID, text="\n".join(lines), parse_mode="HTML", reply_markup=kb)
        print("✓ Morning tasks sent!")

        # ══════════════════════════════════════
        # MESSAGE 2: Active projects (separate)
        # ══════════════════════════════════════
        if active_cps:
            proj_lines = [f"\U0001f4ca <b>Активные проекты — {proj.name}</b>\n"]

            for cp in active_cps:
                # Get subtasks
                subtasks = (await session.execute(
                    select(CalendarProjectSubtask)
                    .where(CalendarProjectSubtask.calendar_project_id == cp.id)
                    .order_by(CalendarProjectSubtask.position)
                )).scalars().all()

                total_sub = len(subtasks)
                done_sub = sum(1 for s in subtasks if s.completed)
                pct = round((done_sub / total_sub) * 100) if total_sub > 0 else 0

                # Progress bar
                filled = round(pct / 10)
                bar = "\u2588" * filled + "\u2591" * (10 - filled)

                days_left = (cp.end_date - now.date()).days
                days_text = f"{days_left}д" if days_left > 0 else "\u26a0\ufe0f просрочен"

                proj_lines.append(f"\U0001f4cc <b>{cp.title}</b>")
                proj_lines.append(f"{bar} {pct}% ({done_sub}/{total_sub})")
                proj_lines.append(f"\U0001f4c5 {cp.start_date.strftime('%d.%m')} — {cp.end_date.strftime('%d.%m')} ({days_text})")

                # Subtasks as expandable blockquote
                if subtasks:
                    proj_lines.append("<blockquote expandable>")
                    for s in subtasks:
                        icon = "\u2705" if s.completed else "\u274c"
                        proj_lines.append(f"{icon} {s.title}")
                    proj_lines.append("</blockquote>")
                proj_lines.append("")

            print("Sending projects message...")
            await bot.send_message(chat_id=TARGET_TG_ID, text="\n".join(proj_lines), parse_mode="HTML", reply_markup=kb)
            print("✓ Projects sent!")
        else:
            print("No active calendar projects")

        # ══════════════════════════════════════
        # MESSAGE 3: Personal DM (your tasks only)
        # ══════════════════════════════════════
        user_overdue = [(t, u) for t, u in overdue_tasks if t.assignee_id == 1]  # Murad id=1
        user_today = [(t, u) for t, u in today_tasks if t.assignee_id == 1]
        user_week = [(t, u) for t, u in week_tasks if t.assignee_id == 1]

        dm_lines = [f"\U0001f4cb <b>Доброе утро! Ваши задачи на сегодня:</b>\n"]

        if user_overdue:
            dm_lines.append("\U0001f534 <b>Просрочено:</b>")
            for t, _ in user_overdue:
                days = (now - t.deadline).days
                dl = t.deadline.strftime("%d.%m %H:%M")
                dm_lines.append(f"\u2022 {t.title} (просрочено {days}д, до {dl})")
            dm_lines.append("")

        if user_today:
            by_prio = defaultdict(list)
            for t, _ in user_today:
                by_prio[t.priority].append(t)
            for prio in ["urgent", "high", "medium", "low"]:
                if prio not in by_prio:
                    continue
                emoji = PRIORITY_EMOJI[prio]
                label = PRIORITY_LABEL[prio]
                dm_lines.append(f"{emoji} <b>{label}:</b>")
                for t in by_prio[prio]:
                    dl = t.deadline.strftime("%H:%M") if t.deadline else ""
                    dm_lines.append(f"\u2022 {t.title} — до {dl}")
                dm_lines.append("")

        if user_week:
            dm_lines.append("<b>\U0001f4c5 Ваши задачи на этой неделе:</b>")
            dm_lines.append("<blockquote expandable>")
            for t, _ in user_week:
                dl = t.deadline.strftime("%d.%m %H:%M") if t.deadline else ""
                prio_icon = PRIORITY_EMOJI.get(t.priority, "")
                dm_lines.append(f"{prio_icon} {t.title} — до {dl}")
            dm_lines.append("</blockquote>")
            dm_lines.append("")

        total_user = len(user_overdue) + len(user_today)
        urgent_user = sum(1 for t, _ in user_today if t.priority == "urgent")
        dm_lines.append(f"Всего задач: {total_user} | Срочных: {urgent_user} | Просроченных: {len(user_overdue)}")
        dm_lines.append("")
        dm_lines.append(f"<i>{MORNING_QUOTES[0]}</i>")

        print("Sending personal DM...")
        await bot.send_message(chat_id=TARGET_TG_ID, text="\n".join(dm_lines), parse_mode="HTML", reply_markup=kb)
        print("✓ Personal DM sent!")

    await bot.session.close()
    print("\n✅ All test notifications sent!")


asyncio.run(main())
