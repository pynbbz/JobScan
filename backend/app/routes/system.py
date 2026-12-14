from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..jobspy_adapter import get_system_status, trigger_update_and_restart
from ..schemas import JobSpySystemStatus, UpdateActionRequest, UpdateActionResponse

router = APIRouter(prefix="/api/v1/system", tags=["system"])


@router.get("/status", response_model=JobSpySystemStatus)
async def read_system_status(
    check_remote: bool = Query(default=False),
) -> JobSpySystemStatus:
    """
    Inspects the local JobSpy installation, vendor Git commit, contract compatibility health,
    and optionally checks GitHub (speedyapply/JobSpy) for newer upstream commits/releases.
    """
    return await get_system_status(check_remote=check_remote)


@router.post("/update", response_model=UpdateActionResponse)
def update_jobspy(payload: UpdateActionRequest | None = None) -> UpdateActionResponse:
    """
    Pulls upstream speedyapply/JobSpy updates, syncs dependencies, runs contract tests
    (auto-rolling back if a breaking upstream change fails contract verification), and
    restarts the backend cleanly when running under the JobScan launcher.
    """
    try:
        return trigger_update_and_restart(ref=payload.ref if payload else None)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Update trigger failed: {exc}") from None
