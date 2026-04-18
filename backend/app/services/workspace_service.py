"""Workspace business logic."""
import secrets
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.workspace import Workspace
from app.models.workspace_member import WorkspaceMember
from app.models.project import Project
from app.models.user import User


async def create_workspace(session: AsyncSession, name: str, owner_id: int) -> Workspace:
    """Create a new workspace and add owner as member."""
    workspace = Workspace(
        name=name,
        owner_id=owner_id,
        invite_code=secrets.token_urlsafe(10),
    )
    session.add(workspace)
    await session.flush()

    # Add owner as workspace member
    member = WorkspaceMember(
        workspace_id=workspace.id,
        user_id=owner_id,
        role="owner",
    )
    session.add(member)
    await session.commit()
    await session.refresh(workspace)
    return workspace


async def get_user_workspaces(session: AsyncSession, user_id: int) -> list[Workspace]:
    """Get all workspaces where user is a member."""
    stmt = (
        select(Workspace)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user_id, Workspace.is_active == True)
        .order_by(Workspace.id)
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_workspace_by_id(session: AsyncSession, workspace_id: int) -> Workspace | None:
    stmt = select(Workspace).where(Workspace.id == workspace_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def get_workspace_by_invite(session: AsyncSession, invite_code: str) -> Workspace | None:
    stmt = select(Workspace).where(Workspace.invite_code == invite_code, Workspace.is_active == True)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def join_workspace(session: AsyncSession, workspace_id: int, user_id: int, role: str = "member") -> bool:
    """Add user to workspace. Returns False if already member."""
    stmt = select(WorkspaceMember).where(
        WorkspaceMember.workspace_id == workspace_id,
        WorkspaceMember.user_id == user_id,
    )
    existing = (await session.execute(stmt)).scalar_one_or_none()
    if existing:
        return False

    member = WorkspaceMember(workspace_id=workspace_id, user_id=user_id, role=role)
    session.add(member)
    await session.commit()
    return True


async def get_workspace_member_role(session: AsyncSession, workspace_id: int, user_id: int) -> str | None:
    """Get user's role in workspace. Returns None if not a member."""
    stmt = select(WorkspaceMember.role).where(
        WorkspaceMember.workspace_id == workspace_id,
        WorkspaceMember.user_id == user_id,
    )
    result = await session.execute(stmt)
    row = result.scalar_one_or_none()
    return row


async def get_or_create_default_workspace(session: AsyncSession, user_id: int) -> Workspace:
    """Get user's first workspace or create a default one."""
    workspaces = await get_user_workspaces(session, user_id)
    if workspaces:
        return workspaces[0]

    # Get user name for workspace name
    user = (await session.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    ws_name = f"{user.full_name}" if user else "My Workspace"

    workspace = await create_workspace(session, ws_name, user_id)

    # Migrate existing projects to this workspace
    stmt = select(Project).where(Project.owner_id == user_id, Project.workspace_id.is_(None))
    result = await session.execute(stmt)
    for project in result.scalars().all():
        project.workspace_id = workspace.id
    await session.commit()

    return workspace
