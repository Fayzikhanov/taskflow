from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.fsm.storage.memory import MemoryStorage

from app.config import config
from app.bot.handlers import start, tasks, help, group, team, projects  # change_requests DISABLED

bot = Bot(
    token=config.bot_token,
    default=DefaultBotProperties(parse_mode="HTML"),
)

dp = Dispatcher(storage=MemoryStorage())

# Register routers
dp.include_router(start.router)
dp.include_router(tasks.router)
dp.include_router(help.router)
dp.include_router(team.router)
dp.include_router(projects.router)
# dp.include_router(change_requests.router)  # DISABLED
dp.include_router(group.router)  # Must be last — catches all group messages
