"""/project — create/switch projects."""
from aiogram import Router, F
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message, CallbackQuery, InlineKeyboardMarkup, InlineKeyboardButton

from app.utils.db import async_session
from app.services.user_service import get_or_create_user
from app.services.project_service import get_user_projects, create_project, get_project_by_group

router = Router()


@router.message(Command("project"))
async def cmd_project(message: Message):
    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )

        # In group — show this group's project info directly
        if message.chat.type in ("group", "supergroup"):
            project = await get_project_by_group(session, message.chat.id)
            if project:
                from sqlalchemy import select, func
                from app.models.task import Task
                from app.models.team import TeamMember

                counts = {}
                for status in ["todo", "in_progress", "review", "done"]:
                    stmt = select(func.count()).where(Task.project_id == project.id, Task.status == status)
                    res = await session.execute(stmt)
                    counts[status] = res.scalar() or 0

                stmt_m = select(func.count()).where(TeamMember.project_id == project.id)
                member_count = (await session.execute(stmt_m)).scalar() or 0

                lines = [
                    f"\U0001f4c1 <b>Проект: {project.name}</b>",
                    f"\U0001f517 Привязан к этой группе",
                    "",
                    f"\U0001f465 Участников: {member_count}",
                    "",
                    f"\U0001f4ec To Do: {counts['todo']}",
                    f"\U0001f528 В работе: {counts['in_progress']}",
                    f"\U0001f440 На проверке: {counts['review']}",
                    f"\u2705 Готово: {counts['done']}",
                ]
                await message.answer("\n".join(lines), parse_mode="HTML")
                return

        projects = await get_user_projects(session, user.id)

    if not projects:
        await message.answer("\u274c У тебя нет проектов. Напиши /start чтобы создать первый.")
        return

    lines = ["\U0001f4c1 <b>Мои проекты:</b>\n"]
    buttons = []
    for p in projects:
        group_icon = " \U0001f4ac" if p.group_chat_id else ""
        lines.append(f"\u2022 <b>{p.name}</b>{group_icon}")
        buttons.append([
            InlineKeyboardButton(text=f"\U0001f4c1 {p.name}", callback_data=f"project_info:{p.id}"),
        ])

    buttons.append([
        InlineKeyboardButton(text="\u2795 Новый проект", callback_data="project:create"),
    ])

    await message.answer(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons),
    )


class ProjectCreate(StatesGroup):
    name = State()


@router.callback_query(F.data == "project:create")
async def cb_project_create(callback: CallbackQuery, state: FSMContext):
    await state.set_state(ProjectCreate.name)
    await callback.message.answer("Введи название нового проекта:")
    await callback.answer()


@router.message(ProjectCreate.name)
async def fsm_project_name(message: Message, state: FSMContext):
    name = message.text.strip()
    if not name or len(name) > 255:
        await message.answer("\u274c Введи название (до 255 символов)")
        return

    await state.clear()

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        project = await create_project(session, name, user.id)

    await message.answer(
        f"\u2705 Проект \u00ab<b>{project.name}</b>\u00bb создан!\n\n"
        f"Добавляй участников: /team",
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("project_info:"))
async def cb_project_info(callback: CallbackQuery):
    project_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        from sqlalchemy import select, func
        from app.models.project import Project
        from app.models.task import Task
        from app.models.team import TeamMember

        stmt = select(Project).where(Project.id == project_id)
        result = await session.execute(stmt)
        project = result.scalar_one_or_none()

        if not project:
            await callback.answer("\u274c Проект не найден")
            return

        # Count tasks by status
        for status in ["todo", "in_progress", "review", "done"]:
            stmt_count = select(func.count()).where(Task.project_id == project_id, Task.status == status)
            res = await session.execute(stmt_count)
            locals()[f"cnt_{status}"] = res.scalar()

        cnt_todo = locals().get("cnt_todo", 0)
        cnt_in_progress = locals().get("cnt_in_progress", 0)
        cnt_review = locals().get("cnt_review", 0)
        cnt_done = locals().get("cnt_done", 0)

        # Count members
        stmt_members = select(func.count()).where(TeamMember.project_id == project_id)
        res_m = await session.execute(stmt_members)
        member_count = res_m.scalar()

    lines = [
        f"\U0001f4c1 <b>{project.name}</b>",
        "",
        f"\U0001f465 Участников: {member_count}",
        "",
        f"\U0001f4ec To Do: {cnt_todo}",
        f"\U0001f528 В работе: {cnt_in_progress}",
        f"\U0001f440 На проверке: {cnt_review}",
        f"\u2705 Готово: {cnt_done}",
    ]

    await callback.message.edit_text(
        "\n".join(lines),
        parse_mode="HTML",
    )
    await callback.answer()
