"""Fetch Telegram profile photos and save to disk."""
import os
import logging

from aiogram import Bot

logger = logging.getLogger(__name__)

AVATAR_DIR = "/var/www/fayzikhanovsystems/taskflow/avatars"
AVATAR_URL_PREFIX = "/taskflow/avatars"


async def fetch_user_avatar(bot: Bot, telegram_id: int) -> str | None:
    """Download user's Telegram profile photo and save to disk.
    
    Returns the URL path (relative to domain root) or None.
    """
    try:
        photos = await bot.get_user_profile_photos(telegram_id, limit=1)
        if not photos.total_count:
            return None

        # Get highest resolution photo
        photo = photos.photos[0][-1]
        file = await bot.get_file(photo.file_id)

        os.makedirs(AVATAR_DIR, exist_ok=True)
        path = f"{AVATAR_DIR}/{telegram_id}.jpg"
        await bot.download_file(file.file_path, path)

        logger.info("Avatar saved for telegram_id=%s", telegram_id)
        return f"{AVATAR_URL_PREFIX}/{telegram_id}.jpg"
    except Exception as e:
        logger.warning("Failed to fetch avatar for telegram_id=%s: %s", telegram_id, e)
        return None


async def sync_all_avatars(bot: Bot, users: list) -> dict:
    """Fetch avatars for a list of user objects that have telegram_id and avatar_url attrs.
    
    Returns dict {user_id: new_avatar_url} for users that were updated.
    """
    updated = {}
    for user in users:
        if user.avatar_url:
            continue
        url = await fetch_user_avatar(bot, user.telegram_id)
        if url:
            user.avatar_url = url
            updated[user.id] = url
    return updated
