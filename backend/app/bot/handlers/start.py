"""Bot /start handler — with onboarding, language selection, workspace support."""
from aiogram import Router, F
from aiogram.filters import CommandStart, Command
from aiogram.types import (
    Message,
    CallbackQuery,
    InlineKeyboardMarkup,
    InlineKeyboardButton,
    WebAppInfo,
)

from app.utils.db import async_session
from app.services.user_service import get_or_create_user
from app.services.workspace_service import get_or_create_default_workspace

router = Router()

WEBAPP_URL = "https://fayzikhanovsystems.uz/taskflow/"

# ─── Translations ─────────────────────────────────────────
T = {
    "ru": {
        "choose_language": "🌐 Выберите язык / Tilni tanlang / Choose language",
        "lang_set": "✅ Язык: Русский\n\nПродолжаем! 👇",

        # Onboarding step 1 — what is TaskFlow
        "onboard_1": (
            "📋 <b>Добро пожаловать в TaskFlow!</b>\n\n"
            "TaskFlow — это <b>менеджер задач</b> для команд и компаний.\n\n"
            "Вот что умеет TaskFlow:\n\n"
            "📌 <b>Доска задач</b> — создавайте, назначайте и отслеживайте задачи в стиле Канбан\n\n"
            "📅 <b>Календарь</b> — планируйте встречи, события и дедлайны\n\n"
            "📊 <b>Аналитика</b> — отчёты по продуктивности команды\n\n"
            "🔔 <b>Уведомления</b> — утренний план, вечерние итоги, напоминания о дедлайнах\n\n"
            "📂 <b>Проекты</b> — разбивайте большие задачи на этапы и отслеживайте прогресс\n\n📂 <b>Проекты</b> — разбивайте большие задачи на этапы и отслеживайте прогресс\n\n👥 <b>Команды</b> — управляйте ролями и правами доступа"
        ),
        "onboard_next": "Далее ➡️",

        # Onboarding step 2 — how it works
        "onboard_2": (
            "⚡ <b>Как это работает?</b>\n\n"
            "1️⃣ Вы создаёте <b>компанию</b> (или присоединяетесь)\n\n"
            "2️⃣ Внутри компании — <b>команды</b> (отделы, проекты)\n\n"
            "3️⃣ В каждой команде — <b>задачи</b> с исполнителями и дедлайнами\n\n"
            "4️⃣ Бот присылает <b>отчёты</b> утром и вечером\n\n"
            "5️⃣ Добавьте бота в <b>группу команды</b> — и вся команда в курсе"
        ),

        # Onboarding step 3 — who are you
        "onboard_3": (
            "👤 <b>Расскажите немного о себе</b>\n\n"
            "Это поможет нам сделать TaskFlow удобнее для вас.\n\n"
            "Какая ваша роль?"
        ),
        "role_director": "👔 Руководитель / Директор",
        "role_manager": "📋 Менеджер / Руководитель отдела",
        "role_member": "👤 Участник команды",

        # After role — final
        "onboard_done": (
            "🎉 <b>Отлично, {name}!</b>\n\n"
            "Всё готово. Откройте приложение и начните работу!\n\n"
            "💡 <b>Совет:</b> добавьте бота в групповой чат вашей команды — "
            "так все участники смогут получать уведомления и быть в курсе дел."
        ),
        "open_app": "📋 Открыть TaskFlow",
        "add_to_group": "👥 Добавить в группу",

        # Returning user
        "welcome_back": (
            "👋 <b>С возвращением, {name}!</b>\n\n"
            "Что нового? Откройте приложение чтобы проверить задачи."
        ),

        # Invite
        "joined": "✅ Вы присоединились к «{name}»!\n\nНажмите кнопку чтобы открыть приложение.",
        "already_member": "Вы уже участник «{name}».",
        "invalid_invite": "❌ Неверный код приглашения.",
    },
    "uz": {
        "choose_language": "🌐 Выберите язык / Tilni tanlang / Choose language",
        "lang_set": "✅ Til: O'zbek tili\n\nDavom etamiz! 👇",

        "onboard_1": (
            "📋 <b>TaskFlow'ga xush kelibsiz!</b>\n\n"
            "TaskFlow — jamoalar va kompaniyalar uchun <b>task menejer</b>.\n\n"
            "TaskFlow imkoniyatlari:\n\n"
            "📌 <b>Vazifalar doskasi</b> — Kanban uslubida vazifalarni yarating va kuzating\n\n"
            "📅 <b>Kalendar</b> — uchrashuvlar, tadbirlar va deadlinelarni rejalashtiring\n\n"
            "📊 <b>Analitika</b> — jamoa samaradorligi bo'yicha hisobotlar\n\n"
            "🔔 <b>Bildirishnomalar</b> — ertalabki reja, kechki natijalar, deadline eslatmalari\n\n"
            "📂 <b>Loyihalar</b> — katta vazifalarni kichik qismlarga bo'ling va jarayonni kuzating\n\n👥 <b>Jamoalar</b> — rollar va ruxsatlarni boshqaring"
        ),
        "onboard_next": "Keyingisi ➡️",

        "onboard_2": (
            "⚡ <b>Bu qanday ishlaydi?</b>\n\n"
            "1️⃣ <b>Kompaniya</b> yaratasiz (yoki qo'shilasiz)\n\n"
            "2️⃣ Kompaniya ichida — <b>jamoalar</b> (bo'limlar, loyihalar)\n\n"
            "3️⃣ Har bir jamoada — ijrochilar va muddatlari bilan <b>vazifalar</b>\n\n"
            "4️⃣ Bot ertalab va kechqurun <b>hisobotlar</b> yuboradi\n\n"
            "5️⃣ Botni jamoa <b>guruhiga</b> qo'shing — va barcha xabardor bo'ladi"
        ),

        "onboard_3": (
            "👤 <b>O'zingiz haqingizda aytib bering</b>\n\n"
            "Bu bizga TaskFlow'ni siz uchun qulayroq qilishga yordam beradi.\n\n"
            "Sizning rolingiz qanday?"
        ),
        "role_director": "👔 Rahbar / Direktor",
        "role_manager": "📋 Menejer / Bo'lim boshlig'i",
        "role_member": "👤 Jamoa a'zosi",

        "onboard_done": (
            "🎉 <b>Ajoyib, {name}!</b>\n\n"
            "Hammasi tayyor. Ilovani oching va ishlashni boshlang!\n\n"
            "💡 <b>Maslahat:</b> botni jamoa guruh chatiga qo'shing — "
            "shunda barcha ishtirokchilar bildirishnomalar oladi."
        ),
        "open_app": "📋 TaskFlow ochish",
        "add_to_group": "👥 Guruhga qo'shish",

        "welcome_back": (
            "👋 <b>Qaytganingizdan xursandmiz, {name}!</b>\n\n"
            "Yangiliklar bormi? Vazifalarni tekshirish uchun ilovani oching."
        ),

        "joined": "✅ Siz «{name}»ga qo'shildingiz!\n\nIlovani ochish uchun tugmani bosing.",
        "already_member": "Siz allaqachon «{name}» a'zosisiz.",
        "invalid_invite": "❌ Noto'g'ri taklif kodi.",
    },
    "en": {
        "choose_language": "🌐 Выберите язык / Tilni tanlang / Choose language",
        "lang_set": "✅ Language: English\n\nLet's continue! 👇",

        "onboard_1": (
            "📋 <b>Welcome to TaskFlow!</b>\n\n"
            "TaskFlow is a <b>task manager</b> for teams and companies.\n\n"
            "Here's what TaskFlow can do:\n\n"
            "📌 <b>Task Board</b> — create, assign and track tasks Kanban-style\n\n"
            "📅 <b>Calendar</b> — plan meetings, events and deadlines\n\n"
            "📊 <b>Analytics</b> — team productivity reports\n\n"
            "🔔 <b>Notifications</b> — morning plan, evening summary, deadline reminders\n\n"
            "📂 <b>Projects</b> — break big tasks into stages and track progress\n\n📂 <b>Projects</b> — break big tasks into stages and track progress\n\n👥 <b>Teams</b> — manage roles and access"
        ),
        "onboard_next": "Next ➡️",

        "onboard_2": (
            "⚡ <b>How does it work?</b>\n\n"
            "1️⃣ You create a <b>company</b> (or join one)\n\n"
            "2️⃣ Inside the company — <b>teams</b> (departments, projects)\n\n"
            "3️⃣ Each team has <b>tasks</b> with assignees and deadlines\n\n"
            "4️⃣ The bot sends <b>reports</b> in the morning and evening\n\n"
            "5️⃣ Add the bot to your team <b>group</b> — and everyone stays informed"
        ),

        "onboard_3": (
            "👤 <b>Tell us about yourself</b>\n\n"
            "This helps us make TaskFlow better for you.\n\n"
            "What is your role?"
        ),
        "role_director": "👔 CEO / Director",
        "role_manager": "📋 Manager / Team Lead",
        "role_member": "👤 Team Member",

        "onboard_done": (
            "🎉 <b>Great, {name}!</b>\n\n"
            "All set. Open the app and start working!\n\n"
            "💡 <b>Tip:</b> add the bot to your team group chat — "
            "so all members can receive notifications and stay up to date."
        ),
        "open_app": "📋 Open TaskFlow",
        "add_to_group": "👥 Add to group",

        "welcome_back": (
            "👋 <b>Welcome back, {name}!</b>\n\n"
            "What's new? Open the app to check your tasks."
        ),

        "joined": "✅ You joined «{name}»!\n\nPress the button to open the app.",
        "already_member": "You're already a member of «{name}».",
        "invalid_invite": "❌ Invalid invite code.",
    },
}

LANG_BUTTONS = InlineKeyboardMarkup(inline_keyboard=[
    [InlineKeyboardButton(text="O'zbek tili 🇺🇿", callback_data="lang:uz")],
    [InlineKeyboardButton(text="Русский язык 🇷🇺", callback_data="lang:ru")],
    [InlineKeyboardButton(text="English 🇬🇧", callback_data="lang:en")],
])


def _t(lang: str, key: str, **kwargs) -> str:
    text = T.get(lang, T["ru"]).get(key, T["ru"].get(key, ""))
    if kwargs:
        text = text.format(**kwargs)
    return text


async def _welcome_kb(bot_username: str, lang: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(
            text=_t(lang, "open_app"),
            web_app=WebAppInfo(url=WEBAPP_URL),
        )],
        [InlineKeyboardButton(
            text=_t(lang, "add_to_group"),
            url=f"https://t.me/{bot_username}?startgroup&admin=change_info+post_messages+edit_messages+delete_messages+invite_users+pin_messages+manage_topics",
        )],
    ])


# ─── /start ───────────────────────────────────────────────

@router.message(CommandStart())
async def cmd_start(message: Message):
    args = message.text.split(maxsplit=1)
    invite_code = None
    if len(args) > 1 and args[1].startswith("join_"):
        invite_code = args[1].replace("join_", "")

    async with async_session() as session:
        user, is_new = await get_or_create_user(
            session,
            telegram_id=message.from_user.id,
            full_name=message.from_user.full_name,
            username=message.from_user.username,
        )
        lang = user.language or "ru"

        # Handle invite link
        if invite_code:
            from app.services.workspace_service import get_workspace_by_invite, join_workspace
            ws = await get_workspace_by_invite(session, invite_code)
            if ws:
                joined = await join_workspace(session, ws.id, user.id)
                if joined:
                    if not user.onboarding_completed:
                        # User hasn't completed onboarding — start it
                        await message.answer(_t(lang, "choose_language"), reply_markup=LANG_BUTTONS)
                        return
                    # Show project picker if workspace has projects
                    await _show_project_picker(message, session, ws, user, lang)
                    return
                else:
                    await message.answer(_t(lang, "already_member", name=ws.name))
            else:
                await message.answer(_t(lang, "invalid_invite"))

        # User hasn't completed onboarding — start it
        if not user.onboarding_completed:
            await message.answer(_t(lang, "choose_language"), reply_markup=LANG_BUTTONS)
            return

        # Returning user
        from app.services.workspace_service import get_user_workspaces
        workspaces = await get_user_workspaces(session, user.id)
        if not workspaces:
            await get_or_create_default_workspace(session, user.id)

    bot_info = await message.bot.get_me()
    kb = await _welcome_kb(bot_info.username, lang)
    await message.answer(_t(lang, "welcome_back", name=message.from_user.first_name), parse_mode="HTML", reply_markup=kb)


# ─── Language selection → Onboarding step 1 ───────────────

@router.callback_query(F.data.startswith("lang:"))
async def on_language_selected(callback: CallbackQuery):
    lang = callback.data.split(":")[1]
    if lang not in T:
        lang = "ru"

    async with async_session() as session:
        user, _ = await get_or_create_user(
            session,
            telegram_id=callback.from_user.id,
            full_name=callback.from_user.full_name,
            username=callback.from_user.username,
        )
        user.language = lang
        await session.commit()

        from app.services.workspace_service import get_user_workspaces
        workspaces = await get_user_workspaces(session, user.id)
        if not workspaces:
            await get_or_create_default_workspace(session, user.id)

    # If user already completed onboarding (returning user changing lang)
    if user.onboarding_completed:
        bot_info = await callback.bot.get_me()
        kb = await _welcome_kb(bot_info.username, lang)
        await callback.message.edit_text(
            _t(lang, "welcome_back", name=callback.from_user.first_name),
            parse_mode="HTML", reply_markup=kb,
        )
        await callback.answer(_t(lang, "lang_set"))
        return

    # New user — show onboarding step 1
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=_t(lang, "onboard_next"), callback_data="onboard:2")],
    ])
    await callback.message.edit_text(_t(lang, "onboard_1"), parse_mode="HTML", reply_markup=kb)
    await callback.answer(_t(lang, "lang_set"))


# ─── Onboarding step 2 ───────────────────────────────────

@router.callback_query(F.data == "onboard:2")
async def onboard_step2(callback: CallbackQuery):
    async with async_session() as session:
        user, _ = await get_or_create_user(session, telegram_id=callback.from_user.id,
                                            full_name=callback.from_user.full_name, username=callback.from_user.username)
        lang = user.language or "ru"

    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=_t(lang, "onboard_next"), callback_data="onboard:3")],
    ])
    await callback.message.edit_text(_t(lang, "onboard_2"), parse_mode="HTML", reply_markup=kb)
    await callback.answer()


# ─── Onboarding step 3 — role question ───────────────────

@router.callback_query(F.data == "onboard:3")
async def onboard_step3(callback: CallbackQuery):
    async with async_session() as session:
        user, _ = await get_or_create_user(session, telegram_id=callback.from_user.id,
                                            full_name=callback.from_user.full_name, username=callback.from_user.username)
        lang = user.language or "ru"

    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=_t(lang, "role_director"), callback_data="role:director")],
        [InlineKeyboardButton(text=_t(lang, "role_manager"), callback_data="role:manager")],
        [InlineKeyboardButton(text=_t(lang, "role_member"), callback_data="role:member")],
    ])
    await callback.message.edit_text(_t(lang, "onboard_3"), parse_mode="HTML", reply_markup=kb)
    await callback.answer()


# ─── Role selection → Final ──────────────────────────────

@router.callback_query(F.data.startswith("role:"))
async def on_role_selected(callback: CallbackQuery):
    role_type = callback.data.split(":")[1]

    async with async_session() as session:
        user, _ = await get_or_create_user(session, telegram_id=callback.from_user.id,
                                            full_name=callback.from_user.full_name, username=callback.from_user.username)
        user.user_role_type = role_type
        user.onboarding_completed = True
        await session.commit()
        lang = user.language or "ru"

    bot_info = await callback.bot.get_me()
    kb = await _welcome_kb(bot_info.username, lang)
    await callback.message.edit_text(
        _t(lang, "onboard_done", name=callback.from_user.first_name),
        parse_mode="HTML", reply_markup=kb,
    )
    await callback.answer()


# ─── /lang command ────────────────────────────────────────

@router.message(Command("lang"))
async def cmd_lang(message: Message):
    await message.answer(T["ru"]["choose_language"], reply_markup=LANG_BUTTONS)


# ─── Project picker after invite join ────────────────────

async def _show_project_picker(message, session, ws, user, lang: str):
    """Show project picker with toggle buttons after joining workspace."""
    from sqlalchemy import select
    from app.models.project import Project

    projects_stmt = select(Project).where(
        Project.workspace_id == ws.id,
        Project.is_archived == False,
    )
    projects = (await session.execute(projects_stmt)).scalars().all()

    if not projects:
        # No projects — just show welcome with open button
        kb = InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text=_t(lang, "open_app"), web_app=WebAppInfo(url=WEBAPP_URL))],
        ])
        await message.answer(_t(lang, "joined", name=ws.name), parse_mode="HTML", reply_markup=kb)
        return

    # Build project buttons
    buttons = []
    for p in projects:
        buttons.append([InlineKeyboardButton(
            text=f"\u25cb {p.name}",
            callback_data=f"join_proj:{p.id}",
        )])

    # Done button
    buttons.append([InlineKeyboardButton(
        text=_t(lang, "done_open_app"),
        web_app=WebAppInfo(url=WEBAPP_URL),
    )])

    kb = InlineKeyboardMarkup(inline_keyboard=buttons)
    text = _t(lang, "joined", name=ws.name) + "\n\n" + _t(lang, "choose_teams")
    await message.answer(text, parse_mode="HTML", reply_markup=kb)


@router.callback_query(F.data.startswith("join_proj:"))
async def on_join_project(callback: CallbackQuery):
    """Toggle project membership when user clicks project button."""
    project_id = int(callback.data.split(":")[1])

    async with async_session() as session:
        from sqlalchemy import select
        from app.models.project import Project
        from app.models.team import TeamMember

        user, _ = await get_or_create_user(
            session,
            telegram_id=callback.from_user.id,
            full_name=callback.from_user.full_name,
            username=callback.from_user.username,
        )
        lang = user.language or "ru"

        project = (await session.execute(
            select(Project).where(Project.id == project_id)
        )).scalar_one_or_none()
        if not project:
            await callback.answer("Project not found")
            return

        # Check if already a member
        existing = (await session.execute(
            select(TeamMember).where(
                TeamMember.project_id == project_id,
                TeamMember.user_id == user.id,
            )
        )).scalar_one_or_none()

        if existing:
            # Leave project
            await session.delete(existing)
            await session.commit()
            joined = False
        else:
            # Join project
            tm = TeamMember(project_id=project_id, user_id=user.id, role="member")
            session.add(tm)
            await session.commit()
            joined = True

        # Rebuild keyboard with updated states
        from app.models.workspace_member import WorkspaceMember
        ws_stmt = select(WorkspaceMember.workspace_id).where(
            WorkspaceMember.user_id == user.id
        )
        ws_ids = (await session.execute(ws_stmt)).scalars().all()

        # Find workspace from project
        ws_id = project.workspace_id

        projects_stmt = select(Project).where(
            Project.workspace_id == ws_id,
            Project.is_archived == False,
        )
        projects = (await session.execute(projects_stmt)).scalars().all()

        # Get current memberships
        proj_ids = [p.id for p in projects]
        member_stmt = select(TeamMember.project_id).where(
            TeamMember.user_id == user.id,
            TeamMember.project_id.in_(proj_ids),
        )
        joined_ids = set((await session.execute(member_stmt)).scalars().all())

        buttons = []
        for p in projects:
            prefix = "\u2705" if p.id in joined_ids else "\u25cb"
            buttons.append([InlineKeyboardButton(
                text=f"{prefix} {p.name}",
                callback_data=f"join_proj:{p.id}",
            )])
        buttons.append([InlineKeyboardButton(
            text=_t(lang, "done_open_app"),
            web_app=WebAppInfo(url=WEBAPP_URL),
        )])

        kb = InlineKeyboardMarkup(inline_keyboard=buttons)
        try:
            await callback.message.edit_reply_markup(reply_markup=kb)
        except Exception:
            pass

        if joined:
            await callback.answer(_t(lang, "joined_project", name=project.name))
        else:
            await callback.answer(_t(lang, "left_project", name=project.name))
