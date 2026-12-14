from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from ..schemas import (
    PipelineStatus,
    SavedSearch,
    SavedSearchCreate,
    TrackedJob,
    TrackedJobPatch,
    TrackedJobUpsert,
)

router = APIRouter(prefix="/api/v1", tags=["saved"])


@router.get("/saved-searches", response_model=list[SavedSearch])
def list_saved_searches(request: Request) -> list[SavedSearch]:
    return request.app.state.store.list_saved_searches()


@router.post("/saved-searches", response_model=SavedSearch)
def create_saved_search(payload: SavedSearchCreate, request: Request) -> SavedSearch:
    return request.app.state.store.create_saved_search(payload)


@router.delete("/saved-searches/{search_id}")
def delete_saved_search(search_id: str, request: Request) -> dict[str, bool]:
    deleted = request.app.state.store.delete_saved_search(search_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Saved search not found")
    return {"deleted": True}


@router.get("/tracked-jobs", response_model=list[TrackedJob])
def list_tracked_jobs(
    request: Request,
    pipeline_status: PipelineStatus | None = Query(default=None),
) -> list[TrackedJob]:
    return request.app.state.store.list_tracked_jobs(pipeline_status=pipeline_status)


@router.put("/tracked-jobs/{uid}", response_model=TrackedJob)
def upsert_tracked_job(
    uid: str, payload: TrackedJobUpsert, request: Request
) -> TrackedJob:
    return request.app.state.store.upsert_tracked_job(uid, payload)


@router.patch("/tracked-jobs/{uid}", response_model=TrackedJob)
def patch_tracked_job(
    uid: str, patch: TrackedJobPatch, request: Request
) -> TrackedJob:
    updated = request.app.state.store.patch_tracked_job(uid, patch)
    if not updated:
        raise HTTPException(status_code=404, detail="Tracked job not found")
    return updated


@router.delete("/tracked-jobs/{uid}")
def delete_tracked_job(uid: str, request: Request) -> dict[str, bool]:
    deleted = request.app.state.store.delete_tracked_job(uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Tracked job not found")
    return {"deleted": True}
