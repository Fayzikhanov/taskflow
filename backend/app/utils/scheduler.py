"""APScheduler — smart notifications based on project schedule."""
import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from collections import defaultdict

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import select, and_, func

import random

from app.i18n import t

TZ = ZoneInfo("Asia/Tashkent")

MORNING_QUOTES = [
    "Удачного рабочего дня! \U0001f4aa",
    "Продуктивного дня команде! \U0001f680",
    "Сегодня отличный день чтобы закрыть задачи! \u2728",
    "Давайте сделаем этот день лучше вчерашнего! \U0001f31f",
    "Маленькие шаги \u2014 большие результаты! \U0001f3af",
    "Вместе мы сильнее! \U0001f91d",
    "Каждая завершённая задача \u2014 шаг к успеху! \U0001f3c6",
    "Фокус на приоритетах \u2014 ключ к продуктивности! \U0001f511",
    "Отличная команда \u2014 отличные результаты! \U0001f4af",
    "Сегодня \u2014 день возможностей! \U0001f308",
    "Работаем с удовольствием! \U0001f60a",
    "Верим в команду! \U0001f4aa\U0001f525",
    "Каждый день \u2014 новый шанс стать лучше! \U0001f331",
    "Цели ясны \u2014 вперёд! \U0001f3af",
    "Давайте зададим темп! \u26a1",
]

EVENING_QUOTES = [
    "Всем хорошо отдохнуть, завтра продолжим! \U0001f31b",
    "Отличная работа сегодня! \U0001f44f",
    "Заслуженный отдых после продуктивного дня! \U0001f6cb\ufe0f",
    "Спасибо за работу, команда! \U0001f64f",
    "Восстанавливаем силы \u2014 завтра новые победы! \U0001f4aa",
    "Хороший день позади, впереди \u2014 ещё лучше! \U0001f320",
    "Каждый день мы становимся сильнее! \U0001f4aa",
    "Отдыхайте \u2014 вы это заслужили! \u2615",
    "Завтра снова в бой! \U0001f525",
    "Прогресс есть \u2014 это главное! \U0001f4c8",
    "Командная работа \u2014 наша суперсила! \U0001f9b8",
    "До завтра, команда! \U0001f44b",
    "Закрываем ноутбуки \u2014 открываем отдых! \U0001f3d6\ufe0f",
    "Баланс работы и отдыха \u2014 путь к успеху! \u2696\ufe0f",
    "Спокойного вечера всем! \U0001f303",
]

PRIORITY_ORDER = {"urgent": 0, "high": 1, "medium": 2, "low": 3}
PRIORITY_EMOJI = {"urgent": "\U0001f534", "high": "\U0001f7e1", "medium": "\U0001f7e2", "low": "\u26aa"}
PRIORITY_LABEL = {"urgent": "Срочные", "high": "Высокие", "medium": "Средние", "low": "Низкие"}


def now_tz():
    """Get current time in Tashkent timezone."""
    return datetime.now(TZ).replace(tzinfo=None)  # naive but in correct tz


from app.utils.db import async_session
from app.models.task import Task
from app.models.event import Event, EventParticipant
from app.models.user import User
from app.models.project import Project
from app.models.team import TeamMember
from app.models.schedule import ProjectSchedule

log = logging.getLogger("taskflow.scheduler")

scheduler = AsyncIOScheduler(timezone="Asia/Tashkent")


async def get_schedules_for_now():
    """Get all project schedules where current time matches work start/end."""
    async with async_session() as session:
        now = now_tz()
        current_day = now.isoweekday()  # 1=Mon ... 7=Sun
        current_time = now.strftime("%H:%M")

        stmt = select(ProjectSchedule, Project).join(Project, ProjectSchedule.project_id == Project.id).where(Project.is_archived == False)
        result = await session.execute(stmt)
        return [(sched, proj) for sched, proj in result.all()]


# ---------------------------------------------------------------------------
# Morning notification — group chat + personal DM per user
# ---------------------------------------------------------------------------

# Track sent notifications to avoid duplicates
_morning_sent: set[str] = set()
_evening_sent: set[str] = set()

async def send_morning_notification():
    """Send morning plan to each project's group chat AND personal DM to each member."""
    from app.bot.bot import bot
    from app.models.calendar_project import CalendarProject, CalendarProjectSubtask

    async with async_session() as session:
        now = now_tz()
        current_day = now.isoweekday()
        current_time = now.strftime("%H:%M")
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        week_end = today_start + timedelta(days=7)

        stmt = (
            select(ProjectSchedule, Project)
            .join(Project, ProjectSchedule.project_id == Project.id)
            .where(Project.is_archived == False)
        )
        result = await session.execute(stmt)

        all_schedules = result.all()
        log.info(f"Morning check: time={current_time}, day={current_day}, schedules={len(all_schedules)}")
        for sched, proj in all_schedules:
            if not sched.morning_notify:
                log.info(f"  {proj.name}: morning_notify=False, skip")
                continue
            if current_day not in (sched.work_days or []):
                log.info(f"  {proj.name}: day {current_day} not in {sched.work_days}, skip")
                continue
            # Match within 1-minute window (scheduler may drift by ±1 min)
            sched_h, sched_m = map(int, sched.work_start.split(":"))
            now_h, now_m = map(int, current_time.split(":"))
            now_total = now_h * 60 + now_m
            sched_total = sched_h * 60 + sched_m
            if abs(now_total - sched_total) > 1:
                continue

            # Dedup: do not send twice on same day
            today_key = f"morning:{proj.id}:{now.strftime('%Y-%m-%d')}"
            if today_key in _morning_sent:
                log.info(f"  {proj.name}: already sent today, skip")
                continue
            _morning_sent.add(today_key)

            log.info(f"  {proj.name}: time match {current_time} ~ {sched.work_start}, sending!")
            log.info(f"  {proj.name}: SENDING morning notification! group={proj.group_chat_id}")

            # ---- Fetch team members ----
            members_stmt = (
                select(User)
                .join(TeamMember, TeamMember.user_id == User.id)
                .where(TeamMember.project_id == proj.id)
            )
            members = (await session.execute(members_stmt)).scalars().all()

            # ---- Overdue tasks ----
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

            # ---- Today tasks ----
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

            # ---- Week tasks (excluding today and overdue) ----
            listed_ids = [tk.id for tk, _ in overdue_tasks + today_tasks]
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

            # ---- Events today ----
            today_events = (await session.execute(
                select(Event)
                .where(Event.project_id == proj.id, Event.start_at >= today_start, Event.start_at < today_end)
                .order_by(Event.start_at)
            )).scalars().all()

            # ---- Other active tasks ----
            all_listed = listed_ids + [tk.id for tk, _ in week_tasks]
            other_tasks = (await session.execute(
                select(Task, User)
                .outerjoin(User, Task.assignee_id == User.id)
                .where(
                    Task.project_id == proj.id,
                    Task.status.in_(["in_progress", "review"]),
                    Task.deleted_at.is_(None),
                    ~Task.id.in_(all_listed) if all_listed else True,
                ).limit(10)
            )).all()

            # ---- Active calendar projects ----
            active_cps = (await session.execute(
                select(CalendarProject)
                .where(
                    CalendarProject.project_id == proj.id,
                    CalendarProject.start_date <= now.date(),
                    CalendarProject.end_date >= now.date(),
                    CalendarProject.status != "done",
                ).order_by(CalendarProject.end_date)
            )).scalars().all()

            from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
            kb = InlineKeyboardMarkup(inline_keyboard=[
                [InlineKeyboardButton(text="\U0001f4cb Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
            ])

            # ========== GROUP CHAT message ==========
            if proj.group_chat_id:
                lines = [f"\U0001f4cb <b>Доброе утро! План на сегодня \u2014 {proj.name}</b>\n"]

                if overdue_tasks:
                    lines.append("\U0001f534 <b>Просрочено:</b>")
                    for tk, u in overdue_tasks:
                        name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                        days = (now - tk.deadline).days
                        dl = tk.deadline.strftime("%d.%m %H:%M")
                        lines.append(f"\u2022 {tk.title} \u2014 {name} (просрочено {days}д, до {dl})")
                    lines.append("")

                if today_tasks:
                    by_prio = defaultdict(list)
                    for tk, u in today_tasks:
                        by_prio[tk.priority].append((tk, u))
                    for prio in ["urgent", "high", "medium", "low"]:
                        if prio not in by_prio:
                            continue
                        emoji = PRIORITY_EMOJI[prio]
                        label = PRIORITY_LABEL[prio]
                        lines.append(f"{emoji} <b>{label}:</b>")
                        for tk, u in by_prio[prio]:
                            name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                            dl = tk.deadline.strftime("%H:%M") if tk.deadline else ""
                            lines.append(f"\u2022 {tk.title} \u2014 {name} (до {dl})")
                        lines.append("")

                if today_events:
                    lines.append("\U0001f4c5 <b>События сегодня:</b>")
                    for ev in today_events:
                        start = ev.start_at.strftime("%H:%M")
                        end = ev.end_at.strftime("%H:%M")
                        lines.append(f"\u2022 {start}\u2013{end} \u2014 {ev.title}")
                    lines.append("")

                if other_tasks:
                    lines.append("\U0001f528 <b>В работе:</b>")
                    for tk, u in other_tasks:
                        name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                        lines.append(f"\u2022 {tk.title} \u2014 {name}")
                    lines.append("")

                if week_tasks:
                    lines.append("<b>\U0001f4c5 Задачи на этой неделе:</b>")
                    lines.append("<blockquote expandable>")
                    for tk, u in week_tasks:
                        name = f"@{u.username}" if u and u.username else (u.full_name.split()[0] if u else "")
                        dl = tk.deadline.strftime("%d.%m %H:%M") if tk.deadline else ""
                        prio_icon = PRIORITY_EMOJI.get(tk.priority, "")
                        lines.append(f"{prio_icon} {tk.title} \u2014 {name} (до {dl})")
                    lines.append("</blockquote>")
                    lines.append("")

                total = len(overdue_tasks) + len(today_tasks) + len(other_tasks)
                lines.append(f"Всего задач: {total} | Срочных: {sum(1 for tk, _ in today_tasks if tk.priority == 'urgent')} | Просроченных: {len(overdue_tasks)}")
                lines.append("")
                lines.append(f"<i>{random.choice(MORNING_QUOTES)}</i>")

                try:
                    await bot.send_message(chat_id=proj.group_chat_id, text="\n".join(lines), parse_mode="HTML", reply_markup=kb)
                    log.info(f"Morning group notification sent to {proj.name}")
                except Exception as e:
                    log.error(f"Morning group notify failed for {proj.name}: {e}")

                # ---- Projects message (separate, to group) ----
                if active_cps:
                    try:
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
                        await bot.send_message(chat_id=proj.group_chat_id, text="\n".join(proj_lines), parse_mode="HTML", reply_markup=kb)
                        log.info(f"Morning projects notification sent to {proj.name}")
                    except Exception as e:
                        log.error(f"Morning projects notify failed for {proj.name}: {e}")

            # ========== PERSONAL DM per member ==========
            for member in members:
                user_overdue = [(tk, u) for tk, u in overdue_tasks if tk.assignee_id == member.id]
                user_today = [(tk, u) for tk, u in today_tasks if tk.assignee_id == member.id]
                user_week = [(tk, u) for tk, u in week_tasks if tk.assignee_id == member.id]

                if today_events:
                    part_stmt = (
                        select(EventParticipant.event_id)
                        .where(
                            EventParticipant.user_id == member.id,
                            EventParticipant.event_id.in_([e.id for e in today_events]),
                        )
                    )
                    user_event_ids = set((await session.execute(part_stmt)).scalars().all())
                    user_events = [e for e in today_events if e.id in user_event_ids]
                else:
                    user_events = []

                if not user_overdue and not user_today and not user_events and not user_week:
                    continue

                lang = getattr(member, "language", "ru") or "ru"
                dm_lines = [f"\U0001f4cb <b>{t('morning.greeting', lang)} {t('morning.plan_today', lang)}:</b>\n"]

                if user_overdue:
                    dm_lines.append(f"\U0001f534 <b>{t('morning.overdue', lang)}:</b>")
                    for tk, _ in user_overdue:
                        days = (now - tk.deadline).days
                        dl = tk.deadline.strftime("%d.%m %H:%M")
                        dm_lines.append(f"\u2022 {tk.title} (просрочено {days}д, до {dl})")
                    dm_lines.append("")

                if user_today:
                    by_prio = defaultdict(list)
                    for tk, _ in user_today:
                        by_prio[tk.priority].append(tk)
                    for prio in ["urgent", "high", "medium", "low"]:
                        if prio not in by_prio:
                            continue
                        emoji = PRIORITY_EMOJI[prio]
                        label = t(f"priorities.{prio}", lang)
                        dm_lines.append(f"{emoji} <b>{label}:</b>")
                        for tk in by_prio[prio]:
                            dl = tk.deadline.strftime("%H:%M") if tk.deadline else ""
                            dm_lines.append(f"\u2022 {tk.title} \u2014 до {dl}")
                        dm_lines.append("")

                if user_events:
                    dm_lines.append(f"\U0001f4c5 <b>{t('morning.events_today', lang)}:</b>")
                    for ev in user_events:
                        start = ev.start_at.strftime("%H:%M")
                        end = ev.end_at.strftime("%H:%M")
                        dm_lines.append(f"\u2022 {start}\u2013{end} \u2014 {ev.title}")
                    dm_lines.append("")

                if user_week:
                    dm_lines.append(f"<b>\U0001f4c5 {t('morning.tasks_this_week', lang)}:</b>")
                    dm_lines.append("<blockquote expandable>")
                    for tk, _ in user_week:
                        dl = tk.deadline.strftime("%d.%m %H:%M") if tk.deadline else ""
                        prio_icon = PRIORITY_EMOJI.get(tk.priority, "")
                        dm_lines.append(f"{prio_icon} {tk.title} \u2014 до {dl}")
                    dm_lines.append("</blockquote>")
                    dm_lines.append("")

                total_user = len(user_overdue) + len(user_today)
                urgent_user = sum(1 for tk, _ in user_today if tk.priority == "urgent")
                dm_lines.append(f"{t('morning.total_tasks', lang)}: {total_user} | {t('morning.urgent', lang)}: {urgent_user} | {t('morning.overdue_count', lang)}: {len(user_overdue)}")
                dm_lines.append("")
                _mq = t("quotes_morning", lang)
                dm_lines.append(f"<i>{random.choice(_mq) if isinstance(_mq, list) else random.choice(MORNING_QUOTES)}</i>")

                try:
                    await bot.send_message(chat_id=member.telegram_id, text="\n".join(dm_lines), parse_mode="HTML", reply_markup=kb)
                    log.info(f"Morning DM sent to {member.full_name} for {proj.name}")
                except Exception as e:
                    log.error(f"Morning DM failed for {member.full_name}: {e}")

# ---------------------------------------------------------------------------
# Evening notification — group chat with per-member breakdown + DM summary
# ---------------------------------------------------------------------------

async def send_evening_notification():
    """Send evening summary to each project's group chat with member breakdown, and personal DM."""
    from app.bot.bot import bot
    from app.models.calendar_project import CalendarProject, CalendarProjectSubtask

    async with async_session() as session:
        now = now_tz()
        current_day = now.isoweekday()
        current_time = now.strftime("%H:%M")
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        tomorrow_start = today_end
        tomorrow_end = tomorrow_start + timedelta(days=1)

        stmt = (
            select(ProjectSchedule, Project)
            .join(Project, ProjectSchedule.project_id == Project.id)
            .where(Project.is_archived == False)
        )
        result = await session.execute(stmt)

        for sched, proj in result.all():
            if not sched.evening_notify:
                continue
            if current_day not in (sched.work_days or []):
                continue
            sched_h, sched_m = map(int, sched.work_end.split(":"))
            now_h, now_m = map(int, current_time.split(":"))
            if abs((now_h * 60 + now_m) - (sched_h * 60 + sched_m)) > 1:
                continue

            # Dedup: don't send twice on same day
            today_key = f"evening:{proj.id}:{now.strftime('%Y-%m-%d')}"
            if today_key in _evening_sent:
                continue
            _evening_sent.add(today_key)

            # ---- Team members ----
            members = (await session.execute(
                select(User)
                .join(TeamMember, TeamMember.user_id == User.id)
                .where(TeamMember.project_id == proj.id)
            )).scalars().all()

            # ---- Completed today ----
            completed = (await session.execute(
                select(Task, User)
                .outerjoin(User, Task.assignee_id == User.id)
                .where(
                    Task.project_id == proj.id,
                    Task.status == "done",
                    Task.completed_at >= today_start,
                    Task.completed_at < today_end,
                    Task.deleted_at.is_(None),
                )
            )).all()

            # ---- In progress ----
            in_progress = (await session.execute(
                select(Task, User)
                .outerjoin(User, Task.assignee_id == User.id)
                .where(
                    Task.project_id == proj.id,
                    Task.status.in_(["in_progress", "review"]),
                    Task.deleted_at.is_(None),
                )
            )).all()

            # ---- Overdue ----
            overdue = (await session.execute(
                select(Task, User)
                .outerjoin(User, Task.assignee_id == User.id)
                .where(
                    Task.project_id == proj.id,
                    Task.status.in_(["todo", "in_progress", "review"]),
                    Task.deadline.isnot(None),
                    Task.deadline < now,
                    Task.deleted_at.is_(None),
                )
            )).all()

            # ---- Tomorrow tasks ----
            tomorrow_tasks = (await session.execute(
                select(Task, User)
                .outerjoin(User, Task.assignee_id == User.id)
                .where(
                    Task.project_id == proj.id,
                    Task.status.in_(["todo", "in_progress", "review"]),
                    Task.deadline >= tomorrow_start,
                    Task.deadline < tomorrow_end,
                    Task.deleted_at.is_(None),
                )
                .order_by(Task.deadline)
            )).all()

            # ---- Tomorrow events ----
            tomorrow_events = (await session.execute(
                select(Event)
                .where(Event.project_id == proj.id, Event.start_at >= tomorrow_start, Event.start_at < tomorrow_end)
                .order_by(Event.start_at)
            )).scalars().all()

            # ---- Active calendar projects ----
            active_cps = (await session.execute(
                select(CalendarProject)
                .where(
                    CalendarProject.project_id == proj.id,
                    CalendarProject.start_date <= now.date(),
                    CalendarProject.end_date >= now.date(),
                    CalendarProject.status != "done",
                ).order_by(CalendarProject.end_date)
            )).scalars().all()

            # ========== GROUP CHAT message ==========
            if proj.group_chat_id:
                lines = [f"\U0001f4ca <b>Итоги дня \u2014 {proj.name}</b>\n"]

                lines.append(f"\u2705 Выполнено: {len(completed)}")
                lines.append(f"\u23f3 В работе: {len(in_progress)}")
                if overdue:
                    lines.append(f"\u26a0\ufe0f Просрочено: {len(overdue)}")
                lines.append("")

                # Per-member breakdown
                if members:
                    lines.append("<b>По участникам:</b>")
                    for m in members:
                        m_done = sum(1 for tk, u in completed if tk.assignee_id == m.id)
                        m_active = sum(1 for tk, u in in_progress if tk.assignee_id == m.id)
                        m_overdue = sum(1 for tk, u in overdue if tk.assignee_id == m.id)

                        parts = []
                        if m_done:
                            parts.append(f"\u2705 {m_done} выполнил")
                        if m_active:
                            parts.append(f"\u23f3 {m_active} в работе")
                        if m_overdue:
                            parts.append(f"\u26a0\ufe0f {m_overdue} просрочено")

                        if parts:
                            lines.append(f"\U0001f464 {m.full_name} \u2014 {' | '.join(parts)}")
                    lines.append("")

                if tomorrow_tasks or tomorrow_events:
                    lines.append("\U0001f4c5 <b>Завтра:</b>")
                    for tk, u in tomorrow_tasks:
                        name = u.full_name if u else ""
                        dl = tk.deadline.strftime("%H:%M") if tk.deadline else ""
                        lines.append(f"\u2022 {tk.title} ({name}) \u2014 до {dl}")
                    for ev in tomorrow_events:
                        lines.append(f"\u2022 {ev.start_at.strftime('%H:%M')} \u2014 {ev.title}")
                    lines.append("")

                # Today's meetings status
                today_events = (await session.execute(
                    select(Event)
                    .where(Event.project_id == proj.id, Event.start_at >= today_start, Event.start_at < today_end)
                    .where(Event.is_recurrence_template != True)
                    .order_by(Event.start_at)
                )).scalars().all()

                if today_events:
                    lines.append("\U0001f4cb <b>Встречи сегодня:</b>")
                    for ev in today_events:
                        time_str = f"{ev.start_at.strftime('%H:%M')}\u2013{ev.end_at.strftime('%H:%M')}"
                        creator = (await session.execute(select(User).where(User.id == ev.creator_id))).scalar_one_or_none()
                        creator_name = f"@{creator.username}" if creator and creator.username else (creator.full_name.split()[0] if creator else "")
                        if ev.meeting_status == "held":
                            lines.append(f"\u2705 {time_str} \u2014 {ev.title}")
                        elif ev.meeting_status == "not_held":
                            lines.append(f"\u274c {time_str} \u2014 {ev.title}")
                        else:
                            lines.append(f"\u2753 {time_str} \u2014 {ev.title} ({creator_name} не указал статус)")
                    lines.append("")

                lines.append(f"<i>{random.choice(EVENING_QUOTES)}</i>")

                try:
                    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
                    kb = InlineKeyboardMarkup(inline_keyboard=[
                        [InlineKeyboardButton(text="\U0001f4cb Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
                    ])
                    await bot.send_message(chat_id=proj.group_chat_id, text="\n".join(lines), parse_mode="HTML", reply_markup=kb)
                    log.info(f"Evening group notification sent to {proj.name}")
                except Exception as e:
                    log.error(f"Evening group notify failed for {proj.name}: {e}")

                # ---- Projects message (separate, to group) ----
                if active_cps:
                    try:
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
                        await bot.send_message(chat_id=proj.group_chat_id, text="\n".join(proj_lines), parse_mode="HTML", reply_markup=kb)
                        log.info(f"Evening projects notification sent to {proj.name}")
                    except Exception as e:
                        log.error(f"Evening projects notify failed for {proj.name}: {e}")

            # ========== PERSONAL DM per member ==========
            for member in members:
                m_done = [(tk, u) for tk, u in completed if tk.assignee_id == member.id]
                m_active = [(tk, u) for tk, u in in_progress if tk.assignee_id == member.id]
                m_overdue = [(tk, u) for tk, u in overdue if tk.assignee_id == member.id]
                m_tomorrow = [(tk, u) for tk, u in tomorrow_tasks if tk.assignee_id == member.id]

                # Skip if nothing relevant
                if not m_done and not m_active and not m_overdue and not m_tomorrow:
                    continue

                lang = getattr(member, "language", "ru") or "ru"
                dm_lines = [f"\U0001f4ca <b>{t('evening.results', lang)} \u2014 {proj.name}</b>\n"]

                dm_lines.append(f"\u2705 {t('evening.completed', lang)}: {len(m_done)}")
                dm_lines.append(f"\u23f3 {t('evening.in_progress', lang)}: {len(m_active)}")
                if m_overdue:
                    dm_lines.append(f"\u26a0\ufe0f {t('evening.overdue', lang)}: {len(m_overdue)}")
                    for tk, _ in m_overdue:
                        days = (now - tk.deadline).days
                        dm_lines.append(f"  \u2022 {tk.title} (просрочено {days}д)")
                dm_lines.append("")

                if m_tomorrow:
                    dm_lines.append(f"\U0001f4c5 <b>{t('evening.tomorrow', lang)}:</b>")
                    for tk, _ in m_tomorrow:
                        dl = tk.deadline.strftime("%H:%M") if tk.deadline else ""
                        dm_lines.append(f"\u2022 {tk.title} \u2014 до {dl}")
                    dm_lines.append("")

                _eq = t("quotes_evening", lang)
                dm_lines.append(f"<i>{random.choice(_eq) if isinstance(_eq, list) else random.choice(EVENING_QUOTES)}</i>")

                try:
                    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
                    kb = InlineKeyboardMarkup(inline_keyboard=[
                        [InlineKeyboardButton(text="\U0001f4cb Открыть TaskFlow", url="https://t.me/taskflow_management_bot/app")],
                    ])
                    await bot.send_message(chat_id=member.telegram_id, text="\n".join(dm_lines), parse_mode="HTML", reply_markup=kb)
                    log.info(f"Evening DM sent to {member.full_name} for {proj.name}")
                except Exception as e:
                    log.error(f"Evening DM failed for {member.full_name}: {e}")


# ---------------------------------------------------------------------------
# Deadline & Event notifications (unchanged logic, kept as-is)
# ---------------------------------------------------------------------------

async def check_deadline_notifications():
    """Send notification when task deadline arrives."""
    from app.bot.bot import bot

    async with async_session() as session:
        now = now_tz()
        window_start = now - timedelta(minutes=1)
        window_end = now + timedelta(minutes=1)

        # Tasks with deadline right now (within 2 min window)
        stmt = (
            select(Task, User, Project)
            .outerjoin(User, Task.assignee_id == User.id)
            .join(Project, Task.project_id == Project.id)
            .where(
                Task.status.in_(["todo", "in_progress", "review"]),
                Task.deadline >= window_start, Task.deadline <= window_end,
            )
        )
        result = await session.execute(stmt)

        for task, assignee, project in result.all():
            # Check if project has deadline_notify enabled
            sched = (await session.execute(
                select(ProjectSchedule).where(ProjectSchedule.project_id == project.id)
            )).scalar_one_or_none()

            if sched and not sched.deadline_notify:
                continue

            if not project.group_chat_id:
                continue

            assignee_name = f"@{assignee.username}" if assignee and assignee.username else (assignee.full_name if assignee else "не назначен")

            from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton
            kb = InlineKeyboardMarkup(inline_keyboard=[
                [
                    InlineKeyboardButton(text="\u2705 Готово", callback_data=f"status:{task.id}:done"),
                    InlineKeyboardButton(text="\u23f3 Нужно время", callback_data=f"status:{task.id}:in_progress"),
                ],
            ])

            try:
                await bot.send_message(
                    chat_id=project.group_chat_id,
                    text=(
                        f"\u23f0 <b>Дедлайн!</b> \u00ab{task.title}\u00bb\n"
                        f"\U0001f464 Исполнитель: {assignee_name}\n\n"
                        f"Задача выполнена?"
                    ),
                    parse_mode="HTML",
                    reply_markup=kb,
                )
                log.info(f"Deadline notification for task #{task.id}")
            except Exception as e:
                log.error(f"Deadline notify failed: {e}")


async def check_event_reminders():
    """Send reminder before events start."""
    from app.bot.bot import bot

    now = now_tz()

    async with async_session() as session:
        from app.models.event import Event, EventParticipant
        from app.models.project import Project
        from app.models.user import User

        # Find events starting within next 35 minutes
        window_end = now + timedelta(minutes=35)
        stmt = select(Event).where(
            Event.start_at >= now - timedelta(minutes=1),
            Event.start_at <= window_end,
        )
        # Skip recurrence templates if the field exists
        try:
            stmt = stmt.where(Event.is_recurrence_template != True)
        except Exception:
            pass

        result = await session.execute(stmt)
        events = result.scalars().all()

        for event in events:
            time_until = (event.start_at - now).total_seconds()

            # Determine which notification to send
            is_30min = 1680 <= time_until <= 1920  # 28-32 min
            is_5min = 270 <= time_until <= 330  # 4.5-5.5 min
            is_start = -30 <= time_until <= 30  # at start +-30s

            if not is_30min and not is_5min and not is_start:
                continue

            # Get participants
            p_stmt = (
                select(EventParticipant, User)
                .join(User, EventParticipant.user_id == User.id)
                .where(EventParticipant.event_id == event.id)
            )
            p_result = await session.execute(p_stmt)
            participants = [(ep, u) for ep, u in p_result.all()]
            if not participants:
                continue

            project = (await session.execute(
                select(Project).where(Project.id == event.project_id)
            )).scalar_one_or_none()

            start_time = event.start_at.strftime("%H:%M")
            participant_names = ", ".join([u.full_name.split()[0] for _, u in participants])

            if is_30min:
                text = (
                    f"\u23f0 <b>Через 30 минут — встреча!</b>\n\n"
                    f"\U0001f4cb {event.title}\n"
                    f"\U0001f552 {start_time}\n\n"
                    f"\U0001f465 Участники: {participant_names}"
                )
            elif is_5min:
                text = (
                    f"\u23f0 <b>Через 5 минут — встреча!</b>\n\n"
                    f"\U0001f4cb {event.title}\n"
                    f"\U0001f552 {start_time}\n\n"
                    f"\U0001f465 Участники: {participant_names}"
                )
                if event.description:
                    text += f"\n\n{event.description}"
            else:  # is_start
                text = (
                    f"\U0001f7e2 <b>Встреча началась!</b>\n\n"
                    f"\U0001f4cb {event.title}\n"
                    f"\U0001f552 {start_time}\n\n"
                    f"\U0001f465 Участники: {participant_names}"
                )

            # Send to group
            if project and project.group_chat_id:
                try:
                    await bot.send_message(
                        chat_id=project.group_chat_id,
                        text=text, parse_mode="HTML",
                    )
                except Exception as e:
                    log.error(f"Event reminder group send failed: {e}")

            # Send to participants in DM (except at start — already sent 5min ago)
            if is_30min or is_5min:
                for _, user in participants:
                    try:
                        await bot.send_message(
                            chat_id=user.telegram_id,
                            text=text, parse_mode="HTML",
                        )
                    except Exception:
                        pass


async def check_meeting_status():
    """After event ends, ask creator if meeting was held."""
    from app.bot.bot import bot
    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

    async with async_session() as session:
        now = now_tz()
        # Events that ended 0-2 minutes ago, no status yet
        window_start = now - timedelta(minutes=2)
        window_end = now

        stmt = select(Event).where(
            Event.end_at >= window_start,
            Event.end_at <= window_end,
            Event.meeting_status.is_(None),
        )
        try:
            stmt = stmt.where(Event.is_recurrence_template != True)
        except Exception:
            pass

        result = await session.execute(stmt)
        events = result.scalars().all()

        for event in events:
            # Get creator
            creator = (await session.execute(
                select(User).where(User.id == event.creator_id)
            )).scalar_one_or_none()
            if not creator or not creator.telegram_id:
                continue

            kb = InlineKeyboardMarkup(inline_keyboard=[
                [
                    InlineKeyboardButton(text="\u2705 Проведена", callback_data=f"meeting:{event.id}:held"),
                    InlineKeyboardButton(text="\u274c Не проведена", callback_data=f"meeting:{event.id}:not_held"),
                ],
            ])

            try:
                await bot.send_message(
                    chat_id=creator.telegram_id,
                    text=(
                        f"\U0001f4cb <b>Встреча завершилась</b>\n\n"
                        f"{event.title}\n"
                        f"\U0001f552 {event.start_at.strftime('%H:%M')}\u2013{event.end_at.strftime('%H:%M')}\n\n"
                        f"Была ли встреча проведена?"
                    ),
                    parse_mode="HTML",
                    reply_markup=kb,
                )
                log.info(f"Meeting status request sent for event #{event.id} to {creator.full_name}")
            except Exception as e:
                log.error(f"Meeting status request failed for event #{event.id}: {e}")


def setup_scheduler():
    """Configure and start the scheduler."""
    # Morning + Evening notifications — check every minute
    scheduler.add_job(send_morning_notification, IntervalTrigger(minutes=1), id="morning_notify")
    scheduler.add_job(send_evening_notification, IntervalTrigger(minutes=1), id="evening_notify")

    # Deadline notifications — check every minute
    scheduler.add_job(check_deadline_notifications, IntervalTrigger(minutes=1), id="deadline_notify")

    # Event reminders with video chat — check every minute
    scheduler.add_job(check_event_reminders, IntervalTrigger(minutes=1), id="event_remind")

    # Recurring tasks/events — generate instances every hour
    from app.utils.recurrence import generate_recurring_instances
    scheduler.add_job(generate_recurring_instances, IntervalTrigger(hours=1), id="recurrence_gen")

    # Meeting status check — every minute
    scheduler.add_job(check_meeting_status, IntervalTrigger(minutes=1), id="meeting_status")

    # Database backup — twice daily at 00:00 and 12:00 Tashkent time
    from apscheduler.triggers.cron import CronTrigger
    scheduler.add_job(run_backup, CronTrigger(hour=0, minute=0, timezone="Asia/Tashkent"), id="backup_midnight")
    scheduler.add_job(run_backup, CronTrigger(hour=12, minute=0, timezone="Asia/Tashkent"), id="backup_noon")

    scheduler.start()
    log.info("Scheduler started: morning/evening (1m), deadlines (1m), events (1m), recurrence (1h)")


async def run_backup():
    """Run database backup and send to Telegram."""
    try:
        from app.utils.backup import send_backup
        await send_backup()
    except Exception as e:
        log.error(f"Backup job failed: {e}")
