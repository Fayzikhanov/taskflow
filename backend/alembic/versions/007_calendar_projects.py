"""Add calendar_projects, calendar_project_participants, calendar_project_subtasks tables

Revision ID: 007
Revises: 006
"""
from alembic import op
import sqlalchemy as sa

revision = "007"
down_revision = "006"


def upgrade() -> None:
    op.create_table(
        "calendar_projects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("title", sa.String(500), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("start_date", sa.Date(), nullable=False, index=True),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("creator_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("assignee_id", sa.Integer(), sa.ForeignKey("users.id")),
        sa.Column("status", sa.String(20), server_default="todo"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )

    op.create_table(
        "calendar_project_participants",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("calendar_project_id", sa.Integer(), sa.ForeignKey("calendar_projects.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )

    op.create_table(
        "calendar_project_subtasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("calendar_project_id", sa.Integer(), sa.ForeignKey("calendar_projects.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("title", sa.String(500), nullable=False),
        sa.Column("completed", sa.Boolean(), server_default=sa.text("false")),
        sa.Column("position", sa.Integer(), server_default=sa.text("0")),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("calendar_project_subtasks")
    op.drop_table("calendar_project_participants")
    op.drop_table("calendar_projects")
