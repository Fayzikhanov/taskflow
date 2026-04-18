"""REST API for projects and team."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.db import async_session
from app.models.project import Project
from app.models.task import Task
from app.models.user import User
from app.models.team import TeamMember

router = APIRouter(prefix="/api", tags=["projects"])


async def _expand_visible_projects(session: AsyncSession, user_id: int) -> list[Project]:
    """Return all projects visible to user.

    Workspace owner/admin sees ALL projects in their workspaces.
    Others see: direct membership + descendants where admin/owner.
    """
    from app.models.workspace_member import WorkspaceMember

    # Check if user is workspace owner/admin in any workspace
    ws_admin_stmt = select(WorkspaceMember.workspace_id).where(
        WorkspaceMember.user_id == user_id,
        WorkspaceMember.role.in_(("owner", "admin")),
    )
    ws_admin_ids = (await session.execute(ws_admin_stmt)).scalars().all()

    if ws_admin_ids:
        # Fetch ALL projects from those workspaces
        all_ws_stmt = select(Project).where(
            Project.workspace_id.in_(ws_admin_ids),
            Project.is_archived == False,
        )
        ws_projects = list((await session.execute(all_ws_stmt)).scalars().all())
        ws_project_ids = {p.id for p in ws_projects}

        # Also add any direct memberships from other workspaces
        other_stmt = (
            select(Project)
            .join(TeamMember, TeamMember.project_id == Project.id)
            .where(
                TeamMember.user_id == user_id,
                Project.is_archived == False,
                ~Project.id.in_(ws_project_ids) if ws_project_ids else True,
            )
        )
        other_projects = list((await session.execute(other_stmt)).scalars().all())
        return ws_projects + other_projects

    # Not workspace admin — use tree expansion
    stmt = (
        select(Project, TeamMember.role)
        .join(TeamMember, TeamMember.project_id == Project.id)
        .where(TeamMember.user_id == user_id, Project.is_archived == False)
    )
    direct_rows = (await session.execute(stmt)).all()
    direct_projects = [p for p, _ in direct_rows]
    visible_ids = {p.id for p in direct_projects}
    admin_project_ids = [p.id for p, role in direct_rows if role in ("owner", "admin")]

    all_descendants = []
    if admin_project_ids:
        to_visit = list(admin_project_ids)
        descendant_ids: set[int] = set()
        while to_visit:
            batch = to_visit
            to_visit = []
            children_stmt = select(Project).where(
                Project.parent_id.in_(batch),
                Project.is_archived == False,
            )
            children = (await session.execute(children_stmt)).scalars().all()
            for child in children:
                if child.id not in descendant_ids and child.id not in visible_ids:
                    descendant_ids.add(child.id)
                    all_descendants.append(child)
                    to_visit.append(child.id)

    return direct_projects + all_descendants


@router.get("/projects")
async def list_projects(telegram_id: int):
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"projects": []}

        projects = await _expand_visible_projects(session, user.id)
        if not projects:
            return {"projects": []}

        project_ids = [p.id for p in projects]

        # Batch: task counts per project (replaces 3*N queries with 1)
        task_stats = {}
        stmt_tasks = (
            select(
                Task.project_id,
                func.count().label("task_count"),
                func.count().filter(
                    Task.status == "done",
                ).label("done_count"),
            )
            .where(
                Task.project_id.in_(project_ids),
                Task.deleted_at.is_(None),
                Task.archived_at.is_(None),
            )
            .group_by(Task.project_id)
        )
        for row in (await session.execute(stmt_tasks)).all():
            task_stats[row[0]] = {
                "task_count": row[1] or 0,
                "done_count": row[2] or 0,
            }

        # Batch: member counts per project (replaces N queries with 1)
        member_counts = {}
        stmt_members = (
            select(TeamMember.project_id, func.count())
            .where(TeamMember.project_id.in_(project_ids))
            .group_by(TeamMember.project_id)
        )
        for row in (await session.execute(stmt_members)).all():
            member_counts[row[0]] = row[1]

        # Batch: owner names (replaces N queries with 1)
        owner_ids = list(set(p.owner_id for p in projects if p.owner_id))
        owner_names = {}
        if owner_ids:
            owners = (await session.execute(
                select(User).where(User.id.in_(owner_ids))
            )).scalars().all()
            owner_names = {u.id: u.full_name.split(" ")[0] for u in owners}

        # Build response
        items = []
        for p in sorted(projects, key=lambda x: x.id):
            stats = task_stats.get(p.id, {"task_count": 0, "done_count": 0})
            items.append({
                "id": p.id,
                "name": p.name,
                "color": p.color,
                "parent_id": p.parent_id,
                "task_count": stats["task_count"],
                "done_count": stats["done_count"],
                "member_count": member_counts.get(p.id, 0),
                "group_chat_id": p.group_chat_id,
                "owner_name": owner_names.get(p.owner_id),
                "workspace_id": p.workspace_id,
            })

        return {"projects": items}






class ProjectCreatePayload(BaseModel):
    name: str
    parent_id: int | None = None
    color: str | None = "#6366f1"
    workspace_id: int | None = None


@router.post("/projects")
async def create_project_endpoint(data: ProjectCreatePayload, telegram_id: int):
    """Create a new project, optionally as a sub-project under parent_id."""
    from app.services.project_service import create_project as svc_create
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        from app.models.workspace_member import WorkspaceMember
        # Use explicit workspace_id from request, fallback to first membership
        workspace_id = data.workspace_id
        if not workspace_id:
            ws_stmt = select(WorkspaceMember).where(WorkspaceMember.user_id == user.id).limit(1)
            wsm = (await session.execute(ws_stmt)).scalar_one_or_none()
            workspace_id = wsm.workspace_id if wsm else None

        if data.parent_id:
            parent = (await session.execute(
                select(Project).where(Project.id == data.parent_id)
            )).scalar_one_or_none()
            if not parent:
                raise HTTPException(404, "Parent project not found")
            tm = (await session.execute(
                select(TeamMember).where(
                    TeamMember.project_id == data.parent_id,
                    TeamMember.user_id == user.id,
                )
            )).scalar_one_or_none()
            if not tm or tm.role not in ("owner", "admin"):
                raise HTTPException(403, "Need admin/owner role in parent to create sub-project")

        project = await svc_create(
            session, data.name, user.id,
            workspace_id=workspace_id,
            parent_id=data.parent_id,
            color=data.color or "#6366f1",
        )

        # Audit log
        try:
            from app.utils.audit import log_action
            await log_action(session, workspace_id or 0, user.id, "project_create",
                             project_id=project.id, details=data.name)
            await session.commit()
        except Exception:
            pass

        return {
            "id": project.id,
            "name": project.name,
            "color": project.color,
            "parent_id": project.parent_id,
        }

@router.get("/projects/tree")
async def projects_tree(telegram_id: int):
    """Returns projects as a tree structure based on parent_id."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"tree": []}

        projects = await _expand_visible_projects(session, user.id)
        projects.sort(key=lambda p: p.id)

        if not projects:
            return {"tree": []}

        project_ids = [p.id for p in projects]

        # Batch: task counts per project (replaces N queries with 1)
        task_counts = {}
        stmt_tc = (
            select(Task.project_id, func.count())
            .where(
                Task.project_id.in_(project_ids),
                Task.deleted_at.is_(None),
                Task.archived_at.is_(None),
            )
            .group_by(Task.project_id)
        )
        for row in (await session.execute(stmt_tc)).all():
            task_counts[row[0]] = row[1]

        # Batch: member counts per project (replaces N queries with 1)
        member_counts = {}
        stmt_mc = (
            select(TeamMember.project_id, func.count())
            .where(TeamMember.project_id.in_(project_ids))
            .group_by(TeamMember.project_id)
        )
        for row in (await session.execute(stmt_mc)).all():
            member_counts[row[0]] = row[1]

        project_data = {}
        for p in projects:
            project_data[p.id] = {
                "id": p.id,
                "name": p.name,
                "color": p.color,
                "parent_id": p.parent_id,
                "task_count": task_counts.get(p.id, 0),
                "member_count": member_counts.get(p.id, 0),
                "children": [],
                "workspace_id": p.workspace_id,
            }

        # Build tree
        tree = []
        for pid, pdata in project_data.items():
            parent = pdata["parent_id"]
            if parent and parent in project_data:
                project_data[parent]["children"].append(pdata)
            else:
                tree.append(pdata)

        return {"tree": tree}





async def _get_highest_role(session, user_id: int, workspace_id: int | None = None) -> str:
    """Determine user's highest role in a specific workspace (or across all).

    Returns one of: director, admin, leader, member.
    """
    from app.models.workspace import Workspace
    from app.models.workspace_member import WorkspaceMember

    # Check 1: Is user the workspace owner (Director)?
    ws_owner_q = select(Workspace).where(Workspace.owner_id == user_id)
    if workspace_id:
        ws_owner_q = ws_owner_q.where(Workspace.id == workspace_id)
    ws_owner = (await session.execute(ws_owner_q)).scalar_one_or_none()
    if ws_owner:
        return "director"

    # Check 2: Is user admin in this workspace?
    ws_admin_q = select(WorkspaceMember).where(
        WorkspaceMember.user_id == user_id,
        WorkspaceMember.role.in_(("admin", "owner"))
    )
    if workspace_id:
        ws_admin_q = ws_admin_q.where(WorkspaceMember.workspace_id == workspace_id)
    ws_admin = (await session.execute(ws_admin_q)).scalar_one_or_none()
    if ws_admin:
        return "admin"

    # Check 3: Is user owner of any project in this workspace? (= Leader)
    leader_q = select(TeamMember).where(
        TeamMember.user_id == user_id,
        TeamMember.role == "owner"
    )
    if workspace_id:
        leader_q = leader_q.join(Project, TeamMember.project_id == Project.id).where(
            Project.workspace_id == workspace_id
        )
    leader = (await session.execute(leader_q)).scalar_one_or_none()
    if leader:
        return "leader"

    return "member"


ROLE_LABELS = {
    "director": "Директор",
    "admin": "Админ",
    "leader": "Руководитель",
    "member": "Участник",
}



@router.patch("/workspace/members/{user_id}/role")
async def change_workspace_role(user_id: int, data: dict, telegram_id: int | None = None):
    """Change a user's workspace role (admin/member). Only director can do this."""
    if not telegram_id:
        raise HTTPException(400, "telegram_id required")
    async with async_session() as session:
        from app.models.user import User
        from app.models.workspace_member import WorkspaceMember
        from app.models.workspace import Workspace

        requester = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        if not requester:
            raise HTTPException(404, "User not found")

        # Only director can change workspace roles
        ws = (await session.execute(select(Workspace).where(Workspace.owner_id == requester.id))).scalar_one_or_none()
        if not ws:
            raise HTTPException(403, "Only director can change workspace roles")

        new_role = data.get("role", "member")
        if new_role not in ("admin", "member"):
            raise HTTPException(400, "Role must be admin or member")

        # Can't change own role
        if user_id == requester.id:
            raise HTTPException(400, "Cannot change own role")

        wm = (await session.execute(
            select(WorkspaceMember).where(WorkspaceMember.user_id == user_id, WorkspaceMember.workspace_id == ws.id)
        )).scalar_one_or_none()
        if not wm:
            raise HTTPException(404, "User not in workspace")

        old_role = wm.role
        wm.role = new_role
        from app.utils.audit import log_action
        await log_action(session, ws.id, requester.id, "role_change",
                         target_user_id=user_id, details=f"{old_role} → {new_role}")
        await session.commit()
        return {"ok": True, "role": new_role}

@router.get("/my-highest-role")
async def my_highest_role(telegram_id: int | None = None, workspace_id: int | None = None):
    """Get user's highest role across workspace + projects (4-role system)."""
    if not telegram_id:
        return {"role": "member", "role_label": "Участник"}
    async with async_session() as session:
        from app.models.user import User
        user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        if not user:
            return {"role": "member", "role_label": "Участник"}
        role = await _get_highest_role(session, user.id, workspace_id=workspace_id)
        return {"role": role, "role_label": ROLE_LABELS.get(role, "Участник")}

@router.get("/projects/{project_id}/my-role")
async def my_role(project_id: int, telegram_id: int | None = None):
    """Get current user's effective role in a project (4-role system).

    Workspace-level roles (director, admin) override project-level.
    Project owner = leader. Otherwise member.
    """
    if not telegram_id:
        return {"role": "member", "role_label": "Участник"}
    async with async_session() as session:
        from app.models.user import User
        user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not user:
            return {"role": "member", "role_label": "Участник"}

        # Check workspace-level roles first (they override project)
        highest = await _get_highest_role(session, user.id)
        if highest in ("director", "admin"):
            return {"role": highest, "role_label": ROLE_LABELS.get(highest, highest)}

        # Check project-level role
        tm = (await session.execute(
            select(TeamMember).where(
                TeamMember.user_id == user.id,
                TeamMember.project_id == project_id,
            )
        )).scalar_one_or_none()
        if tm and tm.role == "owner":
            return {"role": "leader", "role_label": "Руководитель"}
        return {"role": "member", "role_label": "Участник"}


@router.get("/projects/{project_id}/stats")
async def project_stats(project_id: int):
    async with async_session() as session:
        stats = {}
        for status in ["todo", "in_progress", "review", "done"]:
            cnt = (await session.execute(
                select(func.count()).where(Task.project_id == project_id, Task.status == status)
            )).scalar() or 0
            stats[status] = cnt

        stats["total"] = sum(stats.values())

        from datetime import datetime
        overdue = (await session.execute(
            select(func.count()).where(
                Task.project_id == project_id,
                Task.status.in_(["todo", "in_progress", "review"]),
                Task.deadline.isnot(None),
                Task.deadline < datetime.utcnow(),
            )
        )).scalar() or 0
        stats["overdue"] = overdue

        return stats


@router.get("/projects/{project_id}/members")
async def project_members(project_id: int):
    async with async_session() as session:
        from app.models.workspace import Workspace
        from app.models.workspace_member import WorkspaceMember

        stmt = (
            select(TeamMember, User)
            .join(User, TeamMember.user_id == User.id)
            .where(TeamMember.project_id == project_id)
            .order_by(TeamMember.role.desc())
        )
        result = await session.execute(stmt)

        # Get workspace owner ids for Director detection
        ws_owner_ids = set()
        ws_owners_stmt = select(Workspace.owner_id)
        for row in (await session.execute(ws_owners_stmt)).all():
            ws_owner_ids.add(row[0])

        # Get workspace admin ids
        ws_admin_stmt = select(WorkspaceMember.user_id).where(WorkspaceMember.role == "admin")
        ws_admin_ids = set((await session.execute(ws_admin_stmt)).scalars().all())

        rows = result.all()

        # Batch: task stats per assignee (replaces 5*N queries with 1)
        from datetime import datetime
        from sqlalchemy import case
        user_ids = [user.id for _, user in rows]
        member_stats = {}
        if user_ids:
            now = datetime.utcnow()
            stmt_stats = (
                select(
                    Task.assignee_id,
                    func.count().label("assigned"),
                    func.count().filter(Task.status == "done").label("completed"),
                    func.count().filter(Task.status == "in_progress").label("in_progress"),
                    func.count().filter(Task.status == "review").label("review"),
                    func.count().filter(
                        Task.status.in_(["todo", "in_progress", "review"]),
                        Task.deadline.isnot(None),
                        Task.deadline < now,
                    ).label("overdue"),
                )
                .where(
                    Task.assignee_id.in_(user_ids),
                    Task.project_id == project_id,
                )
                .group_by(Task.assignee_id)
            )
            for row in (await session.execute(stmt_stats)).all():
                member_stats[row[0]] = {
                    "assigned": row[1] or 0,
                    "completed": row[2] or 0,
                    "in_progress": row[3] or 0,
                    "review": row[4] or 0,
                    "overdue": row[5] or 0,
                }

        members = []
        for tm, user in rows:
            st = member_stats.get(user.id, {"assigned": 0, "completed": 0, "in_progress": 0, "review": 0, "overdue": 0})

            # Determine effective role for display
            if user.id in ws_owner_ids:
                effective_role = "director"
            elif user.id in ws_admin_ids:
                effective_role = "admin"
            elif tm.role == "owner":
                effective_role = "leader"
            else:
                effective_role = "member"

            members.append({
                "id": user.id,
                "telegram_id": user.telegram_id,
                "name": user.full_name,
                "username": user.username,
                "role": tm.role,
                "effective_role": effective_role,
                "is_workspace_owner": user.id in ws_owner_ids,
                "tasks_assigned": st["assigned"],
                "tasks_completed": st["completed"],
                "tasks_in_progress": st["in_progress"],
                "tasks_review": st["review"],
                "tasks_overdue": st["overdue"],
                "avatar_url": user.avatar_url,
            })

        return {"members": members}


class ProjectRoleChange(BaseModel):
    role: str


@router.patch("/projects/{project_id}/members/{user_id}/role")
async def change_project_member_role(project_id: int, user_id: int, data: ProjectRoleChange, telegram_id: int | None = None):
    """Change member role within a project. Only Director/Admin can change roles."""
    async with async_session() as session:
        from app.models.workspace import Workspace

        if not telegram_id:
            raise HTTPException(401, "telegram_id required")

        # Get requester
        requester = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not requester:
            raise HTTPException(404, "User not found")

        # Check requester permissions
        requester_role = await _get_highest_role(session, requester.id)
        if requester_role not in ("director", "admin"):
            # Check if requester is leader (owner) of THIS project
            requester_tm = (await session.execute(
                select(TeamMember).where(TeamMember.project_id == project_id, TeamMember.user_id == requester.id)
            )).scalar_one_or_none()
            if not requester_tm or requester_tm.role != "owner":
                raise HTTPException(403, "No permission to change roles in this project")

        # Can't change the Director's role
        ws = (await session.execute(
            select(Workspace).where(Workspace.owner_id == user_id)
        )).scalar_one_or_none()
        if ws:
            raise HTTPException(403, "Cannot change Director role")

        # Validate role
        if data.role not in ("owner", "member"):
            raise HTTPException(400, "Role must be owner or member")

        target = (await session.execute(
            select(TeamMember).where(TeamMember.project_id == project_id, TeamMember.user_id == user_id)
        )).scalar_one_or_none()
        if not target:
            raise HTTPException(404, "Member not found in project")

        old_role = target.role
        target.role = data.role
        # Get workspace_id from project
        proj = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
        from app.utils.audit import log_action
        await log_action(session, proj.workspace_id if proj else 0, requester.id, "role_change",
                         target_user_id=user_id, project_id=project_id,
                         details=f"{old_role} → {data.role}")
        await session.commit()
        return {"ok": True}


@router.delete("/projects/{project_id}/members/{user_id}")
async def remove_project_member(project_id: int, user_id: int, telegram_id: int | None = None):
    """Remove member from a project. Director/Admin or project leader can remove."""
    async with async_session() as session:
        from app.models.workspace import Workspace

        if not telegram_id:
            raise HTTPException(401, "telegram_id required")

        requester = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not requester:
            raise HTTPException(404, "User not found")

        requester_role = await _get_highest_role(session, requester.id)
        if requester_role not in ("director", "admin"):
            requester_tm = (await session.execute(
                select(TeamMember).where(TeamMember.project_id == project_id, TeamMember.user_id == requester.id)
            )).scalar_one_or_none()
            if not requester_tm or requester_tm.role != "owner":
                raise HTTPException(403, "No permission to remove members from this project")

        # Can't remove the Director
        ws = (await session.execute(
            select(Workspace).where(Workspace.owner_id == user_id)
        )).scalar_one_or_none()
        if ws:
            raise HTTPException(403, "Cannot remove Director from project")

        target = (await session.execute(
            select(TeamMember).where(TeamMember.project_id == project_id, TeamMember.user_id == user_id)
        )).scalar_one_or_none()
        if not target:
            raise HTTPException(404, "Member not found in project")

        # Get workspace_id from project
        proj = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
        from app.utils.audit import log_action
        await log_action(session, proj.workspace_id if proj else 0, requester.id, "member_remove",
                         target_user_id=user_id, project_id=project_id)
        await session.delete(target)
        await session.commit()
        return {"ok": True}


@router.get("/analytics/workspace")
async def workspace_analytics(telegram_id: int, workspace_id: int | None = None):
    """Workspace-wide analytics — all projects summary."""
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {"projects": []}

        from app.models.workspace_member import WorkspaceMember
        from app.models.workspace import Workspace
        from app.models.team import TeamMember
        from datetime import datetime

        ws_stmt = (
            select(Workspace)
            .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
            .where(WorkspaceMember.user_id == user.id)
        )
        workspaces = (await session.execute(ws_stmt)).scalars().all()
        if not workspaces:
            return {"projects": []}

        if workspace_id:
            ws = next((w for w in workspaces if w.id == workspace_id), workspaces[0])
        else:
            ws = workspaces[0]
        now = datetime.utcnow()

        proj_stmt = select(Project).where(Project.workspace_id == ws.id, Project.is_archived == False)
        projects_list = (await session.execute(proj_stmt)).scalars().all()

        proj_ids = [p.id for p in projects_list]

        # Batch: task stats per project (replaces 3*N queries with 1)
        task_data = {}
        if proj_ids:
            stmt_td = (
                select(
                    Task.project_id,
                    func.count().label("total"),
                    func.count().filter(Task.status == "done").label("done"),
                    func.count().filter(
                        Task.status.in_(["todo", "in_progress", "review"]),
                        Task.deadline.isnot(None),
                        Task.deadline < now,
                    ).label("overdue"),
                )
                .where(Task.project_id.in_(proj_ids))
                .group_by(Task.project_id)
            )
            for row in (await session.execute(stmt_td)).all():
                task_data[row[0]] = {"total": row[1] or 0, "done": row[2] or 0, "overdue": row[3] or 0}

        # Batch: member counts per project (replaces N queries with 1)
        member_data = {}
        if proj_ids:
            stmt_md = (
                select(TeamMember.project_id, func.count())
                .where(TeamMember.project_id.in_(proj_ids))
                .group_by(TeamMember.project_id)
            )
            for row in (await session.execute(stmt_md)).all():
                member_data[row[0]] = row[1]

        project_stats = []
        total_all = completed_all = overdue_all = 0

        for p in projects_list:
            td = task_data.get(p.id, {"total": 0, "done": 0, "overdue": 0})
            total = td["total"]
            done = td["done"]
            overdue = td["overdue"]
            member_count = member_data.get(p.id, 0)

            rate = round((done / total * 100) if total > 0 else 0)
            project_stats.append({
                "id": p.id, "name": p.name, "color": p.color, "total": total,
                "completed": done, "overdue": overdue, "rate": rate, "member_count": member_count,
                "status": "green" if rate > 70 else "yellow" if rate >= 40 else "red" if total > 0 else "gray",
            })
            total_all += total; completed_all += done; overdue_all += overdue

        project_stats.sort(key=lambda x: x["rate"], reverse=True)

        attention = []
        overdue_stmt = (
            select(User, func.count(Task.id))
            .join(Task, Task.assignee_id == User.id)
            .join(Project, Task.project_id == Project.id)
            .where(Project.workspace_id == ws.id, Task.status.in_(["todo", "in_progress", "review"]), Task.deadline.isnot(None), Task.deadline < now)
            .group_by(User.id).order_by(func.count(Task.id).desc()).limit(5)
        )
        for u, cnt in (await session.execute(overdue_stmt)).all():
            attention.append({"name": u.full_name, "username": u.username, "overdue_count": cnt})

        return {
            "workspace_name": ws.name, "project_count": len(projects_list),
            "total_tasks": total_all, "completed_tasks": completed_all,
            "overdue_tasks": overdue_all,
            "overall_rate": round((completed_all / total_all * 100) if total_all > 0 else 0),
            "projects": project_stats, "attention": attention,
        }


@router.get("/analytics")
async def analytics(telegram_id: int, project_id: int | None = None, workspace_id: int | None = None):
    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {}

        # If no project, get default
        if not project_id:
            from app.services.project_service import get_or_create_default_project
            project = await get_or_create_default_project(session, user.id)
            project_id = project.id

        # Counts by status — single query with CASE (replaces 4 queries with 1)
        from datetime import datetime, timedelta
        now = datetime.utcnow()
        status_row = (await session.execute(
            select(
                func.count().filter(Task.status == "todo").label("todo"),
                func.count().filter(Task.status == "in_progress").label("in_progress"),
                func.count().filter(Task.status == "review").label("review"),
                func.count().filter(Task.status == "done").label("done"),
                func.count().filter(
                    Task.status.in_(["todo", "in_progress", "review"]),
                    Task.deadline.isnot(None),
                    Task.deadline < now,
                ).label("overdue"),
            ).where(Task.project_id == project_id)
        )).one()
        status_counts = {
            "todo": status_row[0] or 0,
            "in_progress": status_row[1] or 0,
            "review": status_row[2] or 0,
            "done": status_row[3] or 0,
        }
        total = sum(status_counts.values())
        overdue = status_row[4] or 0

        # Team members with stats — batch query (replaces 3*N queries with 1)
        from app.models.team import TeamMember
        stmt_members = (
            select(User)
            .join(TeamMember, TeamMember.user_id == User.id)
            .where(TeamMember.project_id == project_id)
        )
        res_members = await session.execute(stmt_members)
        member_users = res_members.scalars().all()

        # Batch member stats
        member_user_ids = [u.id for u in member_users]
        member_stats_map = {}
        if member_user_ids:
            stmt_ms = (
                select(
                    Task.assignee_id,
                    func.count().label("assigned"),
                    func.count().filter(Task.status == "done").label("completed"),
                    func.count().filter(
                        Task.status.in_(["todo", "in_progress", "review"]),
                        Task.deadline.isnot(None),
                        Task.deadline < now,
                    ).label("overdue"),
                )
                .where(Task.assignee_id.in_(member_user_ids), Task.project_id == project_id)
                .group_by(Task.assignee_id)
            )
            for row in (await session.execute(stmt_ms)).all():
                member_stats_map[row[0]] = {"assigned": row[1] or 0, "completed": row[2] or 0, "overdue": row[3] or 0}

        members_detail = []
        for u in member_users:
            ms = member_stats_map.get(u.id, {"assigned": 0, "completed": 0, "overdue": 0})
            members_detail.append({
                "id": u.id,
                "name": u.full_name,
                "username": u.username,
                "assigned": ms["assigned"],
                "completed": ms["completed"],
                "overdue": ms["overdue"],
                "rate": round((ms["completed"] / ms["assigned"] * 100) if ms["assigned"] > 0 else 0),
            })

        members_detail.sort(key=lambda x: x["rate"], reverse=True)

        return {
            "total": total,
            "completed": status_counts.get("done", 0),
            "in_progress": status_counts.get("in_progress", 0),
            "overdue": overdue,
            "status_counts": status_counts,
            "members": members_detail,
        }


@router.get("/me")
async def get_me(telegram_id: int):
    async with async_session() as session:
        stmt = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt)).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        return {
            "id": user.id,
            "telegram_id": user.telegram_id,
            "username": user.username,
            "full_name": user.full_name,
            "language": user.language,
            "plan": user.plan,
            "avatar_url": user.avatar_url,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "onboarding_completed": user.miniapp_onboarding_completed,
        }


@router.get("/analytics/detailed")
async def analytics_detailed(
    telegram_id: int,
    project_id: int | None = None,
    workspace_id: int | None = None,
    start: str | None = None,
    end: str | None = None,
    assignee_id: int | None = None,
    priority: str | None = None,
):
    """Comprehensive analytics with filters."""
    from datetime import datetime, timedelta, date as date_type

    async with async_session() as session:
        stmt_u = select(User).where(User.telegram_id == telegram_id)
        user = (await session.execute(stmt_u)).scalar_one_or_none()
        if not user:
            return {}

        # Parse date range (default: last 30 days)
        now = datetime.utcnow()
        if start:
            start_dt = datetime.strptime(start, "%Y-%m-%d")
        else:
            start_dt = now - timedelta(days=30)
        if end:
            end_dt = datetime.strptime(end, "%Y-%m-%d").replace(hour=23, minute=59, second=59)
        else:
            end_dt = now.replace(hour=23, minute=59, second=59)

        start_date_str = start_dt.strftime("%Y-%m-%d")
        end_date_str = end_dt.strftime("%Y-%m-%d")

        # Determine which projects to query (including children recursively)
        if project_id:
            # Get this project + all children recursively
            from app.models.project import Project as ProjectModel
            all_projects = (await session.execute(select(ProjectModel))).scalars().all()
            project_ids = [project_id]
            def collect_children(pid):
                for p in all_projects:
                    if p.parent_id == pid and p.id not in project_ids:
                        project_ids.append(p.id)
                        collect_children(p.id)
            collect_children(project_id)
        else:
            projects = await _expand_visible_projects(session, user.id)
            if workspace_id:
                project_ids = [p.id for p in projects if p.workspace_id == workspace_id]
            else:
                project_ids = [p.id for p in projects]

        if not project_ids:
            return {
                "period": {"start": start_date_str, "end": end_date_str},
                "summary": {"total": 0, "completed": 0, "in_progress": 0, "overdue": 0, "todo": 0, "completion_rate": 0},
                "by_priority": {}, "by_member": [], "by_day": [],
                "events_count": 0, "projects_count": 0,
            }

        # Base filter: not deleted, not archived, not recurrence template
        from sqlalchemy import and_, or_, case, extract
        base_filters = [
            Task.project_id.in_(project_ids),
            Task.deleted_at.is_(None),
            Task.archived_at.is_(None),
        ]
        # Date filter: deadline in range OR created_at in range
        date_filter = or_(
            and_(Task.deadline.isnot(None), Task.deadline >= start_dt, Task.deadline <= end_dt),
            and_(Task.created_at >= start_dt, Task.created_at <= end_dt),
        )
        base_filters.append(date_filter)

        if assignee_id:
            base_filters.append(Task.assignee_id == assignee_id)
        if priority:
            base_filters.append(Task.priority == priority)

        # Fetch all matching tasks
        stmt_tasks = select(Task).where(*base_filters)
        tasks = list((await session.execute(stmt_tasks)).scalars().all())

        # Summary
        total = len(tasks)
        completed = sum(1 for t in tasks if t.status == "done" and t.completed_at and t.completed_at >= start_dt and t.completed_at <= end_dt)
        in_progress = sum(1 for t in tasks if t.status == "in_progress")
        overdue = sum(1 for t in tasks if t.deadline and t.deadline < now and t.status != "done")
        todo = sum(1 for t in tasks if t.status == "todo")
        review = sum(1 for t in tasks if t.status == "review")
        completion_rate = round((completed / total * 100) if total > 0 else 0)

        # By priority
        by_priority = {}
        for prio in ["urgent", "high", "medium", "low"]:
            prio_tasks = [t for t in tasks if t.priority == prio]
            if prio_tasks:
                by_priority[prio] = {
                    "total": len(prio_tasks),
                    "completed": sum(1 for t in prio_tasks if t.status == "done" and t.completed_at and t.completed_at >= start_dt and t.completed_at <= end_dt),
                    "overdue": sum(1 for t in prio_tasks if t.deadline and t.deadline < now and t.status != "done"),
                }

        # By member
        from collections import defaultdict
        member_tasks: dict[int, list[Task]] = defaultdict(list)
        for t in tasks:
            if t.assignee_id:
                member_tasks[t.assignee_id].append(t)

        by_member = []
        if member_tasks:
            member_ids = list(member_tasks.keys())
            users_stmt = select(User).where(User.id.in_(member_ids))
            users_map = {u.id: u for u in (await session.execute(users_stmt)).scalars().all()}

            for uid, utasks in member_tasks.items():
                u = users_map.get(uid)
                if not u:
                    continue
                m_completed = [t for t in utasks if t.status == "done" and t.completed_at and t.completed_at >= start_dt and t.completed_at <= end_dt]
                m_overdue = sum(1 for t in utasks if t.deadline and t.deadline < now and t.status != "done")
                m_in_progress = sum(1 for t in utasks if t.status == "in_progress")
                m_total = len(utasks)
                m_rate = round((len(m_completed) / m_total * 100) if m_total > 0 else 0)

                # Average completion days
                completion_days = []
                for t in m_completed:
                    if t.completed_at and t.created_at:
                        days = (t.completed_at - t.created_at).total_seconds() / 86400
                        completion_days.append(days)
                avg_days = round(sum(completion_days) / len(completion_days), 1) if completion_days else 0

                by_member.append({
                    "id": u.id,
                    "name": u.full_name,
                    "avatar_url": u.avatar_url,
                    "total": m_total,
                    "completed": len(m_completed),
                    "overdue": m_overdue,
                    "in_progress": m_in_progress,
                    "completion_rate": m_rate,
                    "avg_completion_days": avg_days,
                })

        by_member.sort(key=lambda x: x["completion_rate"], reverse=True)

        # By day
        by_day = []
        current_day = start_dt.date() if isinstance(start_dt, datetime) else start_dt
        end_day = end_dt.date() if isinstance(end_dt, datetime) else end_dt
        while current_day <= end_day:
            day_created = sum(1 for t in tasks if t.created_at and t.created_at.date() == current_day)
            day_completed = sum(1 for t in tasks if t.status == "done" and t.completed_at and t.completed_at.date() == current_day)
            by_day.append({
                "date": current_day.isoformat(),
                "created": day_created,
                "completed": day_completed,
            })
            current_day += timedelta(days=1)

        # Events count
        from app.models.event import Event as EventModel
        events_count = 0
        try:
            events_stmt = select(func.count()).where(
                EventModel.project_id.in_(project_ids),
                EventModel.start_at >= start_dt,
                EventModel.start_at <= end_dt,
            )
            events_count = (await session.execute(events_stmt)).scalar() or 0
        except Exception:
            pass

        return {
            "period": {"start": start_date_str, "end": end_date_str},
            "summary": {
                "total": total,
                "completed": completed,
                "in_progress": in_progress,
                "overdue": overdue,
                "todo": todo,
                "review": review,
                "completion_rate": completion_rate,
            },
            "by_priority": by_priority,
            "by_member": by_member,
            "by_day": by_day,
            "events_count": events_count,
            "projects_count": len(project_ids),
        }


@router.patch("/me/language")
async def update_language(data: dict, telegram_id: int):
    """Update user's language preference."""
    lang = data.get("language", "ru")
    if lang not in ("ru", "uz", "en"):
        raise HTTPException(400, "Invalid language")

    async with async_session() as session:
        user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        user.language = lang
        await session.commit()

        # Send confirmation via Telegram bot
        try:
            from app.bot.bot import bot as tg_bot
            from app.i18n import t
            lang_names = {"ru": "Русский", "uz": "O'zbek tili", "en": "English"}
            await tg_bot.send_message(
                chat_id=user.telegram_id,
                text=t("start.lang_changed", lang).replace("{lang}", lang_names.get(lang, lang)),
                parse_mode="HTML",
            )
        except Exception:
            pass

        return {"ok": True, "language": lang}


@router.patch("/me/onboarding")
async def complete_onboarding(telegram_id: int):
    """Mark user onboarding as completed."""
    async with async_session() as session:
        user = (await session.execute(
            select(User).where(User.telegram_id == telegram_id)
        )).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")
        user.miniapp_onboarding_completed = True
        await session.commit()
        return {"ok": True}


@router.patch("/projects/{project_id}/parent")
async def change_project_parent(project_id: int, data: dict, telegram_id: int):
    """Move project under another project or to top level. Only director/admin."""
    new_parent_id = data.get("parent_id")  # null = top level

    async with async_session() as session:
        user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        project = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
        if not project:
            raise HTTPException(404, "Project not found")

        # Check permission — director or admin of workspace
        from app.models.workspace_member import WorkspaceMember
        wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == project.workspace_id,
                WorkspaceMember.user_id == user.id,
            )
        )).scalar_one_or_none()

        from app.models.workspace import Workspace
        ws = (await session.execute(select(Workspace).where(Workspace.id == project.workspace_id))).scalar_one_or_none()
        is_director = ws and ws.owner_id == user.id
        is_admin = wm and wm.role in ("owner", "admin")

        if not is_director and not is_admin:
            raise HTTPException(403, "Only director or admin can move projects")

        # Prevent circular reference
        if new_parent_id:
            if new_parent_id == project_id:
                raise HTTPException(400, "Cannot be parent of itself")
            # Check new_parent exists and is in same workspace
            parent = (await session.execute(select(Project).where(Project.id == new_parent_id))).scalar_one_or_none()
            if not parent:
                raise HTTPException(404, "Parent project not found")
            if parent.workspace_id != project.workspace_id:
                raise HTTPException(400, "Parent must be in same workspace")
            # Check no circular: walk up from new_parent to make sure we don't reach project_id
            check_id = new_parent_id
            visited = set()
            while check_id:
                if check_id == project_id:
                    raise HTTPException(400, "Circular reference")
                if check_id in visited:
                    break
                visited.add(check_id)
                p = (await session.execute(select(Project.parent_id).where(Project.id == check_id))).scalar()
                check_id = p

        project.parent_id = new_parent_id
        await session.commit()

        return {"ok": True, "parent_id": new_parent_id}


@router.patch("/projects/{project_id}/workspace")
async def transfer_project_workspace(project_id: int, data: dict, telegram_id: int):
    """Move project to different workspace. Only director/admin of BOTH workspaces."""
    new_workspace_id = data.get("workspace_id")
    if not new_workspace_id:
        raise HTTPException(400, "workspace_id required")

    async with async_session() as session:
        user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        if not user:
            raise HTTPException(404, "User not found")

        project = (await session.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
        if not project:
            raise HTTPException(404, "Project not found")

        from app.models.workspace_member import WorkspaceMember
        from app.models.workspace import Workspace

        # Check permission in current workspace (director/admin)
        current_ws = (await session.execute(select(Workspace).where(Workspace.id == project.workspace_id))).scalar_one_or_none()
        is_current_director = current_ws and current_ws.owner_id == user.id
        current_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == project.workspace_id,
                WorkspaceMember.user_id == user.id,
            )
        )).scalar_one_or_none()
        is_current_admin = current_wm and current_wm.role in ("owner", "admin")
        if not is_current_director and not is_current_admin:
            raise HTTPException(403, "Need director/admin role in current workspace")

        # Check permission in target workspace (director/admin)
        target_ws = (await session.execute(select(Workspace).where(Workspace.id == new_workspace_id))).scalar_one_or_none()
        if not target_ws:
            raise HTTPException(404, "Target workspace not found")
        is_target_director = target_ws.owner_id == user.id
        target_wm = (await session.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == new_workspace_id,
                WorkspaceMember.user_id == user.id,
            )
        )).scalar_one_or_none()
        is_target_admin = target_wm and target_wm.role in ("owner", "admin")
        if not is_target_director and not is_target_admin:
            raise HTTPException(403, "Need director/admin role in target workspace")

        # Move project
        project.workspace_id = new_workspace_id
        project.parent_id = None  # Reset parent

        # Auto-add all project members to new workspace
        team_members_stmt = select(TeamMember).where(TeamMember.project_id == project_id)
        team_members = (await session.execute(team_members_stmt)).scalars().all()
        for tm in team_members:
            existing_wm = (await session.execute(
                select(WorkspaceMember).where(
                    WorkspaceMember.workspace_id == new_workspace_id,
                    WorkspaceMember.user_id == tm.user_id,
                )
            )).scalar_one_or_none()
            if not existing_wm:
                session.add(WorkspaceMember(
                    workspace_id=new_workspace_id,
                    user_id=tm.user_id,
                    role="member",
                ))

        # Also move child projects
        children_stmt = select(Project).where(Project.parent_id == project_id)
        children = (await session.execute(children_stmt)).scalars().all()
        for child in children:
            child.workspace_id = new_workspace_id

        await session.commit()
        return {"ok": True}
