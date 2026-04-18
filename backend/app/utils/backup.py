"""Database backup — dump PostgreSQL and send to Telegram group."""
import logging
import os
import subprocess
import tempfile
from datetime import datetime
from zoneinfo import ZoneInfo

log = logging.getLogger("taskflow.backup")

TZ = ZoneInfo("Asia/Tashkent")
BACKUP_CHAT_ID = -5114888093


async def send_backup():
    """Dump PostgreSQL database and send as file to Telegram group."""
    from app.bot.bot import bot

    now = datetime.now(TZ)
    timestamp = now.strftime("%Y-%m-%d_%H-%M")
    filename = f"taskflow_backup_{timestamp}.sql"

    try:
        # Dump database using pg_dump inside the db container
        # We run pg_dump via docker exec from the bot container
        # Actually, bot container can connect to db directly
        db_url = os.getenv("DATABASE_URL", "postgresql+asyncpg://taskflow:taskflow@db:5432/taskflow")
        # Extract connection params
        # Format: postgresql+asyncpg://user:pass@host:port/dbname
        parts = db_url.replace("postgresql+asyncpg://", "").replace("postgresql://", "")
        userpass, hostdb = parts.split("@")
        user, password = userpass.split(":")
        hostport, dbname = hostdb.split("/")
        host = hostport.split(":")[0]
        port = hostport.split(":")[1] if ":" in hostport else "5432"

        # Create temp file
        with tempfile.NamedTemporaryFile(mode='w', suffix='.sql', prefix='taskflow_backup_', delete=False) as tmp:
            tmp_path = tmp.name

        # Run pg_dump
        env = os.environ.copy()
        env["PGPASSWORD"] = password
        result = subprocess.run(
            ["pg_dump", "-h", host, "-p", port, "-U", user, "-d", dbname, "--no-owner", "--no-acl"],
            capture_output=True, text=True, env=env, timeout=60
        )

        if result.returncode != 0:
            log.error(f"pg_dump failed: {result.stderr}")
            # Fallback: try with psql \copy approach
            await bot.send_message(
                chat_id=BACKUP_CHAT_ID,
                text=f"❌ Backup failed at {now.strftime('%d.%m.%Y %H:%M')}\n\n{result.stderr[:500]}",
            )
            return

        # Write dump to file
        with open(tmp_path, 'w') as f:
            f.write(result.stdout)

        file_size = os.path.getsize(tmp_path)
        size_mb = round(file_size / 1024 / 1024, 2)

        # Count records
        from app.utils.db import async_session
        from sqlalchemy import text
        async with async_session() as session:
            counts = {}
            for table in ['users', 'workspaces', 'projects', 'tasks', 'events', 'comments', 'subtasks']:
                try:
                    r = await session.execute(text(f"SELECT COUNT(*) FROM {table}"))
                    counts[table] = r.scalar()
                except:
                    counts[table] = '?'

        stats = "\n".join([f"  {k}: {v}" for k, v in counts.items()])

        # Send file to Telegram
        from aiogram.types import FSInputFile
        doc = FSInputFile(tmp_path, filename=filename)
        await bot.send_document(
            chat_id=BACKUP_CHAT_ID,
            document=doc,
            caption=(
                f"📦 <b>TaskFlow Backup</b>\n\n"
                f"📅 {now.strftime('%d.%m.%Y %H:%M')} (Tashkent)\n"
                f"💾 {size_mb} MB\n\n"
                f"📊 <b>Records:</b>\n{stats}"
            ),
            parse_mode="HTML",
        )
        log.info(f"Backup sent: {filename} ({size_mb} MB)")

    except Exception as e:
        log.error(f"Backup failed: {e}")
        try:
            await bot.send_message(
                chat_id=BACKUP_CHAT_ID,
                text=f"❌ Backup failed at {now.strftime('%d.%m.%Y %H:%M')}\n\n{str(e)[:500]}",
            )
        except:
            pass
    finally:
        # Cleanup
        try:
            if 'tmp_path' in locals():
                os.unlink(tmp_path)
        except:
            pass
