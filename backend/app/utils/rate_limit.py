"""Simple rate limiting middleware using Redis."""
import time
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from app.config import config

import redis.asyncio as aioredis

_redis = None

async def get_redis():
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(config.redis_url, decode_responses=True)
    return _redis


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, requests_per_minute: int = 120):
        super().__init__(app)
        self.rpm = requests_per_minute

    async def dispatch(self, request: Request, call_next):
        # Extract telegram_id from query params
        tg_id = request.query_params.get('telegram_id', 'anon')
        key = f'rate:{tg_id}:{int(time.time()) // 60}'

        try:
            r = await get_redis()
            count = await r.incr(key)
            if count == 1:
                await r.expire(key, 120)  # expire after 2 minutes

            if count > self.rpm:
                return Response(
                    content='{"detail": "Too many requests"}',
                    status_code=429,
                    media_type='application/json',
                    headers={'Retry-After': '60'}
                )
        except Exception:
            pass  # If Redis is down, don't block requests

        return await call_next(request)
