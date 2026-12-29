from __future__ import annotations

from datetime import date
from pathlib import Path
from unittest.mock import patch

import pandas as pd
from fastapi.testclient import TestClient

from app.jobspy_adapter import (
    build_scrape_kwargs,
    get_capabilities,
    get_contract_health,
    get_supported_scrape_params,
    normalize_dataframe,
    normalize_proxies,
    normalize_proxy,
    scrape_single_site,
)
from app.main import create_app
from app.schemas import NormalizedJob, SearchRequest
from app.storage import LocalStore


def test_jobspy_imports_and_scrape_callable() -> None:
    import jobspy

    assert callable(getattr(jobspy, "scrape_jobs", None))


def test_capabilities_introspection_stable() -> None:
    caps = get_capabilities()
    assert caps.contract_version == "1.0.0"
    assert caps.jobspy_version and caps.jobspy_version != "unknown"
    site_ids = {s.id for s in caps.sites}
    assert "indeed" in site_ids
    assert "linkedin" in site_ids
    assert len(caps.countries) >= 20
    assert len(caps.job_types) >= 4
    assert "site_name" in caps.supported_params
    assert "search_term" in caps.supported_params


def test_contract_health_is_green() -> None:
    health = get_contract_health()
    assert health.healthy is True, f"Contract issues: {health.issues}"
    assert health.scrape_jobs_callable is True
    assert health.detected_sites_count >= 4


def test_build_scrape_kwargs_adapts_across_jobspy_versions() -> None:
    req = SearchRequest(
        sites=["indeed"],
        search_term="staff software engineer",
        location="Austin, TX",
        fetch_description=True,
        extra_params={"future_upstream_flag": True, "unknown_param": "drop_me"},
    )

    # 1. Against currently installed JobSpy
    installed_params = set(get_supported_scrape_params().keys())
    kwargs_now = build_scrape_kwargs(req, "indeed", supported_params=installed_params)
    assert set(kwargs_now.keys()).issubset(installed_params)
    assert kwargs_now["site_name"] == ["indeed"]
    assert "unknown_param" not in kwargs_now

    # 2. Simulated legacy JobSpy 1.1.x (only linkedin_fetch_description exists)
    legacy_params = {"site_name", "search_term", "location", "linkedin_fetch_description"}
    kwargs_legacy = build_scrape_kwargs(req, "indeed", supported_params=legacy_params)
    assert kwargs_legacy["linkedin_fetch_description"] is True
    assert "fetch_description" not in kwargs_legacy

    # 3. Simulated future JobSpy 2.0 (deprecated param removed, new upstream param added)
    future_params = {
        "site_name",
        "search_term",
        "location",
        "fetch_description",
        "future_upstream_flag",
    }
    kwargs_future = build_scrape_kwargs(req, "indeed", supported_params=future_params)
    assert kwargs_future["fetch_description"] is True
    assert "linkedin_fetch_description" not in kwargs_future
    assert kwargs_future["future_upstream_flag"] is True
    assert "unknown_param" not in kwargs_future


def test_normalizer_handles_core_and_future_extra_columns() -> None:
    df = pd.DataFrame(
        [
            {
                "id": "job-123",
                "site": "indeed",
                "job_url": "https://www.indeed.com/viewjob?jk=123",
                "title": "Senior Backend Engineer",
                "company": "Acme Labs",
                "location": "San Francisco, CA, USA",
                "date_posted": date(2026, 12, 10),
                "job_type": "fulltime, contract",
                "interval": "hourly",
                "min_amount": 80.0,
                "max_amount": 100.0,
                "currency": "USD",
                "is_remote": True,
                "skills": "Python, FastAPI, SQL",
                "emails": "recruiting@acme.example",
                "company_rating": float("nan"),
                # Brand-new simulated columns from a future JobSpy release:
                "visa_sponsorship": True,
                "applicant_count": 42,
            }
        ]
    )

    jobs, cols, extra_cols = normalize_dataframe(df, fallback_site="indeed")
    assert len(jobs) == 1
    assert "visa_sponsorship" in cols
    assert extra_cols == ["visa_sponsorship", "applicant_count"]

    job = jobs[0]
    assert job.site == "indeed"
    assert job.date_posted == "2026-12-10"
    assert job.job_type == ["fulltime", "contract"]
    assert job.skills == ["Python", "FastAPI", "SQL"]
    assert job.emails == ["recruiting@acme.example"]
    assert job.company_rating is None
    assert job.annualized_min == 166400.0
    assert job.annualized_max == 208000.0
    assert job.extra_fields == {"visa_sponsorship": True, "applicant_count": 42}


def test_scrape_single_site_extracts_attrs_feedback() -> None:
    mock_df = pd.DataFrame(
        [
            {
                "id": "li-9",
                "site": "linkedin",
                "job_url": "https://www.linkedin.com/jobs/view/9",
                "title": "Platform Engineer",
                "company": "Orbit",
            }
        ]
    )
    mock_df.attrs = {
        "errors": {},
        "warnings": {"linkedin": ["Could not fetch 1 description page"]},
    }

    with patch("jobspy.scrape_jobs", return_value=mock_df):
        outcome = scrape_single_site(
            SearchRequest(sites=["linkedin"], search_term="platform engineer"),
            "linkedin",
        )

    assert outcome.error is None
    assert outcome.warnings == ["Could not fetch 1 description page"]
    assert len(outcome.jobs) == 1
    assert outcome.jobs[0].title == "Platform Engineer"


def test_fastapi_v1_contract_endpoints(tmp_path: Path) -> None:
    app = create_app()
    with TestClient(app) as client:
        # Isolate SQLite storage to temp dir for test hygiene
        app.state.store = LocalStore(db_path=tmp_path / "test.db")
        app.state.search_manager.store = app.state.store

        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        health_json = r_health.json()
        assert health_json["status"] == "ok"
        assert health_json["boot_id"]

        r_caps = client.get("/api/v1/capabilities")
        assert r_caps.status_code == 200
        caps = r_caps.json()
        assert len(caps["sites"]) >= 4
        assert len(caps["countries"]) >= 20

        r_sys = client.get("/api/v1/system/status")
        assert r_sys.status_code == 200
        sys_json = r_sys.json()
        assert sys_json["contract_health"]["healthy"] is True
        assert sys_json["boot_id"] == health_json["boot_id"]
        assert isinstance(sys_json["supervised"], bool)

        # Saved search roundtrip
        r_save = client.post(
            "/api/v1/saved-searches",
            json={
                "name": "Remote Python",
                "request": {"sites": ["indeed"], "search_term": "python", "is_remote": True},
            },
        )
        assert r_save.status_code == 200
        saved_id = r_save.json()["id"]
        assert len(client.get("/api/v1/saved-searches").json()) == 1
        assert client.delete(f"/api/v1/saved-searches/{saved_id}").status_code == 200

        # Tracked job roundtrip
        sample_job = NormalizedJob(
            uid="abc12345",
            dedupe_key="dedupe123",
            site="indeed",
            job_url="https://example.com/job/1",
            title="ML Engineer",
            company="Nova",
        )
        r_track = client.put(
            "/api/v1/tracked-jobs/abc12345",
            json={"job": sample_job.model_dump(), "pipeline_status": "saved", "notes": "Great fit"},
        )
        assert r_track.status_code == 200
        r_patch = client.patch(
            "/api/v1/tracked-jobs/abc12345",
            json={"pipeline_status": "applied"},
        )
        assert r_patch.status_code == 200
        assert r_patch.json()["pipeline_status"] == "applied"


def test_portable_backup_export_and_import_roundtrip(tmp_path: Path) -> None:
    app = create_app()
    with TestClient(app) as client:
        # Device A: configure preferences (including proxies), saved preset, and tracked job
        device_a_store = LocalStore(db_path=tmp_path / "device_a.db")
        app.state.store = device_a_store
        app.state.search_manager.store = device_a_store

        r_prefs = client.put(
            "/api/v1/preferences",
            json={
                "theme": "dark",
                "sidebar_open": False,
                "default_search_request": {
                    "sites": ["indeed", "glassdoor"],
                    "search_term": "staff backend engineer",
                    "location": "Seattle, WA",
                    "country_indeed": "usa",
                    "proxies": ["user:pass@proxy.example:8080", "socks5://127.0.0.1:1080"],
                    "results_wanted": 35,
                },
                "client_filters": {
                    "query": "",
                    "dedupe": True,
                    "hasSalaryOnly": True,
                    "remoteOnly": False,
                    "minAnnualSalary": 140000,
                    "sortBy": "salary_desc",
                    "viewMode": "table",
                },
            },
        )
        assert r_prefs.status_code == 200

        r_preset = client.post(
            "/api/v1/saved-searches",
            json={
                "name": "Proxy Remote Hunt",
                "request": {
                    "sites": ["indeed", "linkedin"],
                    "search_term": "python",
                    "is_remote": True,
                    "proxies": ["user:pass@proxy.example:8080"],
                },
            },
        )
        assert r_preset.status_code == 200

        sample_job = NormalizedJob(
            uid="job-portable-1",
            dedupe_key="dk-1",
            site="indeed",
            job_url="https://example.com/jobs/1",
            title="Principal Engineer",
            company="Orbit Systems",
        )
        assert (
            client.put(
                "/api/v1/tracked-jobs/job-portable-1",
                json={
                    "job": sample_job.model_dump(),
                    "pipeline_status": "interview",
                    "notes": "Onsite scheduled Tuesday",
                },
            ).status_code
            == 200
        )

        # Export portable JSON backup from Device A
        r_export = client.get("/api/v1/backup/export?include_history=true")
        assert r_export.status_code == 200
        assert "jobscan-backup-" in r_export.headers.get("content-disposition", "")
        backup_payload = r_export.json()
        assert backup_payload["format"] == "jobscan-backup"
        assert backup_payload["backup_version"] == 1
        assert len(backup_payload["preferences"]["default_search_request"]["proxies"]) == 2
        assert len(backup_payload["saved_searches"]) == 1
        assert len(backup_payload["tracked_jobs"]) == 1

        # Device B: brand-new empty SQLite database
        device_b_store = LocalStore(db_path=tmp_path / "device_b.db")
        app.state.store = device_b_store
        app.state.search_manager.store = device_b_store
        assert client.get("/api/v1/saved-searches").json() == []
        assert client.get("/api/v1/tracked-jobs").json() == []

        # Import backup into Device B
        r_import = client.post(
            "/api/v1/backup/import",
            json={"mode": "replace", "backup": backup_payload},
        )
        assert r_import.status_code == 200
        summary = r_import.json()
        assert summary["preferences_restored"] is True
        assert summary["saved_searches_imported"] == 1
        assert summary["tracked_jobs_imported"] == 1

        # Verify Device B matches Device A exactly
        restored_prefs = client.get("/api/v1/preferences").json()
        assert restored_prefs["theme"] == "dark"
        assert restored_prefs["sidebar_open"] is False
        assert restored_prefs["default_search_request"]["proxies"] == [
            "user:pass@proxy.example:8080",
            "socks5://127.0.0.1:1080",
        ]
        assert restored_prefs["client_filters"]["viewMode"] == "table"

        restored_presets = client.get("/api/v1/saved-searches").json()
        assert len(restored_presets) == 1
        assert restored_presets[0]["name"] == "Proxy Remote Hunt"
        assert restored_presets[0]["request"]["proxies"] == ["user:pass@proxy.example:8080"]

        restored_tracked = client.get("/api/v1/tracked-jobs").json()
        assert len(restored_tracked) == 1
        assert restored_tracked[0]["pipeline_status"] == "interview"
        assert restored_tracked[0]["notes"] == "Onsite scheduled Tuesday"


def test_normalize_proxy_adapts_provider_and_standard_formats() -> None:
    import requests
    import urllib3
    from jobspy.util import RotatingProxySession

    # Decodo / Webshare host:port:user:pass (including special characters in password)
    decodo = normalize_proxy("gate.decodo.com:10001:sampleuser:abc123=xy")
    assert decodo == "sampleuser:abc123%3Dxy@gate.decodo.com:10001"
    formatted = RotatingProxySession.format_proxy(decodo)["http"]
    parsed = urllib3.util.parse_url(formatted)
    assert parsed.host == "gate.decodo.com"
    assert parsed.port == 10001
    assert requests.utils.get_auth_from_url(formatted) == ("sampleuser", "abc123=xy")

    # Provider format with explicit scheme and special chars (@ and :) in password
    assert (
        normalize_proxy("socks5://gate.decodo.com:10002:sampleuser:p@ss:123")
        == "socks5://sampleuser:p%40ss%3A123@gate.decodo.com:10002"
    )
    assert (
        normalize_proxy("192.168.1.10:8080:myuser:p@ss")
        == "myuser:p%40ss@192.168.1.10:8080"
    )

    # Standard formats remain intact
    assert normalize_proxy("user:pass@proxy.example.com:8080") == "user:pass@proxy.example.com:8080"
    assert (
        normalize_proxy("socks5://user:pass@proxy.example.com:1080")
        == "socks5://user:pass@proxy.example.com:1080"
    )
    assert normalize_proxy("127.0.0.1:8080") == "127.0.0.1:8080"
    assert normalize_proxy("localhost") == "localhost"
    assert normalize_proxy("http://localhost") == "http://localhost"

    # Standard user:pass@host:port with unencoded '@' in password
    assert (
        normalize_proxy("http://user:p@ss@proxy.example.com:8080")
        == "http://user:p%40ss@proxy.example.com:8080"
    )

    # build_scrape_kwargs applies normalization before passing proxies to JobSpy
    req = SearchRequest(
        sites=["linkedin"],
        search_term="engineer",
        proxies=[
            "  gate.decodo.com:10001:sampleuser:abc123=xy  ",
            "",
            "socks5://user:pass@proxy.example.com:1080",
        ],
    )
    kwargs = build_scrape_kwargs(req, "linkedin", supported_params={"site_name", "proxies"})
    assert kwargs["proxies"] == [
        "sampleuser:abc123%3Dxy@gate.decodo.com:10001",
        "socks5://user:pass@proxy.example.com:1080",
    ]
    assert normalize_proxies(["", "   "]) == []
