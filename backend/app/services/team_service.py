from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.team import TeamMember
from app.models.user import User


async def get_team_members(session: AsyncSession, project_id: int) -> list[dict]:
    """Get all members of a project with user info."""
    stmt = (
        select(TeamMember, User)
        .join(User, TeamMember.user_id == User.id)
        .where(TeamMember.project_id == project_id)
        .order_by(TeamMember.role.desc(), TeamMember.joined_at)
    )
    result = await session.execute(stmt)
    members = []
    for tm, user in result.all():
        members.append({
            "id": tm.id,
            "user_id": user.id,
            "telegram_id": user.telegram_id,
            "full_name": user.full_name,
            "username": user.username,
            "role": tm.role,
        })
    return members


async def add_team_member(session: AsyncSession, project_id: int, user_id: int, role: str = "member") -> bool:
    """Add user to project team. Returns False if already a member."""
    stmt = select(TeamMember).where(
        TeamMember.project_id == project_id,
        TeamMember.user_id == user_id,
    )
    result = await session.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing:
        return False

    member = TeamMember(project_id=project_id, user_id=user_id, role=role)
    session.add(member)
    await session.commit()
    return True


async def change_member_role(session: AsyncSession, member_id: int, new_role: str):
    stmt = select(TeamMember).where(TeamMember.id == member_id)
    result = await session.execute(stmt)
    member = result.scalar_one_or_none()
    if member:
        member.role = new_role
        await session.commit()


async def remove_team_member(session: AsyncSession, member_id: int):
    stmt = select(TeamMember).where(TeamMember.id == member_id)
    result = await session.execute(stmt)
    member = result.scalar_one_or_none()
    if member:
        await session.delete(member)
        await session.commit()
