from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Query, Request
from fastapi.responses import Response

from ..schemas import (
    BackupImportRequest,
    BackupImportSummary,
    UserPreferences,
)

router = APIRouter(prefix="/api/v1", tags=["backup"])


@router.get("/preferences", response_model=UserPreferences)
def read_preferences(request: Request) -> UserPreferences:
    """Returns persisted workspace preferences (theme, default search/proxy setup, view filters)."""
    return request.app.state.store.get_preferences()


@router.put("/preferences", response_model=UserPreferences)
def update_preferences(payload: UserPreferences, request: Request) -> UserPreferences:
    """Persists workspace preferences locally in SQLite so they survive restarts and export in backups."""
    return request.app.state.store.save_preferences(payload)


@router.get("/backup/export")
def export_backup(
    request: Request,
    include_history: bool = Query(default=True),
) -> Response:
    """
    Exports a portable JSON backup of all user data:
    preferences (including default proxies/query setup), saved search presets,
    tracked jobs with notes, and optionally archived search runs.
    """
    backup = request.app.state.store.export_backup(include_history=include_history)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filename = f"jobscan-backup-{stamp}.json"
    return Response(
        content=backup.model_dump_json(indent=2),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/backup/import", response_model=BackupImportSummary)
def import_backup(
    payload: BackupImportRequest, request: Request
) -> BackupImportSummary:
    """
    Restores a previously exported JobScan backup JSON on a new device or fresh install.
    Supports `merge` (upsert alongside existing items) and `replace` (mirror backup 1:1).
    """
    return request.app.state.store.import_backup(payload.backup, mode=payload.mode)
