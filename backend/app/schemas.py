from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

API_CONTRACT_VERSION = "1.0.0"


class SiteCapability(BaseModel):
    """Describes a single job board discovered from the installed JobSpy package."""

    id: str
    label: str
    default_enabled: bool = True
    available: bool = True
    region_scope: str = "global"
    supported_countries: list[str] | None = None
    notes: str | None = None
    accent_color: str = "#6366f1"
    is_discovered_upstream: bool = False


class CountryOption(BaseModel):
    id: str
    label: str


class JobTypeOption(BaseModel):
    id: str
    label: str


class ExtraParamCapability(BaseModel):
    """Represents an optional scrape_jobs() parameter discovered at runtime."""

    name: str
    label: str
    value_type: Literal["string", "integer", "number", "boolean", "string_list"] = "string"
    default: Any = None
    deprecated: bool = False
    description: str | None = None


class CapabilitiesResponse(BaseModel):
    """Stable v1 runtime capabilities contract dynamically introspected from JobSpy."""

    contract_version: str = API_CONTRACT_VERSION
    jobspy_version: str
    jobspy_source: str
    sites: list[SiteCapability]
    countries: list[CountryOption]
    job_types: list[JobTypeOption]
    description_formats: list[str]
    supported_params: list[str]
    extra_params: list[ExtraParamCapability]
    job_post_fields: list[str]
    known_core_fields: list[str]
    discovered_extra_fields: list[str]


class SearchRequest(BaseModel):
    """Stable v1 search payload sent by the frontend."""

    sites: list[str] = Field(default_factory=lambda: ["indeed", "linkedin"])
    search_term: str | None = None
    google_search_term: str | None = None
    location: str | None = None
    country_indeed: str = "usa"
    distance: int | None = Field(default=50, ge=0, le=500)
    is_remote: bool = False
    job_type: str | None = None
    easy_apply: bool | None = None
    results_wanted: int = Field(default=20, ge=1, le=1000)
    hours_old: int | None = Field(default=72, ge=1, le=8760)
    offset: int = Field(default=0, ge=0, le=5000)
    fetch_description: bool = False
    description_format: str = "markdown"
    enforce_annual_salary: bool = False
    proxies: list[str] = Field(default_factory=list)
    linkedin_company_ids: list[int] | None = None
    user_agent: str | None = None
    ca_cert: str | None = None
    extra_params: dict[str, Any] = Field(default_factory=dict)


class NormalizedJob(BaseModel):
    """
    Stable v1 job record consumed by the frontend.
    Any future columns added upstream by JobSpy are preserved in `extra_fields`.
    """

    uid: str
    dedupe_key: str

    id: str | None = None
    site: str
    job_url: str
    job_url_direct: str | None = None
    title: str
    company: str | None = None
    location: str | None = None
    date_posted: str | None = None
    job_type: list[str] = Field(default_factory=list)

    salary_source: str | None = None
    interval: str | None = None
    min_amount: float | None = None
    max_amount: float | None = None
    currency: str | None = None
    annualized_min: float | None = None
    annualized_max: float | None = None

    is_remote: bool | None = None
    work_from_home_type: str | None = None
    job_level: str | None = None
    job_function: str | None = None
    listing_type: str | None = None
    experience_range: str | None = None
    vacancy_count: int | None = None

    emails: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    description: str | None = None
    description_format: str = "markdown"

    company_industry: str | None = None
    company_url: str | None = None
    company_url_direct: str | None = None
    company_logo: str | None = None
    company_addresses: str | None = None
    company_num_employees: str | None = None
    company_revenue: str | None = None
    company_description: str | None = None
    company_rating: float | None = None
    company_reviews_count: int | None = None

    extra_fields: dict[str, Any] = Field(default_factory=dict)


class SiteExecutionStatus(BaseModel):
    site: str
    status: Literal["pending", "running", "completed", "failed", "cancelled"] = "pending"
    jobs_count: int = 0
    duration_ms: int | None = None
    error: str | None = None
    warnings: list[str] = Field(default_factory=list)


class SearchRunSummary(BaseModel):
    run_id: str
    created_at: str
    completed_at: str | None = None
    status: Literal["running", "completed", "partial", "failed", "cancelled"]
    request: SearchRequest
    site_statuses: list[SiteExecutionStatus]
    total_jobs: int = 0
    unique_jobs_count: int = 0
    columns_returned: list[str] = Field(default_factory=list)
    extra_columns_discovered: list[str] = Field(default_factory=list)
    jobspy_version: str = ""


class SearchRunDetail(SearchRunSummary):
    jobs: list[NormalizedJob] = Field(default_factory=list)


class SavedSearchCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    request: SearchRequest


class SavedSearch(BaseModel):
    id: str
    name: str
    request: SearchRequest
    created_at: str
    updated_at: str


PipelineStatus = Literal["saved", "applied", "interview", "offer", "rejected"]


class TrackedJobUpsert(BaseModel):
    job: NormalizedJob
    pipeline_status: PipelineStatus = "saved"
    notes: str = ""


class TrackedJobPatch(BaseModel):
    pipeline_status: PipelineStatus | None = None
    notes: str | None = None


class TrackedJob(BaseModel):
    uid: str
    pipeline_status: PipelineStatus = "saved"
    notes: str = ""
    saved_at: str
    updated_at: str
    job: NormalizedJob


class UserPreferences(BaseModel):
    """Portable user workspace preferences persisted in SQLite and included in backups."""

    theme: Literal["light", "dark"] = "light"
    sidebar_open: bool = True
    default_search_request: SearchRequest = Field(default_factory=SearchRequest)
    client_filters: dict[str, Any] = Field(
        default_factory=lambda: {
            "query": "",
            "dedupe": True,
            "hasSalaryOnly": False,
            "remoteOnly": False,
            "minAnnualSalary": 0,
            "sortBy": "newest",
            "viewMode": "cards",
        }
    )
    updated_at: str | None = None


class JobScanBackup(BaseModel):
    """Portable versioned user-data backup for migrating across devices."""

    format: Literal["jobscan-backup"] = "jobscan-backup"
    backup_version: int = 1
    exported_at: str
    contract_version: str = API_CONTRACT_VERSION
    preferences: UserPreferences = Field(default_factory=UserPreferences)
    saved_searches: list[SavedSearch] = Field(default_factory=list)
    tracked_jobs: list[TrackedJob] = Field(default_factory=list)
    search_runs: list[SearchRunDetail] = Field(default_factory=list)


class BackupImportRequest(BaseModel):
    mode: Literal["merge", "replace"] = "merge"
    backup: JobScanBackup


class BackupImportSummary(BaseModel):
    mode: Literal["merge", "replace"]
    preferences_restored: bool
    saved_searches_imported: int
    tracked_jobs_imported: int
    search_runs_imported: int
    preferences: UserPreferences


class UpstreamCommit(BaseModel):
    sha: str
    short_sha: str
    message: str
    author: str | None = None
    date: str | None = None
    url: str | None = None


class UpstreamCheckResult(BaseModel):
    checked_at: str
    reachable: bool
    error: str | None = None
    latest_release_tag: str | None = None
    latest_release_url: str | None = None
    latest_main_sha: str | None = None
    latest_main_short_sha: str | None = None
    commits_behind: int | None = None
    update_available: bool = False
    recent_commits: list[UpstreamCommit] = Field(default_factory=list)


class ContractHealthReport(BaseModel):
    healthy: bool
    scrape_jobs_callable: bool
    detected_sites_count: int
    detected_countries_count: int
    detected_params_count: int
    newly_discovered_sites: list[str] = Field(default_factory=list)
    newly_discovered_params: list[str] = Field(default_factory=list)
    newly_discovered_fields: list[str] = Field(default_factory=list)
    issues: list[str] = Field(default_factory=list)


class LastUpdateResult(BaseModel):
    timestamp: str
    success: bool
    rolled_back: bool = False
    before_commit: str | None = None
    after_commit: str | None = None
    before_version: str | None = None
    after_version: str | None = None
    new_sites: list[str] = Field(default_factory=list)
    removed_sites: list[str] = Field(default_factory=list)
    new_params: list[str] = Field(default_factory=list)
    removed_params: list[str] = Field(default_factory=list)
    new_fields: list[str] = Field(default_factory=list)
    message: str
    logs: str = ""


class UpdateActionRequest(BaseModel):
    ref: str | None = None


class UpdateActionResponse(BaseModel):
    mode: Literal["supervised_restart", "in_place"]
    started: bool
    previous_boot_id: str
    message: str
    result: LastUpdateResult | None = None


class JobSpySystemStatus(BaseModel):
    contract_version: str = API_CONTRACT_VERSION
    boot_id: str = ""
    supervised: bool = False
    installed_version: str
    install_mode: str
    jobspy_module_path: str | None = None
    vendor_path: str | None = None
    git_branch: str | None = None
    git_commit: str | None = None
    git_commit_short: str | None = None
    git_commit_date: str | None = None
    git_commit_message: str | None = None
    git_dirty: bool | None = None
    contract_health: ContractHealthReport
    upstream: UpstreamCheckResult | None = None
    last_update: LastUpdateResult | None = None
