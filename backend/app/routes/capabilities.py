from __future__ import annotations

from fastapi import APIRouter

from ..jobspy_adapter import get_capabilities
from ..schemas import CapabilitiesResponse

router = APIRouter(prefix="/api/v1", tags=["capabilities"])


@router.get("/capabilities", response_model=CapabilitiesResponse)
def read_capabilities() -> CapabilitiesResponse:
    """
    Returns live runtime capabilities introspected directly from the installed JobSpy package.
    Frontend uses this to render supported boards, countries, job types, and any newly added
    upstream scrape_jobs() parameters without hardcoding them.
    """
    return get_capabilities()
