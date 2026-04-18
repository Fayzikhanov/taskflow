"""Team management: /team — list, add, roles."""
from aiogram import Router, F
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message, CallbackQuery, InlineKeyboardMarkup, InlineKeyboardButton

from app.utils.db import async_session
from app.services.user_service import get_or_create_user, get_user_by_username
from app.services.project_service import get_or_create_default_project, get_project_by_group
from app.services.team_service import (
    get_team_members, add_team_member, change_member_role, remove_team_member,
)

router = Router()

ROLE_LABELS = {
    "owner": "\U0001f451 Владелец",
    "admin": "\u2b50 Админ",
    "member": "\U0001f464 Участник",
}


@router.message(Command("team"))
async def cmd_team(message: Message):
    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        # In group — use group's project, in PM — use default
        project = None
        if message.chat.type in ("group", "supergroup"):
            project = await get_project_by_group(session, message.chat.id)
        if not project:
            project = await get_or_create_default_project(session, user.id)
        members = await get_team_members(session, project.id)

    lines = [
        f"\U0001f465 <b>Команда — \u00ab{project.name}\u00bb</b>",
        f"Участников: {len(members)}",
        "",
    ]
    for m in members:
        role_label = ROLE_LABELS.get(m["role"], m["role"])
        name = m["full_name"]
        uname = f" (@{m['username']})" if m["username"] else ""
        lines.append(f"{role_label} {name}{uname}")

    buttons = [
        [InlineKeyboardButton(text="\u2795 Добавить участника", callback_data="team:add")],
    ]

    await message.answer(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
    )


class TeamAdd(StatesGroup):
    username = State()


@router.callback_query(F.data == "team:add")
async def cb_team_add(callback: CallbackQuery, state: FSMContext):
    await state.set_state(TeamAdd.username)
    await callback.message.answer(
        "\U0001f464 Введи @username пользователя, которого хочешь добавить:\n\n"
        "<i>Пользователь должен сначала написать /start боту.</i>",
        parse_mode="HTML",
    )
    await callback.answer()


@router.message(TeamAdd.username)
async def fsm_team_add_username(message: Message, state: FSMContext):
    await state.clear()
    username = message.text.strip().lstrip("@")

    if not username:
        await message.answer("\u274c Укажи @username")
        return

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        project = await get_or_create_default_project(session, user.id)

        target = await get_user_by_username(session, username)
        if not target:
            await message.answer(
                f"\u274c Пользователь @{username} не найден.\n"
                f"Он должен сначала написать /start боту."
            )
            return

        success = await add_team_member(session, project.id, target.id)

    if success:
        await message.answer(
            f"\u2705 <b>{target.full_name}</b> (@{username}) добавлен в проект!",
            parse_mode="HTML",
        )
    else:
        await message.answer(f"\u26a0\ufe0f @{username} уже в команде.")


@router.callback_query(F.data.startswith("team_role:"))
async def cb_team_role(callback: CallbackQuery):
    _, member_id, new_role = callback.data.split(":")
    member_id = int(member_id)

    async with async_session() as session:
        await change_member_role(session, member_id, new_role)

    await callback.answer(f"\u2705 Роль изменена на {ROLE_LABELS.get(new_role, new_role)}")


@router.callback_query(F.data.startswith("team_remove:"))
async def cb_team_remove(callback: CallbackQuery):
    member_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        await remove_team_member(session, member_id)

    await callback.answer("\u2705 Участник удалён")
