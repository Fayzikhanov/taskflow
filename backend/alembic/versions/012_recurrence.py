"""Add recurrence columns to tasks and events

Revision ID: 012
Revises: 011
"""
from alembic import op
import sqlalchemy as sa

revision = "012"
down_revision = "011"


def upgrade() -> None:
    # Tasks recurrence columns
    op.add_column("tasks", sa.Column("recurrence_rule", sa.String(200), nullable=True))
    op.add_column("tasks", sa.Column("recurrence_parent_id", sa.Integer, sa.ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True))
    op.add_column("tasks", sa.Column("recurrence_end_date", sa.Date, nullable=True))
    op.add_column("tasks", sa.Column("is_recurrence_template", sa.Boolean, server_default=sa.text("false"), nullable=False))

    # Events recurrence columns
    op.add_column("events", sa.Column("recurrence_rule", sa.String(200), nullable=True))
    op.add_column("events", sa.Column("recurrence_parent_id", sa.Integer, sa.ForeignKey("events.id", ondelete="SET NULL"), nullable=True))
    op.add_column("events", sa.Column("recurrence_end_date", sa.Date, nullable=True))
    op.add_column("events", sa.Column("is_recurrence_template", sa.Boolean, server_default=sa.text("false"), nullable=False))

    # Indexes for efficient querying
    op.create_index("ix_tasks_recurrence_parent_id", "tasks", ["recurrence_parent_id"])
    op.create_index("ix_tasks_is_recurrence_template", "tasks", ["is_recurrence_template"])
    op.create_index("ix_events_recurrence_parent_id", "events", ["recurrence_parent_id"])
    op.create_index("ix_events_is_recurrence_template", "events", ["is_recurrence_template"])


def downgrade() -> None:
    op.drop_index("ix_events_is_recurrence_template", "events")
    op.drop_index("ix_events_recurrence_parent_id", "events")
    op.drop_index("ix_tasks_is_recurrence_template", "tasks")
    op.drop_index("ix_tasks_recurrence_parent_id", "tasks")

    op.drop_column("events", "is_recurrence_template")
    op.drop_column("events", "recurrence_end_date")
    op.drop_column("events", "recurrence_parent_id")
    op.drop_column("events", "recurrence_rule")

    op.drop_column("tasks", "is_recurrence_template")
    op.drop_column("tasks", "recurrence_end_date")
    op.drop_column("tasks", "recurrence_parent_id")
    op.drop_column("tasks", "recurrence_rule")
