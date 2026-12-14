from __future__ import annotations

import json
import os
import subprocess
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from ..schemas import (
    API_CONTRACT_VERSION,
    JobSpySystemStatus,
    LastUpdateResult,
    UpdateActionResponse,
    UpstreamCheckResult,
    UpstreamCommit,
)
from .introspection import get_contract_health, get_jobspy_source, get_jobspy_version

UPSTREAM_REPO = "speedyapply/JobSpy"
BOOT_ID = uuid.uuid4().hex[:12]


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def _vendor_dir() -> Path:
    return _repo_root() / "vendor" / "JobSpy"


def _data_dir() -> Path:
    d = _repo_root() / "data"
    d.mkdir(parents=True, exist_ok=True)
    return d


def is_supervised() -> bool:
    return os.environ.get("JOBSCAN_SUPERVISED", "").strip() == "1"


def _run_git(vendor_path: Path, args: list[str]) -> str | None:
    if not (vendor_path / ".git").exists():
        return None
    try:
        proc = subprocess.run(
            ["git", "-C", str(vendor_path), *args],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if proc.returncode != 0:
            return None
        return proc.stdout.strip()
    except Exception:
        return None


def _read_vendor_git_info() -> dict[str, Any]:
    vendor_path = _vendor_dir()
    if not vendor_path.exists():
        return {"vendor_path": None}

    branch = _run_git(vendor_path, ["rev-parse", "--abbrev-ref", "HEAD"])
    commit = _run_git(vendor_path, ["rev-parse", "HEAD"])
    commit_short = _run_git(vendor_path, ["rev-parse", "--short", "HEAD"])
    commit_date = _run_git(vendor_path, ["log", "-1", "--format=%cI"])
    commit_message = _run_git(vendor_path, ["log", "-1", "--format=%s"])
    porcelain = _run_git(vendor_path, ["status", "--porcelain"])
    dirty = bool(porcelain) if porcelain is not None else None

    return {
        "vendor_path": str(vendor_path),
        "git_branch": branch,
        "git_commit": commit,
        "git_commit_short": commit_short,
        "git_commit_date": commit_date,
        "git_commit_message": commit_message,
        "git_dirty": dirty,
    }


def read_last_update_result() -> LastUpdateResult | None:
    path = _data_dir() / "last_update_result.json"
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
        return LastUpdateResult.model_validate(raw)
    except Exception:
        return None


async def check_upstream_github(local_commit: str | None) -> UpstreamCheckResult:
    now = datetime.now(timezone.utc).isoformat()
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "JobScan-Local-UI",
    }

    try:
        async with httpx.AsyncClient(timeout=8.0, headers=headers) as client:
            commits_resp = await client.get(
                f"https://api.github.com/repos/{UPSTREAM_REPO}/commits",
                params={"sha": "main", "per_page": 8},
            )
            commits_resp.raise_for_status()
            commits_data = commits_resp.json()

            recent: list[UpstreamCommit] = []
            for item in commits_data if isinstance(commits_data, list) else []:
                sha = str(item.get("sha", ""))
                commit_obj = item.get("commit", {}) or {}
                author_obj = commit_obj.get("author", {}) or {}
                msg = str(commit_obj.get("message", "")).splitlines()[0]
                recent.append(
                    UpstreamCommit(
                        sha=sha,
                        short_sha=sha[:7],
                        message=msg,
                        author=author_obj.get("name"),
                        date=author_obj.get("date"),
                        url=item.get("html_url"),
                    )
                )

            latest_sha = recent[0].sha if recent else None
            latest_short = recent[0].short_sha if recent else None

            latest_release_tag: str | None = None
            latest_release_url: str | None = None
            rel_resp = await client.get(
                f"https://api.github.com/repos/{UPSTREAM_REPO}/releases/latest"
            )
            if rel_resp.status_code == 200:
                rel_json = rel_resp.json()
                latest_release_tag = rel_json.get("tag_name")
                latest_release_url = rel_json.get("html_url")

            commits_behind: int | None = None
            update_available = False
            if local_commit and latest_sha:
                if local_commit == latest_sha:
                    commits_behind = 0
                    update_available = False
                else:
                    cmp_resp = await client.get(
                        f"https://api.github.com/repos/{UPSTREAM_REPO}/compare/{local_commit}...main"
                    )
                    if cmp_resp.status_code == 200:
                        cmp_json = cmp_resp.json()
                        ahead = int(cmp_json.get("ahead_by", 0))
                        commits_behind = ahead
                        update_available = ahead > 0
                    else:
                        update_available = True

            return UpstreamCheckResult(
                checked_at=now,
                reachable=True,
                latest_release_tag=latest_release_tag,
                latest_release_url=latest_release_url,
                latest_main_sha=latest_sha,
                latest_main_short_sha=latest_short,
                commits_behind=commits_behind,
                update_available=update_available,
                recent_commits=recent,
            )
    except Exception as exc:
        return UpstreamCheckResult(
            checked_at=now,
            reachable=False,
            error=f"Could not reach GitHub API: {exc}",
        )


async def get_system_status(check_remote: bool = False) -> JobSpySystemStatus:
    version = get_jobspy_version()
    install_mode, module_path = get_jobspy_source()
    git_info = _read_vendor_git_info()
    health = get_contract_health()

    upstream: UpstreamCheckResult | None = None
    if check_remote:
        upstream = await check_upstream_github(git_info.get("git_commit"))

    return JobSpySystemStatus(
        contract_version=API_CONTRACT_VERSION,
        boot_id=BOOT_ID,
        supervised=is_supervised(),
        installed_version=version,
        install_mode=install_mode,
        jobspy_module_path=module_path,
        vendor_path=git_info.get("vendor_path"),
        git_branch=git_info.get("git_branch"),
        git_commit=git_info.get("git_commit"),
        git_commit_short=git_info.get("git_commit_short"),
        git_commit_date=git_info.get("git_commit_date"),
        git_commit_message=git_info.get("git_commit_message"),
        git_dirty=git_info.get("git_dirty"),
        contract_health=health,
        upstream=upstream,
        last_update=read_last_update_result(),
    )


def trigger_update_and_restart(ref: str | None = None) -> UpdateActionResponse:
    """
    Updates upstream vendor/JobSpy and restarts the backend cleanly.

    - In supervised mode (launched via Launch JobScan.bat, scripts/start.ps1, or scripts/dev.ps1):
      writes a sentinel file and exits so the supervisor stops Python cleanly (avoiding Windows
      DLL file locks during `uv sync`), runs `scripts/update-jobspy.ps1 -AutoRollback`, and
      automatically restarts the backend.
    - In unsupervised mode (manual uvicorn): runs `scripts/update-jobspy.ps1 -AutoRollback`
      directly and returns the result.
    """
    vendor_path = _vendor_dir()
    if not (vendor_path / ".git").exists():
        raise ValueError("vendor/JobSpy git repository was not found.")

    porcelain = _run_git(vendor_path, ["status", "--porcelain"])
    if porcelain:
        raise ValueError(
            "vendor/JobSpy has uncommitted local changes. Keep vendor/JobSpy untouched for clean updates."
        )

    clean_ref = (ref or "").strip()
    if clean_ref and not all(c.isalnum() or c in "._-/" for c in clean_ref):
        raise ValueError("Invalid Git ref format.")

    if is_supervised():
        sentinel = _data_dir() / ".restart_for_update"
        sentinel.write_text(
            json.dumps(
                {
                    "ref": clean_ref,
                    "previous_boot_id": BOOT_ID,
                    "requested_at": datetime.now(timezone.utc).isoformat(),
                }
            ),
            encoding="utf-8",
        )

        # Delay exit briefly so FastAPI flushes this HTTP JSON response to the browser first
        def _exit_for_supervisor() -> None:
            os._exit(42)

        timer = threading.Timer(0.45, _exit_for_supervisor)
        timer.daemon = True
        timer.start()

        return UpdateActionResponse(
            mode="supervised_restart",
            started=True,
            previous_boot_id=BOOT_ID,
            message="Restarting backend to pull JobSpy update, sync dependencies, and verify contract tests...",
        )

    # Unsupervised fallback: run update script directly
    script_path = _repo_root() / "scripts" / "update-jobspy.ps1"
    result_path = _data_dir() / "last_update_result.json"
    cmd = [
        "powershell",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(script_path),
        "-AutoRollback",
        "-ResultJson",
        str(result_path),
    ]
    if clean_ref:
        cmd.extend(["-Ref", clean_ref])

    proc = subprocess.run(
        cmd,
        cwd=str(_repo_root()),
        capture_output=True,
        text=True,
        timeout=240,
        check=False,
    )
    last_res = read_last_update_result()
    if last_res is None:
        combined = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        last_res = LastUpdateResult(
            timestamp=datetime.now(timezone.utc).isoformat(),
            success=proc.returncode == 0,
            message="Update finished. Restart the backend process to load updated Python modules."
            if proc.returncode == 0
            else f"Update failed (exit {proc.returncode}).",
            logs=combined[-4000:],
        )

    return UpdateActionResponse(
        mode="in_place",
        started=True,
        previous_boot_id=BOOT_ID,
        message=last_res.message,
        result=last_res,
    )
