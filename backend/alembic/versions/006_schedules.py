"""Add project_schedules table

Revision ID: 006
Revises: 005
"""
from alembic import op
import sqlalchemy as sa

revision = "006"
down_revision = "005"


def upgrade() -> None:
    op.create_table(
        "project_schedules",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("work_days", sa.JSON(), server_default="[1,2,3,4,5]"),
        sa.Column("work_start", sa.String(5), server_default="09:00"),
        sa.Column("work_end", sa.String(5), server_default="18:00"),
        sa.Column("morning_notify", sa.Boolean(), server_default=sa.text("true")),
        sa.Column("evening_notify", sa.Boolean(), server_default=sa.text("true")),
        sa.Column("deadline_notify", sa.Boolean(), server_default=sa.text("true")),
        sa.Column("event_remind", sa.Boolean(), server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("project_schedules")
