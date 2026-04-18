"""Project service — updated with workspace support."""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.project import Project
from app.models.team import TeamMember


async def get_or_create_default_project(session: AsyncSession, user_id: int, workspace_id: int | None = None) -> Project:
    """Get user default project or create one. Optionally within a workspace."""
    stmt = (
        select(Project)
        .join(TeamMember, TeamMember.project_id == Project.id)
        .where(TeamMember.user_id == user_id, TeamMember.role == "owner")
    )
    if workspace_id:
        stmt = stmt.where(Project.workspace_id == workspace_id)
    stmt = stmt.order_by(Project.id).limit(1)

    result = await session.execute(stmt)
    project = result.scalar_one_or_none()

    if project:
        return project

    project = Project(name="Основной", owner_id=user_id, workspace_id=workspace_id)
    session.add(project)
    await session.flush()

    member = TeamMember(project_id=project.id, user_id=user_id, role="owner")
    session.add(member)
    await session.commit()
    await session.refresh(project)
    return project


async def get_user_projects(session: AsyncSession, user_id: int, workspace_id: int | None = None) -> list[Project]:
    """Get projects for user, optionally filtered by workspace."""
    stmt = (
        select(Project)
        .join(TeamMember, TeamMember.project_id == Project.id)
        .where(TeamMember.user_id == user_id, Project.is_archived == False)
    )
    if workspace_id:
        stmt = stmt.where(Project.workspace_id == workspace_id)
    stmt = stmt.order_by(Project.id)

    result = await session.execute(stmt)
    return list(result.scalars().all())


async def create_project(session: AsyncSession, name: str, owner_id: int, workspace_id: int | None = None, parent_id: int | None = None, color: str = "#6366f1") -> Project:
    project = Project(name=name, owner_id=owner_id, workspace_id=workspace_id, parent_id=parent_id, color=color)
    session.add(project)
    await session.flush()
    member = TeamMember(project_id=project.id, user_id=owner_id, role="owner")
    session.add(member)
    await session.commit()
    await session.refresh(project)
    return project


async def link_group_to_project(session: AsyncSession, project_id: int, group_chat_id: int):
    """Link a Telegram group chat to a project."""
    stmt = select(Project).where(Project.id == project_id)
    result = await session.execute(stmt)
    project = result.scalar_one_or_none()
    if project:
        project.group_chat_id = group_chat_id
        await session.commit()


async def get_project_by_group(session: AsyncSession, group_chat_id: int) -> Project | None:
    """Find project linked to a group chat."""
    stmt = select(Project).where(Project.group_chat_id == group_chat_id, Project.is_archived == False)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()
