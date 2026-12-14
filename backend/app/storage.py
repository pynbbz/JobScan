from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .schemas import (
    BackupImportSummary,
    JobScanBackup,
    NormalizedJob,
    PipelineStatus,
    SavedSearch,
    SavedSearchCreate,
    SearchRequest,
    SearchRunDetail,
    SearchRunSummary,
    SiteExecutionStatus,
    TrackedJob,
    TrackedJobPatch,
    TrackedJobUpsert,
    UserPreferences,
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def default_db_path() -> Path:
    root = Path(__file__).resolve().parents[2]
    data_dir = root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "jobscan.db"


class LocalStore:
    """Thread-safe local SQLite store for search runs, saved presets, and tracked jobs."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or default_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS search_runs (
                    run_id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    completed_at TEXT,
                    status TEXT NOT NULL,
                    request_json TEXT NOT NULL,
                    site_statuses_json TEXT NOT NULL,
                    total_jobs INTEGER NOT NULL DEFAULT 0,
                    unique_jobs_count INTEGER NOT NULL DEFAULT 0,
                    columns_returned_json TEXT NOT NULL DEFAULT '[]',
                    extra_columns_json TEXT NOT NULL DEFAULT '[]',
                    jobspy_version TEXT NOT NULL DEFAULT '',
                    jobs_json TEXT NOT NULL DEFAULT '[]'
                );

                CREATE INDEX IF NOT EXISTS idx_search_runs_created_at
                    ON search_runs (created_at DESC);

                CREATE TABLE IF NOT EXISTS saved_searches (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    request_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS tracked_jobs (
                    uid TEXT PRIMARY KEY,
                    pipeline_status TEXT NOT NULL DEFAULT 'saved',
                    notes TEXT NOT NULL DEFAULT '',
                    saved_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    job_json TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_tracked_jobs_updated_at
                    ON tracked_jobs (updated_at DESC);

                CREATE TABLE IF NOT EXISTS user_preferences (
                    id TEXT PRIMARY KEY,
                    prefs_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

    # ---------------- Search Runs ----------------

    def save_search_run(self, detail: SearchRunDetail) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO search_runs (
                    run_id, created_at, completed_at, status,
                    request_json, site_statuses_json, total_jobs,
                    unique_jobs_count, columns_returned_json, extra_columns_json,
                    jobspy_version, jobs_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id) DO UPDATE SET
                    completed_at = excluded.completed_at,
                    status = excluded.status,
                    site_statuses_json = excluded.site_statuses_json,
                    total_jobs = excluded.total_jobs,
                    unique_jobs_count = excluded.unique_jobs_count,
                    columns_returned_json = excluded.columns_returned_json,
                    extra_columns_json = excluded.extra_columns_json,
                    jobspy_version = excluded.jobspy_version,
                    jobs_json = excluded.jobs_json
                """,
                (
                    detail.run_id,
                    detail.created_at,
                    detail.completed_at,
                    detail.status,
                    detail.request.model_dump_json(),
                    json.dumps([s.model_dump() for s in detail.site_statuses]),
                    detail.total_jobs,
                    detail.unique_jobs_count,
                    json.dumps(detail.columns_returned),
                    json.dumps(detail.extra_columns_discovered),
                    detail.jobspy_version,
                    json.dumps([j.model_dump() for j in detail.jobs]),
                ),
            )

    def _row_to_summary(self, row: sqlite3.Row) -> SearchRunSummary:
        return SearchRunSummary(
            run_id=row["run_id"],
            created_at=row["created_at"],
            completed_at=row["completed_at"],
            status=row["status"],
            request=SearchRequest.model_validate_json(row["request_json"]),
            site_statuses=[
                SiteExecutionStatus.model_validate(item)
                for item in json.loads(row["site_statuses_json"])
            ],
            total_jobs=row["total_jobs"],
            unique_jobs_count=row["unique_jobs_count"],
            columns_returned=json.loads(row["columns_returned_json"]),
            extra_columns_discovered=json.loads(row["extra_columns_json"]),
            jobspy_version=row["jobspy_version"],
        )

    def list_search_runs(self, limit: int = 30) -> list[SearchRunSummary]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT run_id, created_at, completed_at, status, request_json,
                       site_statuses_json, total_jobs, unique_jobs_count,
                       columns_returned_json, extra_columns_json, jobspy_version
                FROM search_runs
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [self._row_to_summary(r) for r in rows]

    def get_search_run(self, run_id: str) -> SearchRunDetail | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM search_runs WHERE run_id = ?", (run_id,)
            ).fetchone()
            if not row:
                return None
            summary = self._row_to_summary(row)
            jobs_raw = json.loads(row["jobs_json"])
            jobs = [NormalizedJob.model_validate(j) for j in jobs_raw]
            return SearchRunDetail(**summary.model_dump(), jobs=jobs)

    def delete_search_run(self, run_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM search_runs WHERE run_id = ?", (run_id,))
            return cur.rowcount > 0

    # ---------------- Saved Searches ----------------

    def list_saved_searches(self) -> list[SavedSearch]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM saved_searches ORDER BY updated_at DESC"
            ).fetchall()
            return [
                SavedSearch(
                    id=r["id"],
                    name=r["name"],
                    request=SearchRequest.model_validate_json(r["request_json"]),
                    created_at=r["created_at"],
                    updated_at=r["updated_at"],
                )
                for r in rows
            ]

    def create_saved_search(self, payload: SavedSearchCreate) -> SavedSearch:
        now = _now_iso()
        item = SavedSearch(
            id=uuid.uuid4().hex[:12],
            name=payload.name.strip(),
            request=payload.request,
            created_at=now,
            updated_at=now,
        )
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO saved_searches (id, name, request_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    item.id,
                    item.name,
                    item.request.model_dump_json(),
                    item.created_at,
                    item.updated_at,
                ),
            )
        return item

    def delete_saved_search(self, search_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM saved_searches WHERE id = ?", (search_id,))
            return cur.rowcount > 0

    # ---------------- Tracked Jobs ----------------

    def list_tracked_jobs(
        self, pipeline_status: PipelineStatus | None = None
    ) -> list[TrackedJob]:
        with self._lock, self._connect() as conn:
            if pipeline_status:
                rows = conn.execute(
                    """
                    SELECT * FROM tracked_jobs
                    WHERE pipeline_status = ?
                    ORDER BY updated_at DESC
                    """,
                    (pipeline_status,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM tracked_jobs ORDER BY updated_at DESC"
                ).fetchall()

            return [
                TrackedJob(
                    uid=r["uid"],
                    pipeline_status=r["pipeline_status"],
                    notes=r["notes"],
                    saved_at=r["saved_at"],
                    updated_at=r["updated_at"],
                    job=NormalizedJob.model_validate_json(r["job_json"]),
                )
                for r in rows
            ]

    def upsert_tracked_job(self, uid: str, payload: TrackedJobUpsert) -> TrackedJob:
        now = _now_iso()
        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT saved_at FROM tracked_jobs WHERE uid = ?", (uid,)
            ).fetchone()
            saved_at = existing["saved_at"] if existing else now
            conn.execute(
                """
                INSERT INTO tracked_jobs (uid, pipeline_status, notes, saved_at, updated_at, job_json)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(uid) DO UPDATE SET
                    pipeline_status = excluded.pipeline_status,
                    notes = excluded.notes,
                    updated_at = excluded.updated_at,
                    job_json = excluded.job_json
                """,
                (
                    uid,
                    payload.pipeline_status,
                    payload.notes,
                    saved_at,
                    now,
                    payload.job.model_dump_json(),
                ),
            )
            return TrackedJob(
                uid=uid,
                pipeline_status=payload.pipeline_status,
                notes=payload.notes,
                saved_at=saved_at,
                updated_at=now,
                job=payload.job,
            )

    def patch_tracked_job(self, uid: str, patch: TrackedJobPatch) -> TrackedJob | None:
        now = _now_iso()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM tracked_jobs WHERE uid = ?", (uid,)
            ).fetchone()
            if not row:
                return None
            new_status: Any = (
                patch.pipeline_status
                if patch.pipeline_status is not None
                else row["pipeline_status"]
            )
            new_notes = patch.notes if patch.notes is not None else row["notes"]
            conn.execute(
                """
                UPDATE tracked_jobs
                SET pipeline_status = ?, notes = ?, updated_at = ?
                WHERE uid = ?
                """,
                (new_status, new_notes, now, uid),
            )
            return TrackedJob(
                uid=row["uid"],
                pipeline_status=new_status,
                notes=new_notes,
                saved_at=row["saved_at"],
                updated_at=now,
                job=NormalizedJob.model_validate_json(row["job_json"]),
            )

    def delete_tracked_job(self, uid: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM tracked_jobs WHERE uid = ?", (uid,))
            return cur.rowcount > 0

    # ---------------- User Preferences ----------------

    def get_preferences(self) -> UserPreferences:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT prefs_json, updated_at FROM user_preferences WHERE id = 'default'"
            ).fetchone()
            if not row:
                return UserPreferences()
            prefs = UserPreferences.model_validate_json(row["prefs_json"])
            prefs.updated_at = row["updated_at"]
            return prefs

    def save_preferences(self, prefs: UserPreferences) -> UserPreferences:
        now = _now_iso()
        updated = prefs.model_copy(update={"updated_at": now})
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO user_preferences (id, prefs_json, updated_at)
                VALUES ('default', ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    prefs_json = excluded.prefs_json,
                    updated_at = excluded.updated_at
                """,
                (updated.model_dump_json(), now),
            )
        return updated

    # ---------------- Portable Backup & Restore ----------------

    def export_backup(self, include_history: bool = True) -> JobScanBackup:
        with self._lock:
            prefs = self.get_preferences()
            saved_searches = self.list_saved_searches()
            tracked_jobs = self.list_tracked_jobs()
            runs: list[SearchRunDetail] = []
            if include_history:
                summaries = self.list_search_runs(limit=100)
                for s in summaries:
                    detail = self.get_search_run(s.run_id)
                    if detail is not None:
                        runs.append(detail)

        return JobScanBackup(
            exported_at=_now_iso(),
            preferences=prefs,
            saved_searches=saved_searches,
            tracked_jobs=tracked_jobs,
            search_runs=runs,
        )

    def import_backup(
        self, backup: JobScanBackup, mode: str = "merge"
    ) -> BackupImportSummary:
        now = _now_iso()
        restored_prefs = backup.preferences.model_copy(update={"updated_at": now})

        with self._lock, self._connect() as conn:
            if mode == "replace":
                conn.execute("DELETE FROM saved_searches")
                conn.execute("DELETE FROM tracked_jobs")
                conn.execute("DELETE FROM search_runs")

            conn.execute(
                """
                INSERT INTO user_preferences (id, prefs_json, updated_at)
                VALUES ('default', ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    prefs_json = excluded.prefs_json,
                    updated_at = excluded.updated_at
                """,
                (restored_prefs.model_dump_json(), now),
            )

            for item in backup.saved_searches:
                conn.execute(
                    """
                    INSERT INTO saved_searches (id, name, request_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        request_json = excluded.request_json,
                        updated_at = excluded.updated_at
                    """,
                    (
                        item.id,
                        item.name,
                        item.request.model_dump_json(),
                        item.created_at or now,
                        item.updated_at or now,
                    ),
                )

            for t in backup.tracked_jobs:
                conn.execute(
                    """
                    INSERT INTO tracked_jobs (uid, pipeline_status, notes, saved_at, updated_at, job_json)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(uid) DO UPDATE SET
                        pipeline_status = excluded.pipeline_status,
                        notes = excluded.notes,
                        updated_at = excluded.updated_at,
                        job_json = excluded.job_json
                    """,
                    (
                        t.uid,
                        t.pipeline_status,
                        t.notes,
                        t.saved_at or now,
                        t.updated_at or now,
                        t.job.model_dump_json(),
                    ),
                )

            for detail in backup.search_runs:
                conn.execute(
                    """
                    INSERT INTO search_runs (
                        run_id, created_at, completed_at, status,
                        request_json, site_statuses_json, total_jobs,
                        unique_jobs_count, columns_returned_json, extra_columns_json,
                        jobspy_version, jobs_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(run_id) DO UPDATE SET
                        completed_at = excluded.completed_at,
                        status = excluded.status,
                        site_statuses_json = excluded.site_statuses_json,
                        total_jobs = excluded.total_jobs,
                        unique_jobs_count = excluded.unique_jobs_count,
                        columns_returned_json = excluded.columns_returned_json,
                        extra_columns_json = excluded.extra_columns_json,
                        jobspy_version = excluded.jobspy_version,
                        jobs_json = excluded.jobs_json
                    """,
                    (
                        detail.run_id,
                        detail.created_at,
                        detail.completed_at,
                        detail.status,
                        detail.request.model_dump_json(),
                        json.dumps([s.model_dump() for s in detail.site_statuses]),
                        detail.total_jobs,
                        detail.unique_jobs_count,
                        json.dumps(detail.columns_returned),
                        json.dumps(detail.extra_columns_discovered),
                        detail.jobspy_version,
                        json.dumps([j.model_dump() for j in detail.jobs]),
                    ),
                )

        return BackupImportSummary(
            mode="replace" if mode == "replace" else "merge",
            preferences_restored=True,
            saved_searches_imported=len(backup.saved_searches),
            tracked_jobs_imported=len(backup.tracked_jobs),
            search_runs_imported=len(backup.search_runs),
            preferences=restored_prefs,
        )
