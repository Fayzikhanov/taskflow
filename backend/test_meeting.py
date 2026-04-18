import asyncio, sys
sys.path.insert(0, "/opt/taskflow/backend")

async def main():
    from app.bot.bot import bot
    from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

    TARGET = 829988791

    # Test: meeting status request
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="\u2705 Проведена", callback_data="meeting:1:held"),
            InlineKeyboardButton(text="\u274c Не проведена", callback_data="meeting:1:not_held"),
        ],
    ])

    await bot.send_message(
        chat_id=TARGET,
        text=(
            "\U0001f4cb <b>Встреча завершилась</b>\n\n"
            "Планёрка\n"
            "\U0001f552 10:00\u201310:30\n\n"
            "Была ли встреча проведена?"
        ),
        parse_mode="HTML",
        reply_markup=kb,
    )
    print("✓ Meeting status request sent!")

    # Test: evening with meeting statuses
    lines = [
        "\U0001f4cb <b>Встречи сегодня:</b>",
        "\u2705 10:00\u201310:30 \u2014 Планёрка",
        "\u274c 14:00\u201415:00 \u2014 Созвон с клиентом",
        "\u2753 16:00\u201417:00 \u2014 Ретро (@murad не указал статус)",
    ]
    await bot.send_message(chat_id=TARGET, text="\n".join(lines), parse_mode="HTML")
    print("✓ Evening meeting block sent!")

    await bot.session.close()

asyncio.run(main())
