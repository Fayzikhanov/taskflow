"""Generate recurring task/event instances from templates."""
import json
import logging
from datetime import datetime, date, timedelta, time

from sqlalchemy import select, and_, func, cast, Date
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.task import Task
from app.models.event import Event, EventParticipant

log = logging.getLogger("taskflow.recurrence")

LOOKAHEAD_DAYS = 30


def _parse_rule(rule_str: str | None) -> dict | None:
    if not rule_str:
        return None
    try:
        return json.loads(rule_str)
    except (json.JSONDecodeError, TypeError):
        return None


def _generate_dates(rule: dict, start_date: date, end_date: date) -> list[date]:
    """Generate all dates matching the recurrence rule in [start_date, end_date]."""
    dates = []
    rtype = rule.get("type")
    interval = rule.get("interval", 1)

    if rtype == "daily":
        current = start_date
        while current <= end_date:
            dates.append(current)
            current += timedelta(days=interval)
        return dates

    elif rtype == "weekly":
        days = rule.get("days", [])  # 0=Mon, 6=Sun
        if not days:
            return dates
        current = start_date
        while current <= end_date:
            # weekday(): 0=Mon, 6=Sun — matches our convention
            if current.weekday() in days:
                dates.append(current)
            current += timedelta(days=1)
        # If interval > 1, filter by week number
        if interval > 1 and dates:
            base_week = start_date.isocalendar()[1]
            dates = [d for d in dates if (d.isocalendar()[1] - base_week) % interval == 0]
        return dates

    elif rtype == "monthly":
        day_of_month = rule.get("day", 1)
        current_month_start = start_date.replace(day=1)
        while current_month_start <= end_date:
            try:
                candidate = current_month_start.replace(day=day_of_month)
            except ValueError:
                # Day doesn't exist in this month (e.g. Feb 31) — skip
                current_month_start = (current_month_start + timedelta(days=32)).replace(day=1)
                continue
            if start_date <= candidate <= end_date:
                dates.append(candidate)
            # Move to next month respecting interval
            for _ in range(interval):
                current_month_start = (current_month_start + timedelta(days=32)).replace(day=1)
        return dates

    return dates


async def generate_recurring_instances():
    """Main function: generate recurring event instances from templates."""
    log.info("Generating recurring instances...")
    today = date.today()
    end = today + timedelta(days=LOOKAHEAD_DAYS)

    async with async_session() as session:
        # --- EVENTS ---
        evt_stmt = select(Event).where(
            Event.is_recurrence_template == True,
            Event.recurrence_rule.isnot(None),
        )
        evt_result = await session.execute(evt_stmt)
        event_templates = evt_result.scalars().all()

        for etmpl in event_templates:
            rule = _parse_rule(etmpl.recurrence_rule)
            if not rule:
                continue

            rec_end = etmpl.recurrence_end_date
            if rec_end and rec_end < today:
                continue

            effective_end = min(end, rec_end) if rec_end else end
            target_dates = _generate_dates(rule, today, effective_end)

            # Calculate event duration
            duration = etmpl.end_at - etmpl.start_at
            event_time = etmpl.start_at.time()

            for d in target_dates:
                new_start = datetime.combine(d, event_time)
                new_end = new_start + duration

                # Check if instance exists for this date
                day_start = datetime.combine(d, datetime.min.time())
                day_end = datetime.combine(d + timedelta(days=1), datetime.min.time())

                exists_stmt = select(func.count()).where(
                    Event.recurrence_parent_id == etmpl.id,
                    Event.start_at >= day_start,
                    Event.start_at < day_end,
                )
                count = (await session.execute(exists_stmt)).scalar()
                if count and count > 0:
                    continue

                # Create event instance
                new_event = Event(
                    project_id=etmpl.project_id,
                    title=etmpl.title,
                    description=etmpl.description,
                    start_at=new_start,
                    end_at=new_end,
                    creator_id=etmpl.creator_id,
                    color=etmpl.color,
                    remind_before=etmpl.remind_before,
                    notify_at_start=etmpl.notify_at_start,
                    recurrence_parent_id=etmpl.id,
                    is_recurrence_template=False,
                )
                session.add(new_event)
                await session.flush()

                # Copy participants from template
                p_stmt = select(EventParticipant).where(EventParticipant.event_id == etmpl.id)
                p_result = await session.execute(p_stmt)
                for ep in p_result.scalars().all():
                    session.add(EventParticipant(event_id=new_event.id, user_id=ep.user_id))

                log.info(f"Created recurring event instance: '{etmpl.title}' for {d}")

        await session.commit()
        log.info("Recurring instances generation complete.")



async def generate_for_template_event(session: AsyncSession, template_id: int):
    """Generate instances for a specific event template (called after creation)."""
    today = date.today()
    end = today + timedelta(days=LOOKAHEAD_DAYS)

    etmpl = (await session.execute(select(Event).where(Event.id == template_id))).scalar_one_or_none()
    if not etmpl or not etmpl.is_recurrence_template:
        return

    rule = _parse_rule(etmpl.recurrence_rule)
    if not rule:
        return

    rec_end = etmpl.recurrence_end_date
    effective_end = min(end, rec_end) if rec_end else end
    target_dates = _generate_dates(rule, today, effective_end)

    duration = etmpl.end_at - etmpl.start_at
    event_time = etmpl.start_at.time()

    for d in target_dates:
        new_start = datetime.combine(d, event_time)
        new_end = new_start + duration

        day_start = datetime.combine(d, datetime.min.time())
        day_end = datetime.combine(d + timedelta(days=1), datetime.min.time())

        exists_stmt = select(func.count()).where(
            Event.recurrence_parent_id == etmpl.id,
            Event.start_at >= day_start,
            Event.start_at < day_end,
        )
        count = (await session.execute(exists_stmt)).scalar()
        if count and count > 0:
            continue

        new_event = Event(
            project_id=etmpl.project_id,
            title=etmpl.title,
            description=etmpl.description,
            start_at=new_start,
            end_at=new_end,
            creator_id=etmpl.creator_id,
            color=etmpl.color,
            remind_before=etmpl.remind_before,
            notify_at_start=etmpl.notify_at_start,
            recurrence_parent_id=etmpl.id,
            is_recurrence_template=False,
        )
        session.add(new_event)
        await session.flush()

        # Copy participants
        p_stmt = select(EventParticipant).where(EventParticipant.event_id == etmpl.id)
        p_result = await session.execute(p_stmt)
        for ep in p_result.scalars().all():
            session.add(EventParticipant(event_id=new_event.id, user_id=ep.user_id))
