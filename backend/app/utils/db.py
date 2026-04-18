from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from app.config import config

engine = create_async_engine(
    config.database_url,
    echo=config.debug,
    pool_size=30,
    max_overflow=20,
    pool_recycle=1800,      # Recycle connections every 30 min
    pool_pre_ping=True,     # Test connection before using
    pool_timeout=10,        # Wait max 10s for connection
)

async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_session() -> AsyncSession:
    async with async_session() as session:
        yield session
