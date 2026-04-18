from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton


PRIORITY_EMOJI = {
    "low": "\U0001f7e2",       # green
    "medium": "\U0001f7e1",    # yellow
    "high": "\U0001f7e0",      # orange
    "urgent": "\U0001f534",    # red
}

STATUS_EMOJI = {
    "todo": "\U0001f4ec",          # mailbox
    "in_progress": "\U0001f528",   # hammer
    "review": "\U0001f440",        # eyes
    "done": "\u2705",              # check
}

STATUS_LABEL = {
    "todo": "To Do",
    "in_progress": "\U0001f528 \u0412 \u0440\u0430\u0431\u043e\u0442\u0435",
    "review": "\U0001f440 \u041d\u0430 \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0435",
    "done": "\u2705 \u0413\u043e\u0442\u043e\u0432\u043e",
}


def task_actions_kb(task_id: int, current_status: str) -> InlineKeyboardMarkup:
    """Buttons for task actions depending on current status."""
    buttons = []

    if current_status == "todo":
        buttons.append([
            InlineKeyboardButton(text="\U0001f528 \u0412 \u0440\u0430\u0431\u043e\u0442\u0443", callback_data=f"status:{task_id}:in_progress"),
        ])
    elif current_status == "in_progress":
        buttons.append([
            InlineKeyboardButton(text="\U0001f440 \u041d\u0430 \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0443", callback_data=f"status:{task_id}:review"),
            InlineKeyboardButton(text="\u2705 \u0413\u043e\u0442\u043e\u0432\u043e", callback_data=f"status:{task_id}:done"),
        ])
    elif current_status == "review":
        buttons.append([
            InlineKeyboardButton(text="\u2705 \u041f\u0440\u0438\u043d\u044f\u0442\u044c", callback_data=f"status:{task_id}:done"),
            InlineKeyboardButton(text="\U0001f528 \u0412\u0435\u0440\u043d\u0443\u0442\u044c", callback_data=f"status:{task_id}:in_progress"),
        ])
    elif current_status == "done":
        buttons.append([
            InlineKeyboardButton(text="\U0001f504 \u041e\u0442\u043a\u0440\u044b\u0442\u044c \u0437\u0430\u043d\u043e\u0432\u043e", callback_data=f"status:{task_id}:todo"),
        ])

    buttons.append([
        InlineKeyboardButton(text="\U0001f4cb \u041f\u043e\u0434\u0440\u043e\u0431\u043d\u0435\u0435", callback_data=f"detail:{task_id}"),
    ])

    return InlineKeyboardMarkup(inline_keyboard=buttons)


def priority_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="\U0001f7e2 \u041d\u0438\u0437\u043a\u0438\u0439", callback_data="priority:low"),
            InlineKeyboardButton(text="\U0001f7e1 \u0421\u0440\u0435\u0434\u043d\u0438\u0439", callback_data="priority:medium"),
        ],
        [
            InlineKeyboardButton(text="\U0001f7e0 \u0412\u044b\u0441\u043e\u043a\u0438\u0439", callback_data="priority:high"),
            InlineKeyboardButton(text="\U0001f534 \u0421\u0440\u043e\u0447\u043d\u044b\u0439", callback_data="priority:urgent"),
        ],
    ])


def deadline_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="\u0421\u0435\u0433\u043e\u0434\u043d\u044f", callback_data="deadline:today"),
            InlineKeyboardButton(text="\u0417\u0430\u0432\u0442\u0440\u0430", callback_data="deadline:tomorrow"),
        ],
        [
            InlineKeyboardButton(text="\u0427\u0435\u0440\u0435\u0437 3 \u0434\u043d\u044f", callback_data="deadline:3days"),
            InlineKeyboardButton(text="\u0427\u0435\u0440\u0435\u0437 \u043d\u0435\u0434\u0435\u043b\u044e", callback_data="deadline:week"),
        ],
        [
            InlineKeyboardButton(text="\u0411\u0435\u0437 \u0434\u0435\u0434\u043b\u0430\u0439\u043d\u0430", callback_data="deadline:none"),
        ],
    ])


def confirm_task_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="\u2705 \u0421\u043e\u0437\u0434\u0430\u0442\u044c", callback_data="task_confirm:yes"),
            InlineKeyboardButton(text="\u274c \u041e\u0442\u043c\u0435\u043d\u0430", callback_data="task_confirm:no"),
        ],
    ])


def skip_kb(field: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="\u23e9 \u041f\u0440\u043e\u043f\u0443\u0441\u0442\u0438\u0442\u044c", callback_data=f"skip:{field}")],
    ])
