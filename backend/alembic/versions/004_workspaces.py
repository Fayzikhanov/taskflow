"""Add workspaces and workspace_members tables, add workspace_id to projects

Revision ID: 004
Revises: 003
"""
from alembic import op
import sqlalchemy as sa

revision = "004"
down_revision = "003"


def upgrade() -> None:
    # 1. Create workspaces table
    op.create_table(
        "workspaces",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("plan", sa.String(20), server_default="free"),
        sa.Column("plan_expires_at", sa.DateTime()),
        sa.Column("invite_code", sa.String(20), unique=True, nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )

    # 2. Create workspace_members table
    op.create_table(
        "workspace_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), server_default="member"),
        sa.Column("joined_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("workspace_id", "user_id"),
    )

    # 3. Add workspace_id to projects (nullable for backward compatibility)
    op.add_column("projects", sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=True))

    # 4. Create indexes
    op.create_index("ix_workspace_members_workspace", "workspace_members", ["workspace_id"])
    op.create_index("ix_workspace_members_user", "workspace_members", ["user_id"])
    op.create_index("ix_projects_workspace", "projects", ["workspace_id"])


def downgrade() -> None:
    op.drop_index("ix_projects_workspace")
    op.drop_index("ix_workspace_members_user")
    op.drop_index("ix_workspace_members_workspace")
    op.drop_column("projects", "workspace_id")
    op.drop_table("workspace_members")
    op.drop_table("workspaces")
