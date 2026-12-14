from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

from ..schemas import NormalizedJob, SearchRequest
from .introspection import get_supported_scrape_params
from .normalizer import normalize_dataframe

logger = logging.getLogger(__name__)


@dataclass
class SiteScrapeOutcome:
    site: str
    jobs: list[NormalizedJob] = field(default_factory=list)
    duration_ms: int = 0
    error: str | None = None
    warnings: list[str] = field(default_factory=list)
    columns_returned: list[str] = field(default_factory=list)
    extra_columns_discovered: list[str] = field(default_factory=list)


def build_scrape_kwargs(
    request: SearchRequest,
    site: str,
    supported_params: set[str] | None = None,
) -> dict[str, Any]:
    """
    Maps the stable v1 SearchRequest onto the exact keyword arguments accepted
    by the *currently installed* jobspy.scrape_jobs() signature.

    - Handles deprecated parameter transitions (e.g. linkedin_fetch_description -> fetch_description)
    - Drops any parameters removed in future JobSpy versions (zero TypeError crashes)
    - Forwards any dynamically discovered upstream extra_params safely
    """
    if supported_params is None:
        supported_params = set(get_supported_scrape_params().keys())

    candidate: dict[str, Any] = {
        "site_name": [site],
        "search_term": request.search_term or None,
        "google_search_term": request.google_search_term or None,
        "location": request.location or None,
        "distance": request.distance,
        "is_remote": request.is_remote,
        "job_type": request.job_type or None,
        "easy_apply": request.easy_apply,
        "results_wanted": request.results_wanted,
        "country_indeed": request.country_indeed or "usa",
        "proxies": [p.strip() for p in request.proxies if p.strip()] or None,
        "ca_cert": request.ca_cert or None,
        "description_format": request.description_format or "markdown",
        "linkedin_company_ids": request.linkedin_company_ids or None,
        "offset": request.offset,
        "hours_old": request.hours_old,
        "enforce_annual_salary": request.enforce_annual_salary,
        "user_agent": request.user_agent or None,
        # Leave verbose=None so concurrent threads don't race on JobSpy's global logger handler
        "verbose": None,
    }

    # Seamless deprecation bridge between JobSpy 1.1.x, 1.2–1.5, and 2.0+
    if "fetch_description" in supported_params:
        candidate["fetch_description"] = request.fetch_description
    elif "linkedin_fetch_description" in supported_params:
        candidate["linkedin_fetch_description"] = request.fetch_description

    # Pass through any dynamically discovered future upstream parameters
    for key, value in (request.extra_params or {}).items():
        if key in supported_params and key not in candidate:
            if value is not None and value != "":
                candidate[key] = value

    # Strictly filter to only parameters accepted by the installed scrape_jobs()
    filtered: dict[str, Any] = {}
    for key, value in candidate.items():
        if key not in supported_params:
            continue
        if value is None and key != "verbose":
            continue
        filtered[key] = value

    return filtered


def _extract_attrs_feedback(
    attrs: dict[str, Any] | None, site: str
) -> tuple[str | None, list[str]]:
    if not isinstance(attrs, dict):
        return (None, [])

    error_msg: str | None = None
    warnings_list: list[str] = []

    raw_errors = attrs.get("errors")
    if isinstance(raw_errors, dict):
        site_err = raw_errors.get(site)
        if not site_err and len(raw_errors) == 1:
            site_err = next(iter(raw_errors.values()))
        if site_err:
            error_msg = str(site_err)
    elif isinstance(raw_errors, str) and raw_errors:
        error_msg = raw_errors

    raw_warnings = attrs.get("warnings")
    if isinstance(raw_warnings, dict):
        site_warns = raw_warnings.get(site)
        if site_warns is None and len(raw_warnings) == 1:
            site_warns = next(iter(raw_warnings.values()))
        if isinstance(site_warns, list):
            warnings_list = [str(w) for w in site_warns if w]
        elif site_warns:
            warnings_list = [str(site_warns)]
    elif isinstance(raw_warnings, list):
        warnings_list = [str(w) for w in raw_warnings if w]

    return (error_msg, warnings_list)


def scrape_single_site(
    request: SearchRequest,
    site: str,
    supported_params: set[str] | None = None,
) -> SiteScrapeOutcome:
    """Executes JobSpy for a single job board and normalizes the output safely."""
    import jobspy

    start = time.perf_counter()
    kwargs = build_scrape_kwargs(request, site, supported_params=supported_params)
    try:
        df = jobspy.scrape_jobs(**kwargs)
        duration_ms = int((time.perf_counter() - start) * 1000)

        attrs = getattr(df, "attrs", None)
        error_msg, warnings_list = _extract_attrs_feedback(attrs, site)
        jobs, cols, extra_cols = normalize_dataframe(
            df,
            fallback_site=site,
            description_format=request.description_format or "markdown",
        )
        return SiteScrapeOutcome(
            site=site,
            jobs=jobs,
            duration_ms=duration_ms,
            error=error_msg,
            warnings=warnings_list,
            columns_returned=cols,
            extra_columns_discovered=extra_cols,
        )
    except Exception as exc:
        duration_ms = int((time.perf_counter() - start) * 1000)
        logger.exception("JobSpy scrape failed for site=%s", site)
        return SiteScrapeOutcome(
            site=site,
            jobs=[],
            duration_ms=duration_ms,
            error=str(exc),
            warnings=[],
        )
