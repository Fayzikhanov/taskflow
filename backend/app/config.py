from dataclasses import dataclass, field
import os


@dataclass
class Config:
    # Bot
    bot_token: str = field(default_factory=lambda: os.getenv("BOT_TOKEN", ""))

    # Database
    database_url: str = field(default_factory=lambda: os.getenv(
        "DATABASE_URL",
        "postgresql+asyncpg://taskflow:taskflow@db:5432/taskflow"
    ))

    # Redis
    redis_url: str = field(default_factory=lambda: os.getenv("REDIS_URL", "redis://redis:6379/0"))

    # API
    api_host: str = field(default_factory=lambda: os.getenv("API_HOST", "0.0.0.0"))
    api_port: int = field(default_factory=lambda: int(os.getenv("API_PORT", "8100")))
    webapp_url: str = field(default_factory=lambda: os.getenv("WEBAPP_URL", ""))

    # App
    debug: bool = field(default_factory=lambda: os.getenv("DEBUG", "false").lower() == "true")
    timezone: str = field(default_factory=lambda: os.getenv("TIMEZONE", "Asia/Tashkent"))


config = Config()
