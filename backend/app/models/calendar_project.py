"""CalendarProject model — big tasks displayed as horizontal bars on calendar."""
from datetime import date

from sqlalchemy import ForeignKey, String, Text, Integer, Boolean, Date
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class CalendarProject(Base):
    __tablename__ = "calendar_projects"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    start_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="todo")


class CalendarProjectParticipant(Base):
    __tablename__ = "calendar_project_participants"

    calendar_project_id: Mapped[int] = mapped_column(ForeignKey("calendar_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)


class CalendarProjectSubtask(Base):
    __tablename__ = "calendar_project_subtasks"

    calendar_project_id: Mapped[int] = mapped_column(ForeignKey("calendar_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    position: Mapped[int] = mapped_column(Integer, default=0)
