import redis.asyncio as aioredis
from app.config import config

redis_client = aioredis.from_url(
    config.redis_url,
    decode_responses=True,
)
