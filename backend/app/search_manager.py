from __future__ import annotations

import asyncio
import json
import logging
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any, AsyncIterator

from .jobspy_adapter import (
    get_jobspy_version,
    get_supported_scrape_params,
    scrape_single_site,
)
from .schemas import (
    NormalizedJob,
    SearchRequest,
    SearchRunDetail,
    SearchRunSummary,
    SiteExecutionStatus,
)
from .storage import LocalStore

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ActiveSearchRun:
    def __init__(self, detail: SearchRunDetail) -> None:
        self.detail = detail
        self.cancel_event = threading.Event()
        self.lock = threading.RLock()
        self.subscribers: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue[dict[str, Any] | None]]] = []
        self.finished = False

    def publish(self, event_type: str, payload: dict[str, Any]) -> None:
        msg = {"event": event_type, "data": payload}
        with self.lock:
            for loop, queue in list(self.subscribers):
                try:
                    loop.call_soon_threadsafe(queue.put_nowait, msg)
                except Exception:
                    pass

    def close_subscribers(self) -> None:
        with self.lock:
            self.finished = True
            for loop, queue in list(self.subscribers):
                try:
                    loop.call_soon_threadsafe(queue.put_nowait, None)
                except Exception:
                    pass


class SearchManager:
    """Runs multi-board JobSpy scrapes concurrently and streams per-board updates over SSE."""

    def __init__(self, store: LocalStore) -> None:
        self.store = store
        self._active: dict[str, ActiveSearchRun] = {}
        self._lock = threading.RLock()

    def start_search(self, request: SearchRequest) -> SearchRunSummary:
        # Deduplicate requested sites while keeping order
        sites = list(dict.fromkeys([s.strip().lower() for s in request.sites if s.strip()]))
        if not sites:
            sites = ["indeed", "linkedin"]

        normalized_req = request.model_copy(update={"sites": sites})
        run_id = uuid.uuid4().hex[:12]
        jobspy_version = get_jobspy_version()

        site_statuses = [SiteExecutionStatus(site=s, status="pending") for s in sites]
        detail = SearchRunDetail(
            run_id=run_id,
            created_at=_now_iso(),
            status="running",
            request=normalized_req,
            site_statuses=site_statuses,
            jobspy_version=jobspy_version,
        )

        active = ActiveSearchRun(detail)
        with self._lock:
            self._active[run_id] = active

        # Persist initial running state so history sees it immediately
        self.store.save_search_run(detail)

        worker = threading.Thread(
            target=self._execute_run,
            args=(active,),
            name=f"jobscan-run-{run_id}",
            daemon=True,
        )
        worker.start()

        return SearchRunSummary(**detail.model_dump(exclude={"jobs"}))

    def _execute_run(self, active: ActiveSearchRun) -> None:
        detail = active.detail
        sites = detail.request.sites
        supported_params = set(get_supported_scrape_params().keys())

        all_jobs: list[NormalizedJob] = []
        columns_seen: list[str] = []
        extra_cols_seen: list[str] = []

        status_by_site = {s.site: s for s in detail.site_statuses}

        active.publish(
            "run_started",
            {
                "run_id": detail.run_id,
                "sites": sites,
                "jobspy_version": detail.jobspy_version,
            },
        )

        max_workers = max(1, min(len(sites), 6))
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_map = {}
            for site in sites:
                if active.cancel_event.is_set():
                    status_by_site[site].status = "cancelled"
                    continue
                status_by_site[site].status = "running"
                active.publish("site_started", {"site": site})
                fut = executor.submit(
                    scrape_single_site, detail.request, site, supported_params
                )
                future_map[fut] = site

            for fut in as_completed(future_map):
                site = future_map[fut]
                if active.cancel_event.is_set():
                    status_by_site[site].status = "cancelled"
                    continue

                outcome = fut.result()
                st = status_by_site[site]
                st.duration_ms = outcome.duration_ms
                st.warnings = outcome.warnings
                st.error = outcome.error
                st.jobs_count = len(outcome.jobs)
                st.status = "failed" if (outcome.error and not outcome.jobs) else "completed"

                with active.lock:
                    all_jobs.extend(outcome.jobs)
                    for col in outcome.columns_returned:
                        if col not in columns_seen:
                            columns_seen.append(col)
                    for ecol in outcome.extra_columns_discovered:
                        if ecol not in extra_cols_seen:
                            extra_cols_seen.append(ecol)

                    detail.jobs = list(all_jobs)
                    detail.total_jobs = len(all_jobs)
                    detail.unique_jobs_count = len({j.dedupe_key for j in all_jobs})
                    detail.columns_returned = list(columns_seen)
                    detail.extra_columns_discovered = list(extra_cols_seen)

                active.publish(
                    "site_result",
                    {
                        "site_status": st.model_dump(),
                        "jobs": [j.model_dump() for j in outcome.jobs],
                        "total_jobs": detail.total_jobs,
                        "unique_jobs_count": detail.unique_jobs_count,
                        "extra_columns_discovered": detail.extra_columns_discovered,
                    },
                )

        # Finalize run status
        with active.lock:
            detail.completed_at = _now_iso()
            if active.cancel_event.is_set():
                detail.status = "cancelled"
            else:
                failed_count = sum(1 for s in detail.site_statuses if s.status == "failed")
                if failed_count == len(detail.site_statuses) and detail.total_jobs == 0:
                    detail.status = "failed"
                elif failed_count > 0:
                    detail.status = "partial"
                else:
                    detail.status = "completed"

            # Sort final aggregated list newest-first, keeping undated at the bottom
            detail.jobs.sort(
                key=lambda j: (j.date_posted or "0000-00-00", j.annualized_max or 0.0),
                reverse=True,
            )

        self.store.save_search_run(detail)
        active.publish(
            "run_finished",
            {
                "summary": SearchRunSummary(**detail.model_dump(exclude={"jobs"})).model_dump()
            },
        )
        active.close_subscribers()

        # Keep active reference briefly, then clean up memory (SQLite holds the durable copy)
        def _cleanup() -> None:
            with self._lock:
                self._active.pop(detail.run_id, None)

        timer = threading.Timer(120.0, _cleanup)
        timer.daemon = True
        timer.start()

    def cancel_search(self, run_id: str) -> bool:
        with self._lock:
            active = self._active.get(run_id)
        if not active:
            return False
        active.cancel_event.set()
        active.publish("run_cancelling", {"run_id": run_id})
        return True

    def get_run(self, run_id: str) -> SearchRunDetail | None:
        with self._lock:
            active = self._active.get(run_id)
        if active:
            with active.lock:
                return active.detail.model_copy(deep=True)
        return self.store.get_search_run(run_id)

    async def stream_events(self, run_id: str) -> AsyncIterator[str]:
        """Yields Server-Sent Events formatted lines for a search run."""
        with self._lock:
            active = self._active.get(run_id)

        if not active:
            # Run may already be persisted in SQLite
            saved = self.store.get_search_run(run_id)
            if saved is None:
                yield f"event: error\ndata: {json.dumps({'detail': 'Run not found'})}\n\n"
                return
            yield f"event: snapshot\ndata: {saved.model_dump_json()}\n\n"
            yield (
                f"event: run_finished\ndata: "
                f"{json.dumps({'summary': SearchRunSummary(**saved.model_dump(exclude={'jobs'})).model_dump()})}\n\n"
            )
            return

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

        with active.lock:
            snapshot_json = active.detail.model_dump_json()
            already_finished = active.finished
            if not already_finished:
                active.subscribers.append((loop, queue))

        yield f"event: snapshot\ndata: {snapshot_json}\n\n"
        if already_finished:
            summary = SearchRunSummary(**active.detail.model_dump(exclude={"jobs"}))
            yield f"event: run_finished\ndata: {json.dumps({'summary': summary.model_dump()})}\n\n"
            return

        try:
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                if msg is None:
                    break
                yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
        finally:
            with active.lock:
                active.subscribers = [
                    sub for sub in active.subscribers if sub[1] is not queue
                ]
