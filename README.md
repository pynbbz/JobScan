# JobScan — Decoupled Local Web UI for JobSpy

A modern local job-discovery workbench and application tracker powered by [`speedyapply/JobSpy`](https://github.com/speedyapply/JobSpy).

This public repository ships **only the Web UI/UX, a thin anti-corruption adapter, and local setup/update scripts**:
- **No vendored JobSpy code**: `vendor/JobSpy/` is gitignored and cloned fresh from [`speedyapply/JobSpy`](https://github.com/speedyapply/JobSpy) on first launch so every user starts on the latest upstream version.
- **No user data in Git**: All scraped job databases (`data/jobscan.db`), saved searches, tracked applications, notes, proxies, and certificates stay strictly local on your machine and are excluded by `.gitignore`.
- **Update-proof UI**: Runtime introspection and a versioned v1 contract isolate the frontend from upstream JobSpy changes and automatically surface new job boards, parameters, and output fields.

---

## Features

- **Multi-Board Live Streaming**: Scrapes selected boards concurrently (Indeed, LinkedIn, Glassdoor, ZipRecruiter, SEEK/JobStreet, Naukri, HelloWork, Bayt, BDJobs, plus any new boards added upstream) and streams results live via Server-Sent Events with per-board timings and rate-limit/warning diagnostics.
- **Smart Query Workbench**: Boolean query helper chips, 60+ countries with country-board mismatch hints, posted-within filters, job type, remote/easy-apply/full-description/annualize toggles, proxy rotation, and auto-discovered upstream parameters.
- **Instant Client-Side Analysis**: Deduplication across boards, salary range filtering, sorting, Card & Table views, analytics summary bar, Markdown job description rendering, and CSV/JSON/JSONL export.
- **Local Application Tracker & Presets**: Bookmark jobs across `Saved → Applied → Interview → Offer → Rejected` with private notes, save reusable search presets, and reopen archived scrape runs instantaneously.
- **One-Click Portable Backup & Restore**: Click **Backup** in the top bar to download a single `.json` snapshot of your workspace preferences, default proxy settings, saved search presets, tracked jobs/notes, and archived runs — then import it on a new device (`Merge` or `Replace`) to pick up right where you left off.
- **Automatic Upstream Update Check & One-Click Update**: Checks `speedyapply/JobSpy` on launch, displays recent upstream commits, and lets you click **Update & Restart** right inside the Web UI with automated contract verification and rollback protection.

---

## Quick Start

### Prerequisites
- [Git](https://git-scm.com/downloads)
- [uv](https://docs.astral.sh/uv/getting-started/installation/) (Python package & runtime manager — automatically provides Python 3.11+)
- [Node.js](https://nodejs.org/) (v20+ with `npm`)

### Windows (One-Click Clone & Run)

```powershell
git clone https://github.com/pynbbz/JobScan.git
cd JobScan
```

Then **double-click `Launch JobScan.bat`** (or run `.\scripts\start.ps1` in PowerShell).

On first run, this automatically:
1. Clones the latest [`speedyapply/JobSpy`](https://github.com/speedyapply/JobSpy) into `vendor/JobSpy/`.
2. Installs Python backend dependencies (`uv sync`) and frontend dependencies (`npm install`).
3. Builds the Web UI and runs the contract compatibility test suite.
4. Starts the local server on `http://127.0.0.1:8000` and opens it in your default browser.

### Frontend Development Mode (Hot Module Reload)
When customizing the React UI:
```powershell
.\scripts\dev.ps1
```
Starts Vite HMR at `http://localhost:5173` (auto-opens in your browser) alongside the supervised local backend on `http://127.0.0.1:8000`.

### macOS / Linux Setup
```bash
git clone https://github.com/pynbbz/JobScan.git
cd JobScan
git clone https://github.com/speedyapply/JobSpy.git vendor/JobSpy
uv sync --project backend
npm install --prefix frontend && npm run build --prefix frontend
uv run --directory backend uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Then open `http://127.0.0.1:8000` in your browser.

---

## Keeping Upstream JobSpy Updated

1. **Inside the Web UI**: JobScan automatically checks `speedyapply/JobSpy` on launch. When new commits or releases exist, click **Review Changes** or **Update & Restart** from the top banner (or click the **JobSpy** version badge in the top-right bar anytime).
2. **Automatic Safety Net**: Every update runs [`backend/tests/test_jobspy_contract.py`](backend/tests/test_jobspy_contract.py) and **automatically rolls back** to your previous working commit if an upstream change ever breaks contract verification.
3. **CLI Alternative** (also supports pinning or rolling back to any tag/SHA):
   ```powershell
   .\scripts\update-jobspy.ps1
   .\scripts\update-jobspy.ps1 -Ref v1.5.0
   ```

---

## Architecture

```
JobScan/
├── vendor/
│   ├── README.md               # Explains auto-cloned vendor/JobSpy/
│   └── JobSpy/                 # [gitignored] Untouched upstream speedyapply/JobSpy
├── data/                       # [gitignored] Local SQLite DB & update logs (stays on your PC)
├── backend/                    # Thin FastAPI Backend-for-Frontend + Anti-Corruption Layer
│   ├── app/
│   │   ├── schemas.py          # Stable versioned v1 API contract
│   │   ├── storage.py          # Local SQLite persistence
│   │   ├── search_manager.py   # Concurrent per-board execution + SSE live streaming
│   │   └── jobspy_adapter/     # ONLY layer importing `jobspy` (introspection, normalizer, runner, updater)
│   └── tests/
│       └── test_jobspy_contract.py
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind CSS v4 Web UI
├── scripts/
│   ├── setup.ps1               # First-time bootstrapper for fresh clones
│   ├── start.ps1               # Local launcher + auto-browser open + supervised restart
│   ├── dev.ps1                 # Frontend HMR dev mode + supervised backend
│   ├── update-jobspy.ps1       # Safe upstream updater with auto-rollback & capability diff
│   └── check-compatibility.ps1 # Runs contract tests + prints introspected capabilities
└── Launch JobScan.bat          # Windows double-click launcher
```

---

## Privacy & Local Data

- JobScan binds strictly to `127.0.0.1` on your local computer and uses your normal internet connection solely to scrape job boards you select and check GitHub for JobSpy updates.
- Your scraped job history, saved query presets, tracked jobs, notes, and any optional proxy settings are stored exclusively in local `data/jobscan.db` (excluded from Git via `.gitignore`).
- Portable backup files (`jobscan-backup-*.json`) are also excluded by `.gitignore` — store exported backups privately if they contain proxy credentials or personal notes.
- Never commit `.env` files, proxy lists, CA certificates (`*.pem`/`*.crt`), or `data/` to a public repository — all of these are pre-configured in `.gitignore`.

---

## Credits

Powered by [`speedyapply/JobSpy`](https://github.com/speedyapply/JobSpy) (MIT License). All scraping functionality is provided directly by the upstream JobSpy project.
