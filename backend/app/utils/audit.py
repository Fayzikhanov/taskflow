"""Utility for logging audit actions."""


async def log_action(
    session,
    workspace_id: int,
    user_id: int,
    action: str,
    target_user_id: int | None = None,
    project_id: int | None = None,
    details: str | None = None,
):
    from app.models.audit_log import AuditLog

    log = AuditLog(
        workspace_id=workspace_id,
        user_id=user_id,
        action=action,
        target_user_id=target_user_id,
        project_id=project_id,
        details=details,
    )
    session.add(log)
