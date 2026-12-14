from __future__ import annotations

import csv
import io
import json
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response, StreamingResponse

from ..schemas import NormalizedJob, SearchRequest, SearchRunDetail, SearchRunSummary

router = APIRouter(prefix="/api/v1/search", tags=["search"])


@router.post("", response_model=SearchRunSummary)
def create_search(payload: SearchRequest, request: Request) -> SearchRunSummary:
    manager = request.app.state.search_manager
    return manager.start_search(payload)


@router.get("", response_model=list[SearchRunSummary])
def list_searches(request: Request, limit: int = Query(default=30, ge=1, le=200)) -> list[SearchRunSummary]:
    store = request.app.state.store
    return store.list_search_runs(limit=limit)


@router.get("/{run_id}", response_model=SearchRunDetail)
def get_search(run_id: str, request: Request) -> SearchRunDetail:
    manager = request.app.state.search_manager
    run = manager.get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Search run not found")
    return run


@router.get("/{run_id}/events")
async def stream_search_events(run_id: str, request: Request) -> StreamingResponse:
    manager = request.app.state.search_manager
    return StreamingResponse(
        manager.stream_events(run_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{run_id}/cancel")
def cancel_search(run_id: str, request: Request) -> dict[str, bool]:
    manager = request.app.state.search_manager
    return {"cancelled": manager.cancel_search(run_id)}


@router.delete("/{run_id}")
def delete_search(run_id: str, request: Request) -> dict[str, bool]:
    store = request.app.state.store
    deleted = store.delete_search_run(run_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Search run not found")
    return {"deleted": True}


def _dedupe_jobs(jobs: list[NormalizedJob]) -> list[NormalizedJob]:
    seen: set[str] = set()
    result: list[NormalizedJob] = []
    for job in jobs:
        if job.dedupe_key in seen:
            continue
        seen.add(job.dedupe_key)
        result.append(job)
    return result


@router.get("/{run_id}/export")
def export_search(
    run_id: str,
    request: Request,
    fmt: Literal["csv", "json", "jsonl"] = Query(default="csv", alias="format"),
    dedupe: bool = Query(default=False),
) -> Response:
    manager = request.app.state.search_manager
    run = manager.get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Search run not found")

    jobs = _dedupe_jobs(run.jobs) if dedupe else run.jobs
    filename_base = f"jobscan-{run_id}"

    if fmt == "json":
        body = json.dumps([j.model_dump() for j in jobs], indent=2, ensure_ascii=False)
        return Response(
            content=body,
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename_base}.json"'},
        )

    if fmt == "jsonl":
        lines = [json.dumps(j.model_dump(), ensure_ascii=False) for j in jobs]
        return Response(
            content="\n".join(lines),
            media_type="application/x-ndjson; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename_base}.jsonl"'},
        )

    # CSV export flattens core fields + dynamically appends any discovered upstream extra_fields
    base_columns = [
        "site",
        "title",
        "company",
        "location",
        "date_posted",
        "job_type",
        "is_remote",
        "work_from_home_type",
        "min_amount",
        "max_amount",
        "currency",
        "interval",
        "salary_source",
        "annualized_min",
        "annualized_max",
        "job_level",
        "job_function",
        "experience_range",
        "skills",
        "emails",
        "job_url",
        "job_url_direct",
        "company_url",
        "company_industry",
        "company_rating",
        "company_reviews_count",
        "company_num_employees",
        "description",
    ]
    extra_keys: list[str] = []
    for job in jobs:
        for key in job.extra_fields:
            if key not in extra_keys and key not in base_columns:
                extra_keys.append(key)

    headers = base_columns + extra_keys
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=headers, extrasaction="ignore")
    writer.writeheader()

    for job in jobs:
        row = job.model_dump(exclude={"extra_fields"})
        row["job_type"] = ", ".join(job.job_type)
        row["skills"] = ", ".join(job.skills)
        row["emails"] = ", ".join(job.emails)
        for key in extra_keys:
            val = job.extra_fields.get(key)
            row[key] = json.dumps(val, ensure_ascii=False) if isinstance(val, (dict, list)) else val
        writer.writerow(row)

    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename_base}.csv"'},
    )
