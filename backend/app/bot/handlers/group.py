import logging
log = logging.getLogger('taskflow.group')
"""Group chat handler — link groups to projects with workspace selection UI."""
import re
from datetime import datetime, timedelta

from aiogram import Router, F
from aiogram.types import Message, ChatMemberUpdated, InlineKeyboardMarkup, InlineKeyboardButton
from aiogram.filters import ChatMemberUpdatedFilter, MEMBER, ADMINISTRATOR

from app.utils.db import async_session
from app.services.user_service import get_or_create_user, get_user_by_username
from app.services.project_service import get_or_create_default_project, link_group_to_project, get_project_by_group, create_project
from app.services.task_service import create_task
from app.services.notification_service import notify_task_assigned
from app.services.workspace_service import get_user_workspaces, create_workspace, get_or_create_default_workspace
from app.bot.keyboards.inline import task_actions_kb, PRIORITY_EMOJI
from app.i18n import t

router = Router()

PRIORITY_NAMES_KEYS = {
    "low": "priorities.low",
    "medium": "priorities.medium",
    "high": "priorities.high",
    "urgent": "priorities.urgent",
}

PRIORITY_WORDS = {
    "urgent": ["срочно", "urgent", "asap", "горит"],
    "high": ["важно", "high"],
    "low": ["неважно", "low", "потом"],
}


def detect_priority(text):
    lower = text.lower()
    for prio, words in PRIORITY_WORDS.items():
        for w in words:
            if w in lower:
                text = re.sub(re.escape(w), "", text, flags=re.IGNORECASE).strip()
                return prio, text
    return "medium", text


def parse_deadline_simple(text):
    text = text.strip().lower()
    now = datetime.utcnow()
    mapping = {
        "сегодня": now.replace(hour=23, minute=59),
        "завтра": (now + timedelta(days=1)).replace(hour=23, minute=59),
    }
    if text in mapping:
        return mapping[text]
    m = re.match(r"через\s+(\d+)\s+дн", text)
    if m:
        return (now + timedelta(days=int(m.group(1)))).replace(hour=23, minute=59)
    days_ru = {
        "понедельник": 0, "вторник": 1, "среда": 2, "среду": 2, "четверг": 3,
        "пятница": 4, "пятницу": 4, "суббота": 5, "субботу": 5, "воскресенье": 6,
    }
    if text in days_ru:
        target = days_ru[text]
        current = now.weekday()
        diff = (target - current) % 7
        if diff == 0:
            diff = 7
        return (now + timedelta(days=diff)).replace(hour=23, minute=59)
    for fmt in ("%d.%m.%Y", "%d.%m"):
        try:
            d = datetime.strptime(text, fmt)
            if d.year == 1900:
                d = d.replace(year=now.year)
            return d.replace(hour=23, minute=59)
        except ValueError:
            continue
    return None


async def ensure_user_in_project_and_workspace(session, user_id, project):
    """Make sure user is member of project's workspace and the project itself."""
    from app.models.workspace_member import WorkspaceMember
    from app.models.team import TeamMember
    from sqlalchemy import select

    if project.workspace_id:
        stmt = select(WorkspaceMember).where(
            WorkspaceMember.workspace_id == project.workspace_id,
            WorkspaceMember.user_id == user_id,
        )
        if not (await session.execute(stmt)).scalar_one_or_none():
            session.add(WorkspaceMember(workspace_id=project.workspace_id, user_id=user_id, role="member"))

    stmt2 = select(TeamMember).where(
        TeamMember.project_id == project.id,
        TeamMember.user_id == user_id,
    )
    if not (await session.execute(stmt2)).scalar_one_or_none():
        session.add(TeamMember(project_id=project.id, user_id=user_id, role="member"))

    await session.commit()


def _build_project_picker_kb(manageable, group_name, chat_id, lang):
    """Build inline keyboard for choosing/creating a project."""
    buttons = []
    for p in manageable[:8]:
        buttons.append([InlineKeyboardButton(
            text=f"\U0001f4c1 {p.name}",
            callback_data=f"link_grp:{p.id}:{chat_id}",
        )])
    buttons.append([InlineKeyboardButton(
        text=t("group.create_new_project", lang).format(name=group_name),
        callback_data=f"new_grp:{chat_id}",
    )])
    return InlineKeyboardMarkup(inline_keyboard=buttons)


async def _send_project_picker(bot, user_id, chat_id, workspace_id, group_name, lang):
    """Send project picker to user in private chat after workspace is chosen."""
    async with async_session() as session:
        from sqlalchemy import select
        from app.models.project import Project
        from app.models.team import TeamMember
        stmt = (
            select(Project, TeamMember.role)
            .join(TeamMember, TeamMember.project_id == Project.id)
            .where(
                TeamMember.user_id == user_id,
                TeamMember.role.in_(("owner", "admin")),
                Project.is_archived == False,
                Project.group_chat_id.is_(None),
                Project.workspace_id == workspace_id,
            )
            .order_by(Project.id)
        )
        rows = (await session.execute(stmt)).all()
        manageable = [p for p, _ in rows]

    kb = _build_project_picker_kb(manageable, group_name, chat_id, lang)

    text = (
        f"\U0001f44b <b>{t('group.bot_connected', lang)}</b>\n\n"
        f"\U0001f465 {t('group.chat_name', lang).format(name=group_name)}\n\n"
    )
    if manageable:
        text += f"\U0001f447 <b>{t('group.choose_project', lang)}</b>"
    else:
        text += f"\U0001f447 <b>{t('group.create_project_hint', lang)}</b>"

    return text, kb


# ========================
# Bot added to group — workspace selection step
# ========================

@router.my_chat_member(ChatMemberUpdatedFilter(member_status_changed=(MEMBER | ADMINISTRATOR)))
async def bot_added_to_group(event: ChatMemberUpdated):
    log.info(f"bot_added_to_group triggered: chat={event.chat.id} ({event.chat.title}), from={event.from_user.id} ({event.from_user.full_name})")
    if event.chat.type not in ("group", "supergroup"):
        log.info(f"Skipping: chat type is {event.chat.type}")
        return


    async with async_session() as session:
        boss, _ = await get_or_create_user(
            session, event.from_user.id, event.from_user.full_name, event.from_user.username,
        )
        lang = boss.language or "ru"

        # If group already linked — just greet
        existing = await get_project_by_group(session, event.chat.id)
        if existing:
            await event.answer(
                f"\U0001f44b <b>{t('group.already_connected', lang)}</b>\n\n"
                f"\U0001f4c1 {t('group.linked_to', lang).format(name=existing.name)}",
                parse_mode="HTML",
            )
            return

        workspaces = await get_user_workspaces(session, boss.id)

    group_name = event.chat.title or "Team"
    chat_id = event.chat.id

    if len(workspaces) == 0:
        # New user — create default workspace, then treat as 1 workspace
        async with async_session() as session:
            workspace = await get_or_create_default_workspace(session, boss.id)
            workspaces = [workspace]

    if len(workspaces) == 1:
        ws = workspaces[0]
        buttons = [
            [InlineKeyboardButton(
                text=t("group.create_in_workspace", lang).format(ws=ws.name),
                callback_data=f"ws_grp:{ws.id}:{chat_id}:new",
            )],
            [InlineKeyboardButton(
                text=t("group.create_new_company", lang),
                callback_data=f"ws_grp:new:{chat_id}:new",
            )],
        ]
        kb = InlineKeyboardMarkup(inline_keyboard=buttons)
        text = (
            f"\U0001f44b <b>{t('group.bot_connected', lang)}</b>\n\n"
            f"\U0001f465 {t('group.chat_name', lang).format(name=group_name)}\n"
            f"\U0001f451 {t('group.added_by', lang).format(name=boss.full_name)}\n\n"
            f"{t('group.confirm_workspace', lang).format(group=group_name, ws=ws.name)}"
        )
    else:
        # 2+ workspaces — show picker
        buttons = []
        for ws in workspaces[:8]:
            buttons.append([InlineKeyboardButton(
                text=t("group.ws_button", lang).format(name=ws.name),
                callback_data=f"ws_grp:{ws.id}:{chat_id}:pick",
            )])
        buttons.append([InlineKeyboardButton(
            text=t("group.create_new_ws_button", lang),
            callback_data=f"ws_grp:new:{chat_id}:pick",
        )])
        kb = InlineKeyboardMarkup(inline_keyboard=buttons)
        text = (
            f"\U0001f44b <b>{t('group.bot_connected', lang)}</b>\n\n"
            f"\U0001f465 {t('group.chat_name', lang).format(name=group_name)}\n"
            f"\U0001f451 {t('group.added_by', lang).format(name=boss.full_name)}\n\n"
            f"{t('group.choose_workspace', lang).format(group=group_name)}"
        )

    await event.answer(text, parse_mode="HTML", reply_markup=kb)


# ========================
# Workspace selection callback (ws_grp:{ws_id|new}:{chat_id}:{mode})
# ========================

@router.callback_query(F.data.startswith("ws_grp:"))
async def cb_workspace_selected(callback):
    parts = callback.data.split(":")
    ws_part = parts[1]       # workspace id or "new"
    chat_id = int(parts[2])  # group chat id
    # parts[3] = "new" or "pick" (mode, not used further)

    group_name = callback.message.chat.title if callback.message.chat.type in ("group", "supergroup") else None

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, callback.from_user.id, callback.from_user.full_name, callback.from_user.username,
        )
        lang = user.language or "ru"

        if ws_part == "new":
            # Create workspace with group name as default
            # Try to get group name from the original message text or use a fallback
            if not group_name:
                # Extract group name from the message text
                msg_text = callback.message.text or ""
                # Try to parse group name from "Чат: GroupName"
                import re as _re
                m = _re.search(r"(?:Чат|Chat):\s*(.+)", msg_text)
                group_name = m.group(1).strip() if m else "Team"

            workspace = await create_workspace(session, group_name, user.id)
        else:
            ws_id = int(ws_part)
            from app.services.workspace_service import get_workspace_by_id
            workspace = await get_workspace_by_id(session, ws_id)
            if not workspace:
                await callback.answer(t("group.ws_not_found", lang))
                return

    # Now show project picker for the chosen workspace
    # We need the group name for the project picker
    if not group_name:
        msg_text = callback.message.text or ""
        import re as _re
        m = _re.search(r"(?:Чат|Chat):\s*(.+)", msg_text)
        group_name = m.group(1).strip() if m else "Team"

    # Store workspace_id in new_grp callback for project creation
    # Fetch projects for this workspace
    async with async_session() as session:
        from sqlalchemy import select
        from app.models.project import Project
        from app.models.team import TeamMember
        stmt = (
            select(Project, TeamMember.role)
            .join(TeamMember, TeamMember.project_id == Project.id)
            .where(
                TeamMember.user_id == user.id,
                TeamMember.role.in_(("owner", "admin")),
                Project.is_archived == False,
                Project.group_chat_id.is_(None),
                Project.workspace_id == workspace.id,
            )
            .order_by(Project.id)
        )
        rows = (await session.execute(stmt)).all()
        manageable = [p for p, _ in rows]

    buttons = []
    for p in manageable[:8]:
        buttons.append([InlineKeyboardButton(
            text=f"\U0001f4c1 {p.name}",
            callback_data=f"link_grp:{p.id}:{chat_id}",
        )])
    buttons.append([InlineKeyboardButton(
        text=t("group.create_new_project", lang).format(name=group_name),
        callback_data=f"new_grp:{chat_id}:{workspace.id}",
    )])
    kb = InlineKeyboardMarkup(inline_keyboard=buttons)

    text = (
        f"\U0001f44b <b>{t('group.bot_connected', lang)}</b>\n\n"
        f"\U0001f465 {t('group.chat_name', lang).format(name=group_name)}\n\n"
    )
    if manageable:
        text += f"\U0001f447 <b>{t('group.choose_project', lang)}</b>"
    else:
        text += f"\U0001f447 <b>{t('group.create_project_hint', lang)}</b>"

    await callback.message.edit_text(text, parse_mode="HTML", reply_markup=kb)
    await callback.answer()


# ========================
# Link existing project to group
# ========================

@router.callback_query(F.data.startswith("link_grp:"))
async def cb_link_group(callback):
    parts = callback.data.split(":")
    project_id = int(parts[1])
    chat_id = int(parts[2])

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, callback.from_user.id, callback.from_user.full_name, callback.from_user.username,
        )
        lang = user.language or "ru"

        from sqlalchemy import select
        from app.models.project import Project
        from app.models.team import TeamMember
        project = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
        if not project:
            await callback.answer(t("group.project_not_found", lang))
            return

        tm = (await session.execute(
            select(TeamMember).where(TeamMember.project_id == project_id, TeamMember.user_id == user.id)
        )).scalar_one_or_none()
        if not tm or tm.role not in ("owner", "admin"):
            await callback.answer(t("group.no_rights", lang))
            return

        if project.group_chat_id:
            await callback.answer(t("group.already_linked", lang))
            return

        await link_group_to_project(session, project.id, chat_id)

    join_kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(
            text=t("group.join_team", lang),
            callback_data=f"join_team:{project.id}",
        )],
    ])

    await callback.message.edit_text(
        f"\u2705 <b>{t('group.project_linked', lang).format(name=project.name)}</b>\n\n"
        f"\U0001f447 <b>{t('group.all_press_join', lang)}</b>",
        parse_mode="HTML",
        reply_markup=join_kb,
    )
    await callback.answer("\u2705")

    bot_info = await callback.bot.get_me()
    miniapp_url = f"https://t.me/{bot_info.username}/app"
    app_kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t("group.open_app", lang), url=miniapp_url)],
    ])
    await callback.bot.send_message(
        chat_id=chat_id,
        text=t("group.open_app_hint", lang),
        reply_markup=app_kb,
    )


# ========================
# Create new project for this group
# ========================

@router.callback_query(F.data.startswith("new_grp:"))
async def cb_new_project_for_group(callback):
    parts = callback.data.split(":")
    chat_id = int(parts[1])
    # workspace_id may be passed as parts[2] from ws_grp flow
    ws_id_override = int(parts[2]) if len(parts) > 2 else None

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, callback.from_user.id, callback.from_user.full_name, callback.from_user.username,
        )
        lang = user.language or "ru"

        if ws_id_override:
            from app.services.workspace_service import get_workspace_by_id
            workspace = await get_workspace_by_id(session, ws_id_override)
            if not workspace:
                workspace = await get_or_create_default_workspace(session, user.id)
        else:
            workspace = await get_or_create_default_workspace(session, user.id)

        # Try to get group name from the chat or from the message text
        group_name = None
        try:
            chat = await callback.bot.get_chat(chat_id)
            group_name = chat.title
        except Exception:
            pass
        if not group_name:
            msg_text = callback.message.text or ""
            import re as _re
            m = _re.search(r"[«\"](.+?)[»\"]", msg_text)
            group_name = m.group(1) if m else "Team"

        project = await create_project(session, group_name, user.id, workspace.id)
        await link_group_to_project(session, project.id, chat_id)

    join_kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(
            text=t("group.join_team", lang),
            callback_data=f"join_team:{project.id}",
        )],
    ])

    await callback.message.edit_text(
        f"\u2705 <b>{t('group.project_created', lang).format(name=project.name)}</b>\n\n"
        f"\U0001f447 <b>{t('group.all_press_join_short', lang)}</b>",
        parse_mode="HTML",
        reply_markup=join_kb,
    )
    await callback.answer("\u2705")

    bot_info = await callback.bot.get_me()
    miniapp_url = f"https://t.me/{bot_info.username}/app"
    app_kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t("group.open_app", lang), url=miniapp_url)],
    ])
    await callback.bot.send_message(
        chat_id=chat_id,
        text=t("group.open_app_hint", lang),
        reply_markup=app_kb,
    )


# ========================
# Join team button callback
# ========================

@router.callback_query(F.data.startswith("join_team:"))
async def cb_join_team(callback):
    project_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, callback.from_user.id, callback.from_user.full_name, callback.from_user.username,
        )
        lang = user.language or "ru"

        from sqlalchemy import select
        from app.models.project import Project
        project = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()

        if not project:
            await callback.answer(t("group.project_not_found", lang))
            return

        # Check if already member
        from app.models.team import TeamMember
        existing = (await session.execute(
            select(TeamMember).where(TeamMember.user_id == user.id, TeamMember.project_id == project_id)
        )).scalar_one_or_none()
        
        if existing:
            await callback.answer(f"\u2705 {t('group.already_in_team', lang)}")
            return
        
        await ensure_user_in_project_and_workspace(session, user.id, project)

    await callback.answer(f"\u2705 {project.name}")

    # Update message to show who joined (only once per user)
    try:
        current_text = callback.message.text or ""
        user_marker = f"[{callback.from_user.id}]"
        if user_marker not in current_text:
            joined_text = t("group.joined", lang).format(name=callback.from_user.first_name)
            await callback.message.edit_text(
                current_text + f"\n\u2705 {joined_text} {user_marker}",
                parse_mode="HTML",
                reply_markup=callback.message.reply_markup,
            )
    except Exception:
        pass




# ========================
# Task creation via message in group
# ========================

TASK_PATTERN = re.compile(r"^(?:задача|task|таск|vazifa)[:\s]+(.+)", re.IGNORECASE)


# ========================
# Auto-add new chat members to linked project
# ========================

@router.message(F.new_chat_members)
async def on_new_chat_members(message: Message):
    """When someone joins the group chat, auto-add them to linked project."""
    if message.chat.type not in ("group", "supergroup"):
        return

    async with async_session() as session:
        project = await get_project_by_group(session, message.chat.id)
        if not project:
            return

        for new_user in message.new_chat_members:
            if new_user.is_bot:
                continue
            user, _ = await get_or_create_user(
                session, new_user.id, new_user.full_name, new_user.username,
            )
            await ensure_user_in_project_and_workspace(session, user.id, project)


@router.message(F.chat.type.in_({"group", "supergroup"}))
async def group_message(message: Message):
    if not message.text:
        return

    # Auto-add sender to linked project on any activity
    async with async_session() as session:
        project = await get_project_by_group(session, message.chat.id)
        if project and message.from_user and not message.from_user.is_bot:
            user, _ = await get_or_create_user(
                session, message.from_user.id, message.from_user.full_name, message.from_user.username,
            )
            await ensure_user_in_project_and_workspace(session, user.id, project)

    if message.text.strip() == "/start" or message.text.strip().startswith("/start@"):
        async with async_session() as session:
            user, _ = await get_or_create_user(
                session, message.from_user.id, message.from_user.full_name, message.from_user.username,
            )
            lang = user.language or "ru"
        await message.reply(
            f"\u2705 {t('group.added_to_team', lang)}",
            parse_mode="HTML",
        )
        return

    match = TASK_PATTERN.match(message.text.strip())
    if not match:
        return

    raw = match.group(1).strip()
    if not raw:
        return

    priority, raw = detect_priority(raw)

    assignee_match = re.search(r"@(\w+)", raw)
    assignee_username = assignee_match.group(1) if assignee_match else None
    if assignee_username:
        raw = raw.replace(f"@{assignee_username}", "").strip()

    deadline = None
    dl_match = re.search(r"(?:до|until)\s+(.+?)$", raw, re.IGNORECASE)
    if dl_match:
        deadline = parse_deadline_simple(dl_match.group(1))
        raw = raw[:dl_match.start()].strip()

    title = raw.strip()
    if not title:
        return

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session, message.from_user.id, message.from_user.full_name, message.from_user.username,
        )
        lang = user.language or "ru"

        project = await get_project_by_group(session, message.chat.id)
        if not project:
            await message.reply(
                f"\u26a0\ufe0f {t('group.not_linked', lang)}",
                parse_mode="HTML",
            )
            return

        await ensure_user_in_project_and_workspace(session, user.id, project)

        assignee_id = None
        assignee_name = None
        assignee_user = None
        if assignee_username:
            assignee_user = await get_user_by_username(session, assignee_username)
            if assignee_user:
                assignee_id = assignee_user.id
                assignee_name = assignee_user.full_name
                await ensure_user_in_project_and_workspace(session, assignee_user.id, project)

        task = await create_task(
            session,
            project_id=project.id,
            title=title,
            creator_id=user.id,
            assignee_id=assignee_id,
            priority=priority,
            deadline=deadline,
        )

        if assignee_id and assignee_user:
            from app.bot.bot import bot as tg_bot
            await notify_task_assigned(tg_bot, session, task, assignee_user, user)

    prio_icon = PRIORITY_EMOJI.get(priority, "")
    prio_text = t(PRIORITY_NAMES_KEYS.get(priority, "priorities.medium"), lang)
    lines = [
        f"\u2705 <b>{t('group.task_created', lang).format(id=task.id)}</b>",
        "",
        f"\U0001f4cb {title}",
    ]
    if assignee_name:
        lines.append(f"\U0001f464 {t('group.assignee', lang)}: <b>{assignee_name}</b>")
    elif assignee_username:
        lines.append(f"\U0001f464 {t('group.assignee_unreg', lang).format(username=assignee_username)}")
    lines.append(f"{prio_icon} {t('group.priority', lang)}: {prio_text}")
    if deadline:
        lines.append(f"\U0001f4c5 {t('group.deadline', lang)}: {deadline.strftime('%d.%m.%Y %H:%M')}")

    await message.reply(
        "\n".join(lines),
        parse_mode="HTML",
        reply_markup=task_actions_kb(task.id, "todo"),
    )
