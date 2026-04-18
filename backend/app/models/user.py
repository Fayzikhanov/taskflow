from sqlalchemy import BigInteger, String, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class User(Base):
    __tablename__ = "users"

    telegram_id: Mapped[int] = mapped_column(BigInteger, unique=True, nullable=False, index=True)
    username: Mapped[str | None] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    language: Mapped[str] = mapped_column(String(5), default="ru")
    timezone: Mapped[str] = mapped_column(String(50), default="Asia/Tashkent")
    plan: Mapped[str] = mapped_column(String(20), default="free")
    avatar_url: Mapped[str | None] = mapped_column(String(500))
    user_role_type: Mapped[str | None] = mapped_column(String(30), default=None)  # director/manager/member (self-reported)
    onboarding_completed: Mapped[bool] = mapped_column(default=False)
    miniapp_onboarding_completed: Mapped[bool] = mapped_column(default=False)

    created_tasks = relationship("Task", foreign_keys="Task.creator_id", back_populates="creator")
    assigned_tasks = relationship("Task", foreign_keys="Task.assignee_id", back_populates="assignee")
    memberships = relationship("TeamMember", back_populates="user")

    def __repr__(self):
        return f"<User {self.telegram_id} {self.full_name}>"
