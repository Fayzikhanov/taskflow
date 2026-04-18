import asyncio
import logging

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import config
from app.bot.bot import bot, dp
from app.utils.scheduler import setup_scheduler
from app.api.routes.tasks import router as tasks_router
from app.api.routes.projects import router as projects_router
from app.api.routes.subtasks import router as subtasks_router
from app.api.routes.comments import router as comments_router
from app.api.routes.workspaces import router as workspaces_router
from app.api.routes.events import router as events_router
from app.api.routes.schedules import router as schedules_router
from app.api.routes.calendar_projects import router as calendar_projects_router
# from app.api.routes.change_requests import router as change_requests_router  # DISABLED
from app.api.routes.audit_logs import router as audit_logs_router
from app.api.routes.admin import router as admin_router
from app.api.routes.attachments import router as attachments_router
from app.utils.rate_limit import RateLimitMiddleware

logging.basicConfig(
    level=logging.DEBUG if config.debug else logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
log = logging.getLogger("taskflow")

app = FastAPI(title="TaskFlow API", version="0.1.0")

# CORS for Mini App
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Rate limiting
app.add_middleware(RateLimitMiddleware, requests_per_minute=600)

# API routes
app.include_router(tasks_router)
app.include_router(projects_router)
app.include_router(subtasks_router)
app.include_router(comments_router)
app.include_router(workspaces_router)
app.include_router(events_router)
app.include_router(schedules_router)
app.include_router(calendar_projects_router)
# app.include_router(change_requests_router)  # DISABLED
app.include_router(audit_logs_router)
app.include_router(admin_router)
app.include_router(attachments_router)


@app.post("/api/sync-avatars")
async def sync_avatars():
    """Fetch Telegram profile photos for all users missing avatars."""
    from app.utils.avatar import sync_all_avatars
    from app.utils.db import async_session
    from app.models.user import User
    from sqlalchemy import select

    async with async_session() as session:
        stmt = select(User).where(User.avatar_url.is_(None))
        result = await session.execute(stmt)
        users = result.scalars().all()

        if not users:
            return {"synced": 0, "message": "All users already have avatars"}

        updated = await sync_all_avatars(bot, users)
        await session.commit()

        return {"synced": len(updated), "users": updated}


@app.get("/health")
async def health():
    checks = {"api": "ok", "version": "0.1.0"}
    # Check DB
    try:
        from app.utils.db import async_session
        from sqlalchemy import text
        async with async_session() as session:
            await session.execute(text("SELECT 1"))
        checks["db"] = "ok"
    except Exception as e:
        checks["db"] = f"error: {e}"

    # Check Redis
    try:
        from app.utils.rate_limit import get_redis
        r = await get_redis()
        await r.ping()
        checks["redis"] = "ok"
    except Exception as e:
        checks["redis"] = f"error: {e}"

    status = "ok" if all(v == "ok" for k, v in checks.items() if k != "version") else "degraded"
    checks["status"] = status
    return checks


async def start_bot():
    log.info("Starting Telegram bot (polling)...")
    await dp.start_polling(bot)


async def start_api():
    log.info(f"Starting API on {config.api_host}:{config.api_port}")
    server = uvicorn.Server(uvicorn.Config(
        app,
        host=config.api_host,
        port=config.api_port,
        log_level="info",
    ))
    await server.serve()


async def main():
    log.info("Starting TaskFlow...")
    setup_scheduler()

    # Generate recurring instances on startup
    try:
        from app.utils.recurrence import generate_recurring_instances
        await generate_recurring_instances()
        log.info("Recurring instances generated on startup")
    except Exception as e:
        log.error(f"Failed to generate recurring instances on startup: {e}")

    await asyncio.gather(
        start_bot(),
        start_api(),
    )


if __name__ == "__main__":
    asyncio.run(main())
