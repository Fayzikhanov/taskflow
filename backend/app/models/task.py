from datetime import datetime, date
from sqlalchemy import ForeignKey, String, Integer, Text, DateTime, Date, Boolean, func, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Task(Base):
    __tablename__ = "tasks"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="todo", index=True)
    priority: Mapped[str] = mapped_column(String(10), default="medium")
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    deadline: Mapped[datetime | None] = mapped_column(index=True)
    completed_at: Mapped[datetime | None] = mapped_column()
    position: Mapped[int] = mapped_column(Integer, default=0)
    parent_task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"))
    tags: Mapped[dict | None] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, default=None, index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)

    # Recurrence fields
    recurrence_rule: Mapped[str | None] = mapped_column(String(200), default=None)
    recurrence_parent_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"), index=True, default=None)
    recurrence_end_date: Mapped[date | None] = mapped_column(Date, default=None)
    is_recurrence_template: Mapped[bool] = mapped_column(Boolean, server_default="false", default=False)

    project = relationship("Project", back_populates="tasks")
    creator = relationship("User", foreign_keys=[creator_id], back_populates="created_tasks")
    assignee = relationship("User", foreign_keys=[assignee_id], back_populates="assigned_tasks")
    subtasks = relationship("Task", back_populates="parent_task", cascade="all, delete-orphan", foreign_keys=[parent_task_id])
    parent_task = relationship("Task", remote_side="Task.id", back_populates="subtasks", foreign_keys=[parent_task_id])

    def __repr__(self):
        return f"<Task {self.id} {self.title[:30]}>"
