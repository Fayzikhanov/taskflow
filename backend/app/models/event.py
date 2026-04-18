"""Event model — meetings, appointments, time-blocked events."""
from datetime import datetime, date

from sqlalchemy import ForeignKey, String, Text, Integer, Boolean, DateTime, Date
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Event(Base):
    __tablename__ = "events"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    start_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    end_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    color: Mapped[str] = mapped_column(String(50), default="#3B82F6")
    remind_before: Mapped[int] = mapped_column(Integer, default=30)  # minutes, 0 = no reminder
    notify_at_start: Mapped[bool] = mapped_column(Boolean, default=True)

    # Recurrence fields
    recurrence_rule: Mapped[str | None] = mapped_column(String(200), default=None)
    recurrence_parent_id: Mapped[int | None] = mapped_column(ForeignKey("events.id", ondelete="SET NULL"), index=True, default=None)
    recurrence_end_date: Mapped[date | None] = mapped_column(Date, default=None)
    is_recurrence_template: Mapped[bool] = mapped_column(Boolean, server_default="false", default=False)
    meeting_status: Mapped[str | None] = mapped_column(String(20), default=None)  # null=unknown, held, not_held


class EventParticipant(Base):
    __tablename__ = "event_participants"

    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
