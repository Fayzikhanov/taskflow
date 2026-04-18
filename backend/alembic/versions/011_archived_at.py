"""Add archived_at column to tasks

Revision ID: 011
Revises: 010
"""
from alembic import op
import sqlalchemy as sa

revision = "011"
down_revision = "010"


def upgrade() -> None:
    op.add_column("tasks", sa.Column("archived_at", sa.DateTime, nullable=True))


def downgrade() -> None:
    op.drop_column("tasks", "archived_at")
