"""Workspace model — represents a company/organization."""
import secrets
from datetime import datetime

from sqlalchemy import BigInteger, String, Boolean, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Workspace(Base):
    __tablename__ = "workspaces"

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    plan: Mapped[str] = mapped_column(String(20), default="free")  # free, team, business
    plan_expires_at: Mapped[datetime | None] = mapped_column()
    invite_code: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False,
        default=lambda: secrets.token_urlsafe(10)
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    # Relationships
    owner = relationship("User", foreign_keys=[owner_id])
    members = relationship("WorkspaceMember", back_populates="workspace", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="workspace", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Workspace {self.id} {self.name}>"
