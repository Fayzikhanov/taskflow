from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User


async def get_or_create_user(session: AsyncSession, telegram_id: int, full_name: str, username: str | None = None) -> tuple[User, bool]:
    """Get existing user or create new one.

    Returns:
        Tuple of (user, is_new) where is_new is True if the user was just created.
    """
    stmt = select(User).where(User.telegram_id == telegram_id)
    result = await session.execute(stmt)
    user = result.scalar_one_or_none()

    if user:
        # Update name/username if changed
        changed = False
        if user.full_name != full_name:
            user.full_name = full_name
            changed = True
        if user.username != username:
            user.username = username
            changed = True
        if changed:
            await session.commit()
        return user, False

    user = User(telegram_id=telegram_id, full_name=full_name, username=username)
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user, True


async def get_user_by_telegram_id(session: AsyncSession, telegram_id: int) -> User | None:
    stmt = select(User).where(User.telegram_id == telegram_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def get_user_by_username(session: AsyncSession, username: str) -> User | None:
    clean = username.lstrip("@")
    stmt = select(User).where(User.username == clean)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()
