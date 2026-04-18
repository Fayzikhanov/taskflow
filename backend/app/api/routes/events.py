"""REST API for events (meetings, appointments)."""
from datetime import datetime, date, timedelta


def parse_dt(s: str) -> datetime:
    """Parse ISO datetime, handling Z suffix."""
    s = s.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s)
    # Convert to naive UTC for DB comparison
    if dt.tzinfo is not None:
        dt = dt.replace(tzinfo=None)
    return dt

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.event import Event, EventParticipant
from app.models.user import User

router = APIRouter(prefix="/api/events", tags=["events"])


class EventCreate(BaseModel):
    title: str
    description: str | None = None
    start_at: str  # ISO datetime
    end_at: str
    project_id: int
    color: str = "#3B82F6"
    remind_before: int = 30
    participant_ids: list[int] = []
    recurrence_rule: str | None = None
    recurrence_end_date: str | None = None


class EventUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    start_at: str | None = None
    end_at: str | None = None
    color: str | None = None
    remind_before: int | None = None
    participant_ids: list[int] | None = None


def event_to_dict(event: Event, participants: list[dict] | None = None) -> dict:
    return {
        "id": event.id,
        "project_id": event.project_id,
        "title": event.title,
        "description": event.description,
        "start_at": event.start_at.isoformat() if event.start_at else None,
        "end_at": event.end_at.isoformat() if event.end_at else None,
        "creator_id": event.creator_id,
        "color": event.color,
        "remind_before": event.remind_before,
        "notify_at_start": event.notify_at_start,
        "participants": participants or [],
        "created_at": event.created_at.isoformat() if event.created_at else None,
        "recurrence_rule": event.recurrence_rule,
        "recurrence_parent_id": event.recurrence_parent_id,
        "is_recurrence_template": event.is_recurrence_template,
        "recurrence_end_date": event.recurrence_end_date.isoformat() if event.recurrence_end_date else None,
    }


@router.get("")
async def list_events(
    project_id: int | None = None,
    start: str | None = None,
    end: str | None = None,
    telegram_id: int | None = None,
):
    """List events for a project, optionally filtered by date range."""
    async with async_session() as session:
        stmt = select(Event)

        # Exclude recurrence templates
        stmt = stmt.where(or_(Event.is_recurrence_template == False, Event.is_recurrence_template.is_(None)))

        if project_id:
            stmt = stmt.where(Event.project_id == project_id)

        if start:
            try:
                start_dt = parse_dt(start)
                stmt = stmt.where(Event.end_at >= start_dt)
            except ValueError:
                pass

        if end:
            try:
                end_dt = parse_dt(end)
                stmt = stmt.where(Event.start_at <= end_dt)
            except ValueError:
                pass

        stmt = stmt.order_by(Event.start_at)
        result = await session.execute(stmt)
        events = result.scalars().all()

        # Fetch participants for each event
        items = []
        for ev in events:
            p_stmt = (
                select(EventParticipant, User)
                .join(User, EventParticipant.user_id == User.id)
                .where(EventParticipant.event_id == ev.id)
            )
            p_result = await session.execute(p_stmt)
            participants = [
                {"id": u.id, "name": u.full_name, "username": u.username, "avatar_url": u.avatar_url}
                for _, u in p_result.all()
            ]
            items.append(event_to_dict(ev, participants))

        return {"events": items}


@router.post("")
async def create_event(data: EventCreate, telegram_id: int | None = None):
    """Create a new event."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        try:
            start_at = parse_dt(data.start_at)
            end_at = parse_dt(data.end_at)
        except ValueError:
            raise HTTPException(400, "Invalid datetime format")

        if end_at <= start_at:
            raise HTTPException(400, "end_at must be after start_at")

        is_template = bool(data.recurrence_rule)

        rec_end = None
        if data.recurrence_end_date:
            try:
                rec_end = date.fromisoformat(data.recurrence_end_date)
            except ValueError:
                pass

        event = Event(
            project_id=data.project_id,
            title=data.title.strip(),
            description=data.description,
            start_at=start_at,
            end_at=end_at,
            creator_id=user.id,
            color=data.color,
            remind_before=data.remind_before,
            recurrence_rule=data.recurrence_rule if is_template else None,
            is_recurrence_template=is_template,
            recurrence_end_date=rec_end,
        )
        session.add(event)
        await session.flush()

        # Add creator as participant
        session.add(EventParticipant(event_id=event.id, user_id=user.id))

        # Add other participants
        for uid in data.participant_ids:
            if uid != user.id:
                session.add(EventParticipant(event_id=event.id, user_id=uid))

        # If recurring, generate instances immediately
        if is_template:
            from app.utils.recurrence import generate_for_template_event
            await generate_for_template_event(session, event.id)

        await session.commit()
        await session.refresh(event)

        return event_to_dict(event)


@router.patch("/{event_id}")
async def update_event(event_id: int, data: EventUpdate):
    """Update an event."""
    async with async_session() as session:
        stmt = select(Event).where(Event.id == event_id)
        event = (await session.execute(stmt)).scalar_one_or_none()
        if not event:
            raise HTTPException(404, "Event not found")

        if data.title is not None:
            event.title = data.title.strip()
        if data.description is not None:
            event.description = data.description
        if data.start_at is not None:
            event.start_at = parse_dt(data.start_at)
        if data.end_at is not None:
            event.end_at = parse_dt(data.end_at)
        if data.color is not None:
            event.color = data.color
        if data.remind_before is not None:
            event.remind_before = data.remind_before

        # Update participants if provided
        if data.participant_ids is not None:
            # Remove old
            old = await session.execute(select(EventParticipant).where(EventParticipant.event_id == event_id))
            for p in old.scalars().all():
                await session.delete(p)
            # Add new
            for uid in data.participant_ids:
                session.add(EventParticipant(event_id=event_id, user_id=uid))

        await session.commit()
        await session.refresh(event)
        return event_to_dict(event)


@router.delete("/{event_id}")
async def delete_event(event_id: int, delete_mode: str = "single"):
    """Delete an event. Supports recurrence delete modes.

    delete_mode:
    - "single" (default): delete only this instance
    - "all": delete template + all instances
    - "this_and_future": delete this + future instances, set end_date on template
    """
    async with async_session() as session:
        stmt = select(Event).where(Event.id == event_id)
        event = (await session.execute(stmt)).scalar_one_or_none()
        if not event:
            raise HTTPException(404, "Event not found")

        if delete_mode == "single":
            await session.delete(event)

        elif delete_mode == "all":
            parent_id = event.recurrence_parent_id or event.id
            # Delete all instances
            instances_stmt = select(Event).where(Event.recurrence_parent_id == parent_id)
            instances = (await session.execute(instances_stmt)).scalars().all()
            for inst in instances:
                await session.delete(inst)
            # Delete template
            tmpl = (await session.execute(select(Event).where(Event.id == parent_id))).scalar_one_or_none()
            if tmpl:
                await session.delete(tmpl)
            # Delete self if not already deleted
            if event.id != parent_id and event not in instances:
                await session.delete(event)

        elif delete_mode == "this_and_future":
            parent_id = event.recurrence_parent_id or event.id
            tmpl = (await session.execute(select(Event).where(Event.id == parent_id))).scalar_one_or_none()

            # Delete future instances
            if event.start_at:
                future_stmt = select(Event).where(
                    Event.recurrence_parent_id == parent_id,
                    Event.start_at >= event.start_at,
                    Event.id != event_id,
                )
                future_events = (await session.execute(future_stmt)).scalars().all()
                for fe in future_events:
                    await session.delete(fe)

            # Set end date on template
            if tmpl and tmpl.id != event_id:
                yesterday = date.today() - timedelta(days=1)
                tmpl.recurrence_end_date = yesterday

            # Delete self
            await session.delete(event)

        await session.commit()
        return {"ok": True}
