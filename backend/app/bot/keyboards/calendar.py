import calendar
from datetime import date
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton

MONTHS_RU = [
    "", "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
]

DAYS_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]


def calendar_kb(year: int | None = None, month: int | None = None) -> InlineKeyboardMarkup:
    """Build inline calendar for given month."""
    today = date.today()
    if year is None:
        year = today.year
    if month is None:
        month = today.month

    rows = []

    # Header: < Month Year >
    rows.append([
        InlineKeyboardButton(text="\u25c0", callback_data=f"cal_nav:{year}:{month}:-1"),
        InlineKeyboardButton(text=f"{MONTHS_RU[month]} {year}", callback_data="cal_ignore"),
        InlineKeyboardButton(text="\u25b6", callback_data=f"cal_nav:{year}:{month}:1"),
    ])

    # Day names row
    rows.append([
        InlineKeyboardButton(text=d, callback_data="cal_ignore") for d in DAYS_RU
    ])

    # Days grid
    cal = calendar.monthcalendar(year, month)
    for week in cal:
        row = []
        for day in week:
            if day == 0:
                row.append(InlineKeyboardButton(text=" ", callback_data="cal_ignore"))
            else:
                d = date(year, month, day)
                if d < today:
                    row.append(InlineKeyboardButton(text="\u00b7", callback_data="cal_ignore"))
                elif d == today:
                    row.append(InlineKeyboardButton(
                        text=f"\u00ab{day}\u00bb",
                        callback_data=f"cal_day:{year}:{month}:{day}",
                    ))
                else:
                    row.append(InlineKeyboardButton(
                        text=str(day),
                        callback_data=f"cal_day:{year}:{month}:{day}",
                    ))
        rows.append(row)

    # "No deadline" button
    rows.append([
        InlineKeyboardButton(text="\u23e9 Без дедлайна", callback_data="cal_day:none"),
    ])

    return InlineKeyboardMarkup(inline_keyboard=rows)
