from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .jobspy_adapter import BOOT_ID, get_jobspy_version
from .routes import backup, capabilities, saved, search, system
from .schemas import API_CONTRACT_VERSION
from .search_manager import SearchManager
from .storage import LocalStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("jobscan")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Configure jobspy logging cleanly once on startup (no handler races across worker threads)
    jobspy_logger = logging.getLogger("jobspy")
    jobspy_logger.setLevel(logging.WARNING)

    store = LocalStore()
    app.state.store = store
    app.state.search_manager = SearchManager(store)
    logger.info(
        "JobScan API v%s initialized (JobSpy %s)",
        API_CONTRACT_VERSION,
        get_jobspy_version(),
    )
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="JobScan API",
        description="Decoupled Backend-for-Frontend & Anti-Corruption Layer for speedyapply/JobSpy",
        version=API_CONTRACT_VERSION,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(capabilities.router)
    app.include_router(search.router)
    app.include_router(saved.router)
    app.include_router(backup.router)
    app.include_router(system.router)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "boot_id": BOOT_ID,
            "contract_version": API_CONTRACT_VERSION,
            "jobspy_version": get_jobspy_version(),
        }

    # If a production frontend build exists at frontend/dist, serve it cleanly too
    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if frontend_dist.is_dir():
        assets_dir = frontend_dist / "assets"
        if assets_dir.is_dir():
            app.mount(
                "/assets",
                StaticFiles(directory=str(assets_dir)),
                name="frontend-assets",
            )

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str) -> FileResponse:
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API endpoint not found")
            candidate = frontend_dist / full_path
            if full_path and candidate.is_file():
                return FileResponse(str(candidate))
            return FileResponse(str(frontend_dist / "index.html"))

    return app


app = create_app()
