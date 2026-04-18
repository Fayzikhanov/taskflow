"""ProjectSchedule — working hours and days configuration per project."""
from sqlalchemy import ForeignKey, String, Integer, Boolean, JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ProjectSchedule(Base):
    __tablename__ = "project_schedules"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True)
    work_days: Mapped[dict] = mapped_column(JSON, default=lambda: [1, 2, 3, 4, 5])  # 1=Mon ... 7=Sun
    work_start: Mapped[str] = mapped_column(String(5), default="09:00")  # HH:MM
    work_end: Mapped[str] = mapped_column(String(5), default="18:00")
    morning_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    evening_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    deadline_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    event_remind: Mapped[bool] = mapped_column(Boolean, default=True)


class WorkspaceSchedule(Base):
    __tablename__ = "workspace_schedules"

    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, unique=True)
    work_days: Mapped[dict] = mapped_column(JSON, default=lambda: [1, 2, 3, 4, 5])
    work_start: Mapped[str] = mapped_column(String(5), default="09:00")
    work_end: Mapped[str] = mapped_column(String(5), default="18:00")
    morning_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    evening_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    deadline_notify: Mapped[bool] = mapped_column(Boolean, default=True)
    event_remind: Mapped[bool] = mapped_column(Boolean, default=True)
