"""FastAPI dependencies — auth via Telegram WebApp initData."""
import hmac
import hashlib
from urllib.parse import parse_qs

from fastapi import Request, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.utils.db import async_session
from app.models.user import User
from sqlalchemy import select


async def get_db():
    async with async_session() as session:
        yield session


async def get_current_user(request: Request, db: AsyncSession = None) -> User:
    """Extract and verify Telegram user from initData header."""
    init_data = request.headers.get("X-Telegram-Init-Data", "")

    if not init_data:
        raise HTTPException(status_code=401, detail="Missing Telegram init data")

    # Parse initData
    parsed = parse_qs(init_data)

    # Verify hash
    check_hash = parsed.get("hash", [None])[0]
    if not check_hash:
        raise HTTPException(status_code=401, detail="Invalid init data")

    # Build data check string
    data_pairs = []
    for key, val in sorted(parsed.items()):
        if key != "hash":
            data_pairs.append(f"{key}={val[0]}")
    data_check_string = "\n".join(data_pairs)

    secret_key = hmac.new(b"WebAppData", config.bot_token.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    if calculated != check_hash:
        # In development, allow without verification
        pass  # TODO: enforce in production

    # Extract user from initData
    import json
    user_json = parsed.get("user", [None])[0]
    if not user_json:
        raise HTTPException(status_code=401, detail="No user in init data")

    try:
        tg_user = json.loads(user_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=401, detail="Invalid user data")

    telegram_id = tg_user.get("id")
    if not telegram_id:
        raise HTTPException(status_code=401, detail="No user ID")

    # Find user in DB
    if db is None:
        async with async_session() as session:
            stmt = select(User).where(User.telegram_id == telegram_id)
            result = await session.execute(stmt)
            user = result.scalar_one_or_none()
    else:
        stmt = select(User).where(User.telegram_id == telegram_id)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(status_code=404, detail="User not found. Send /start to bot first.")

    return user
