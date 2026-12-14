from __future__ import annotations

import importlib.metadata
import inspect
import logging
from enum import Enum
from pathlib import Path
from typing import Any, Literal, get_args, get_origin

from ..schemas import (
    API_CONTRACT_VERSION,
    CapabilitiesResponse,
    ContractHealthReport,
    CountryOption,
    ExtraParamCapability,
    JobTypeOption,
    SiteCapability,
)

logger = logging.getLogger(__name__)

# Fields mapped natively to first-class NormalizedJob properties.
# Any additional columns JobSpy adds in future releases flow automatically into `extra_fields`.
CORE_JOB_FIELDS: tuple[str, ...] = (
    "id",
    "site",
    "job_url",
    "job_url_direct",
    "title",
    "company",
    "location",
    "date_posted",
    "job_type",
    "salary_source",
    "interval",
    "min_amount",
    "max_amount",
    "currency",
    "is_remote",
    "job_level",
    "job_function",
    "listing_type",
    "emails",
    "description",
    "company_industry",
    "company_url",
    "company_logo",
    "company_url_direct",
    "company_addresses",
    "company_num_employees",
    "company_revenue",
    "company_description",
    "skills",
    "experience_range",
    "company_rating",
    "company_reviews_count",
    "vacancy_count",
    "work_from_home_type",
)

# First-class scrape_jobs() parameters already represented in SearchRequest UI controls.
KNOWN_FIRST_CLASS_PARAMS: frozenset[str] = frozenset(
    {
        "site_name",
        "search_term",
        "google_search_term",
        "location",
        "distance",
        "is_remote",
        "job_type",
        "easy_apply",
        "results_wanted",
        "country_indeed",
        "proxies",
        "ca_cert",
        "description_format",
        "linkedin_company_ids",
        "offset",
        "hours_old",
        "enforce_annual_salary",
        "user_agent",
        "fetch_description",
        "verbose",
    }
)

DEPRECATED_PARAMS: frozenset[str] = frozenset({"linkedin_fetch_description"})

# Optional enrichment metadata for known job boards.
# Unknown boards added by future JobSpy releases are automatically supported with clean defaults!
INDEED_COUNTRIES: list[str] = [
    "argentina", "australia", "austria", "bahrain", "belgium", "brazil", "canada",
    "chile", "china", "colombia", "costa rica", "czech republic", "denmark", "ecuador",
    "egypt", "finland", "france", "germany", "greece", "hong kong", "hungary", "india",
    "indonesia", "ireland", "israel", "italy", "japan", "kuwait", "luxembourg", "malaysia",
    "mexico", "morocco", "netherlands", "new zealand", "nigeria", "norway", "oman",
    "pakistan", "panama", "peru", "philippines", "poland", "portugal", "qatar", "romania",
    "saudi arabia", "singapore", "south africa", "south korea", "spain", "sweden",
    "switzerland", "taiwan", "thailand", "türkiye", "ukraine", "united arab emirates",
    "uk", "usa", "uruguay", "venezuela", "vietnam",
]

GLASSDOOR_COUNTRIES: list[str] = [
    "argentina", "australia", "austria", "belgium", "brazil", "canada", "france",
    "germany", "hong kong", "india", "ireland", "italy", "mexico", "netherlands",
    "new zealand", "singapore", "spain", "switzerland", "uk", "usa",
]

SEEK_COUNTRIES: list[str] = [
    "australia", "hong kong", "indonesia", "malaysia",
    "new zealand", "philippines", "singapore", "thailand",
]

SITE_ENRICHMENT: dict[str, dict[str, Any]] = {
    "indeed": {
        "label": "Indeed",
        "region_scope": "country_selected",
        "supported_countries": INDEED_COUNTRIES,
        "notes": "Fastest and most reliable scraper with minimal rate limiting. Supports quotes and -exclusions.",
        "accent_color": "#2557a7",
    },
    "linkedin": {
        "label": "LinkedIn",
        "region_scope": "global",
        "supported_countries": None,
        "notes": "Searches worldwide. Bursts may trigger 429 rate limits; enable Fetch Descriptions carefully or use proxies.",
        "accent_color": "#0a66c2",
    },
    "zip_recruiter": {
        "label": "ZipRecruiter",
        "region_scope": "us_canada",
        "supported_countries": ["usa", "canada"],
        "notes": "Covers US & Canada locations.",
        "accent_color": "#198754",
    },
    "glassdoor": {
        "label": "Glassdoor",
        "region_scope": "global",
        "supported_countries": GLASSDOOR_COUNTRIES,
        "notes": "Searches worldwide using the selected Glassdoor site. Rate limits above ~2 req/sec; hours_old rounds up to days.",
        "accent_color": "#0caa41",
    },
    "seek": {
        "label": "SEEK / JobStreet",
        "region_scope": "apac",
        "supported_countries": SEEK_COUNTRIES,
        "notes": "APAC boards (SEEK, JobStreet, Jobsdb). Set Country to AU, NZ, SG, MY, ID, PH, TH, or HK.",
        "accent_color": "#e60278",
    },
    "naukri": {
        "label": "Naukri",
        "region_scope": "india",
        "supported_countries": ["india"],
        "notes": "India job board. Use Indian city locations (e.g. Bengaluru, Pune).",
        "accent_color": "#4a90e2",
    },
    "hellowork": {
        "label": "HelloWork",
        "region_scope": "france",
        "supported_countries": ["france"],
        "notes": "France job board. French search terms & French city/region locations yield best results.",
        "accent_color": "#ff4d4f",
    },
    "bayt": {
        "label": "Bayt",
        "region_scope": "global",
        "supported_countries": None,
        "notes": "Global with strong coverage in Middle East & India (e.g. Dubai, UAE or Saudi Arabia).",
        "accent_color": "#0066cc",
    },
    "bdjobs": {
        "label": "BDJobs",
        "region_scope": "bangladesh",
        "supported_countries": None,
        "notes": "Bangladesh job board. Use a division or district (e.g. Dhaka).",
        "accent_color": "#008060",
    },
    "google": {
        "label": "Google Jobs",
        "region_scope": "global",
        "supported_countries": None,
        "notes": "Requires google_search_term. Upstream notes Google Jobs is currently unavailable.",
        "accent_color": "#ea4335",
    },
}

JOB_TYPE_LABELS: dict[str, str] = {
    "fulltime": "Full-time",
    "parttime": "Part-time",
    "contract": "Contract",
    "temporary": "Temporary",
    "internship": "Internship",
    "perdiem": "Per Diem",
    "volunteer": "Volunteer",
    "other": "Other",
}


def _repo_root() -> Path:
    # backend/app/jobspy_adapter/introspection.py -> JobScan root is 3 parents up from backend
    return Path(__file__).resolve().parents[3]


def _extract_enum_value(member: Enum) -> str:
    """Safely extract canonical string ID from Enum members (handles str or legacy tuple values)."""
    val = member.value
    if isinstance(val, tuple) and val:
        first = val[0]
        if isinstance(first, str):
            return first.split(",")[0].strip().lower()
        return str(first).strip().lower()
    return str(val).strip().lower()


def _format_label(raw_id: str) -> str:
    special = {
        "usa": "USA",
        "uk": "UK",
        "uae": "UAE",
        "united arab emirates": "United Arab Emirates",
        "türkiye": "Türkiye (Turkey)",
    }
    low = raw_id.lower()
    if low in special:
        return special[low]
    return raw_id.replace("_", " ").title()


def get_jobspy_version() -> str:
    try:
        return importlib.metadata.version("python-jobspy")
    except importlib.metadata.PackageNotFoundError:
        try:
            import jobspy

            return str(getattr(jobspy, "__version__", "unknown"))
        except Exception:
            return "unknown"


def get_jobspy_source() -> tuple[str, str | None]:
    """Returns (install_mode, module_path)."""
    try:
        import jobspy

        mod_file = getattr(jobspy, "__file__", None)
        if not mod_file:
            return ("unknown", None)
        mod_path = Path(mod_file).resolve()
        vendor_dir = (_repo_root() / "vendor" / "JobSpy").resolve()
        try:
            mod_path.relative_to(vendor_dir)
            return ("vendor-git", str(mod_path.parent))
        except ValueError:
            pass
        if "site-packages" in str(mod_path).lower():
            return ("pypi", str(mod_path.parent))
        return ("editable", str(mod_path.parent))
    except Exception:
        return ("missing", None)


def get_supported_scrape_params() -> dict[str, inspect.Parameter]:
    import jobspy

    sig = inspect.signature(jobspy.scrape_jobs)
    return dict(sig.parameters)


def _infer_param_type(
    param: inspect.Parameter,
) -> Literal["string", "integer", "number", "boolean", "string_list"]:
    default = param.default
    if isinstance(default, bool):
        return "boolean"
    if isinstance(default, int):
        return "integer"
    if isinstance(default, float):
        return "number"
    if isinstance(default, (list, tuple, set)):
        return "string_list"

    ann = param.annotation
    if ann is inspect.Parameter.empty:
        return "string"
    ann_str = str(ann).lower()
    if "bool" in ann_str:
        return "boolean"
    if "iterable" in ann_str or "list[" in ann_str:
        return "string_list"
    if "int" in ann_str:
        return "integer"
    if "float" in ann_str:
        return "number"

    origin = get_origin(ann)
    if origin is not None:
        args = [a for a in get_args(ann) if a is not type(None)]
        if bool in args:
            return "boolean"
        if int in args:
            return "integer"
        if float in args:
            return "number"
    return "string"


def _json_safe_default(val: Any) -> Any:
    if val is inspect.Parameter.empty or val is None:
        return None
    if isinstance(val, Enum):
        return _extract_enum_value(val)
    if isinstance(val, (str, int, float, bool)):
        return val
    if isinstance(val, (list, tuple)):
        return [_json_safe_default(x) for x in val]
    return str(val)


def _introspect_default_sites() -> set[str] | None:
    """Reads ScraperInput default site_name list if available so unavailable sites like Google are detected dynamically."""
    try:
        from jobspy.model import ScraperInput

        field = ScraperInput.model_fields.get("site_name")
        if field is not None and isinstance(field.default, (list, tuple, set)):
            return {
                _extract_enum_value(s) if isinstance(s, Enum) else str(s).lower()
                for s in field.default
            }
    except Exception:
        pass
    return None


def _introspect_sites() -> list[SiteCapability]:
    default_sites = _introspect_default_sites()
    discovered_ids: list[str] = []

    try:
        from jobspy.model import Site

        for member in Site:
            discovered_ids.append(_extract_enum_value(member))
    except Exception as exc:
        logger.warning("Could not introspect jobspy.model.Site: %s", exc)
        discovered_ids = ["indeed", "linkedin", "zip_recruiter", "glassdoor"]

    # Prefer familiar primary boards first while preserving any brand-new upstream sites
    preferred_order = [
        "indeed",
        "linkedin",
        "glassdoor",
        "zip_recruiter",
        "seek",
        "naukri",
        "hellowork",
        "bayt",
        "bdjobs",
        "google",
    ]
    ordered_ids = [s for s in preferred_order if s in discovered_ids] + [
        s for s in discovered_ids if s not in preferred_order
    ]

    capabilities: list[SiteCapability] = []
    for site_id in ordered_ids:
        meta = SITE_ENRICHMENT.get(site_id)
        is_new = meta is None
        is_in_defaults = default_sites is None or site_id in default_sites
        available = is_in_defaults or site_id != "google"
        default_enabled = site_id in ("indeed", "linkedin") and available

        if meta:
            capabilities.append(
                SiteCapability(
                    id=site_id,
                    label=meta["label"],
                    default_enabled=default_enabled,
                    available=available,
                    region_scope=meta["region_scope"],
                    supported_countries=meta["supported_countries"],
                    notes=meta["notes"],
                    accent_color=meta["accent_color"],
                    is_discovered_upstream=False,
                )
            )
        else:
            capabilities.append(
                SiteCapability(
                    id=site_id,
                    label=_format_label(site_id),
                    default_enabled=False,
                    available=True,
                    region_scope="upstream",
                    supported_countries=None,
                    notes="Automatically discovered from upstream JobSpy update!",
                    accent_color="#7c3aed",
                    is_discovered_upstream=is_new,
                )
            )

    return capabilities


def _introspect_countries() -> list[CountryOption]:
    seen: dict[str, CountryOption] = {}
    try:
        from jobspy.model import Country

        for member in Country:
            cid = _extract_enum_value(member)
            if cid and cid not in seen:
                seen[cid] = CountryOption(id=cid, label=_format_label(cid))
    except Exception as exc:
        logger.warning("Could not introspect jobspy.model.Country: %s", exc)
        for fallback in ("usa", "canada", "uk", "australia", "germany", "france", "india"):
            seen[fallback] = CountryOption(id=fallback, label=_format_label(fallback))

    # Put USA first for convenience, then alphabetical
    options = list(seen.values())
    options.sort(key=lambda c: (0 if c.id == "usa" else 1, c.label.lower()))
    return options


def _introspect_job_types() -> list[JobTypeOption]:
    options: list[JobTypeOption] = []
    try:
        from jobspy.model import JobType

        for member in JobType:
            jid = _extract_enum_value(member)
            options.append(
                JobTypeOption(id=jid, label=JOB_TYPE_LABELS.get(jid, _format_label(jid)))
            )
    except Exception as exc:
        logger.warning("Could not introspect jobspy.model.JobType: %s", exc)
        for jid, label in JOB_TYPE_LABELS.items():
            options.append(JobTypeOption(id=jid, label=label))
    return options


def _introspect_description_formats() -> list[str]:
    try:
        from jobspy.model import DescriptionFormat

        return [_extract_enum_value(member) for member in DescriptionFormat]
    except Exception:
        return ["markdown", "html", "plain"]


def _introspect_job_post_fields() -> list[str]:
    try:
        from jobspy.model import JobPost

        return list(JobPost.model_fields.keys())
    except Exception:
        return list(CORE_JOB_FIELDS)


def _introspect_extra_params(
    params: dict[str, inspect.Parameter],
) -> list[ExtraParamCapability]:
    extras: list[ExtraParamCapability] = []
    for name, param in params.items():
        if name in KNOWN_FIRST_CLASS_PARAMS or name in DEPRECATED_PARAMS:
            continue
        if param.kind in (
            inspect.Parameter.VAR_POSITIONAL,
            inspect.Parameter.VAR_KEYWORD,
        ):
            continue
        extras.append(
            ExtraParamCapability(
                name=name,
                label=_format_label(name),
                value_type=_infer_param_type(param),
                default=_json_safe_default(param.default),
                deprecated=name in DEPRECATED_PARAMS,
                description="Automatically discovered optional parameter from upstream JobSpy.",
            )
        )
    return extras


def get_capabilities() -> CapabilitiesResponse:
    version = get_jobspy_version()
    source, _ = get_jobspy_source()
    params = get_supported_scrape_params()
    sites = _introspect_sites()
    countries = _introspect_countries()
    job_types = _introspect_job_types()
    description_formats = _introspect_description_formats()
    extra_params = _introspect_extra_params(params)
    job_post_fields = _introspect_job_post_fields()
    core_set = set(CORE_JOB_FIELDS)
    discovered_extra_fields = [f for f in job_post_fields if f not in core_set]

    return CapabilitiesResponse(
        contract_version=API_CONTRACT_VERSION,
        jobspy_version=version,
        jobspy_source=source,
        sites=sites,
        countries=countries,
        job_types=job_types,
        description_formats=description_formats,
        supported_params=list(params.keys()),
        extra_params=extra_params,
        job_post_fields=job_post_fields,
        known_core_fields=list(CORE_JOB_FIELDS),
        discovered_extra_fields=discovered_extra_fields,
    )


def get_contract_health() -> ContractHealthReport:
    issues: list[str] = []
    scrape_callable = False
    try:
        import jobspy

        scrape_callable = callable(getattr(jobspy, "scrape_jobs", None))
        if not scrape_callable:
            issues.append("jobspy.scrape_jobs is missing or not callable.")
    except Exception as exc:
        issues.append(f"Failed to import jobspy: {exc}")

    if not scrape_callable:
        return ContractHealthReport(
            healthy=False,
            scrape_jobs_callable=False,
            detected_sites_count=0,
            detected_countries_count=0,
            detected_params_count=0,
            issues=issues,
        )

    caps = get_capabilities()
    if not caps.sites:
        issues.append("No job boards detected from JobSpy.")
    if "site_name" not in caps.supported_params and "search_term" not in caps.supported_params:
        issues.append("scrape_jobs signature does not contain expected core parameters.")

    return ContractHealthReport(
        healthy=len(issues) == 0,
        scrape_jobs_callable=True,
        detected_sites_count=len(caps.sites),
        detected_countries_count=len(caps.countries),
        detected_params_count=len(caps.supported_params),
        newly_discovered_sites=[s.id for s in caps.sites if s.is_discovered_upstream],
        newly_discovered_params=[p.name for p in caps.extra_params],
        newly_discovered_fields=caps.discovered_extra_fields,
        issues=issues,
    )
