export interface SiteCapability {
  id: string;
  label: string;
  default_enabled: boolean;
  available: boolean;
  region_scope: string;
  supported_countries: string[] | null;
  notes: string | null;
  accent_color: string;
  is_discovered_upstream: boolean;
}

export interface CountryOption {
  id: string;
  label: string;
}

export interface JobTypeOption {
  id: string;
  label: string;
}

export interface ExtraParamCapability {
  name: string;
  label: string;
  value_type: "string" | "integer" | "number" | "boolean" | "string_list";
  default: unknown;
  deprecated: boolean;
  description: string | null;
}

export interface CapabilitiesResponse {
  contract_version: string;
  jobspy_version: string;
  jobspy_source: string;
  sites: SiteCapability[];
  countries: CountryOption[];
  job_types: JobTypeOption[];
  description_formats: string[];
  supported_params: string[];
  extra_params: ExtraParamCapability[];
  job_post_fields: string[];
  known_core_fields: string[];
  discovered_extra_fields: string[];
}

export interface SearchRequest {
  sites: string[];
  search_term: string | null;
  google_search_term: string | null;
  location: string | null;
  country_indeed: string;
  distance: number | null;
  is_remote: boolean;
  job_type: string | null;
  easy_apply: boolean | null;
  results_wanted: number;
  hours_old: number | null;
  offset: number;
  fetch_description: boolean;
  description_format: string;
  enforce_annual_salary: boolean;
  proxies: string[];
  linkedin_company_ids: number[] | null;
  user_agent: string | null;
  ca_cert: string | null;
  extra_params: Record<string, unknown>;
}

export interface NormalizedJob {
  uid: string;
  dedupe_key: string;
  id: string | null;
  site: string;
  job_url: string;
  job_url_direct: string | null;
  title: string;
  company: string | null;
  location: string | null;
  date_posted: string | null;
  job_type: string[];
  salary_source: string | null;
  interval: string | null;
  min_amount: number | null;
  max_amount: number | null;
  currency: string | null;
  annualized_min: number | null;
  annualized_max: number | null;
  is_remote: boolean | null;
  work_from_home_type: string | null;
  job_level: string | null;
  job_function: string | null;
  listing_type: string | null;
  experience_range: string | null;
  vacancy_count: number | null;
  emails: string[];
  skills: string[];
  description: string | null;
  description_format: string;
  company_industry: string | null;
  company_url: string | null;
  company_url_direct: string | null;
  company_logo: string | null;
  company_addresses: string | null;
  company_num_employees: string | null;
  company_revenue: string | null;
  company_description: string | null;
  company_rating: number | null;
  company_reviews_count: number | null;
  extra_fields: Record<string, unknown>;
}

export interface SiteExecutionStatus {
  site: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  jobs_count: number;
  duration_ms: number | null;
  error: string | null;
  warnings: string[];
}

export interface SearchRunSummary {
  run_id: string;
  created_at: string;
  completed_at: string | null;
  status: "running" | "completed" | "partial" | "failed" | "cancelled";
  request: SearchRequest;
  site_statuses: SiteExecutionStatus[];
  total_jobs: number;
  unique_jobs_count: number;
  columns_returned: string[];
  extra_columns_discovered: string[];
  jobspy_version: string;
}

export interface SearchRunDetail extends SearchRunSummary {
  jobs: NormalizedJob[];
}

export interface SavedSearch {
  id: string;
  name: string;
  request: SearchRequest;
  created_at: string;
  updated_at: string;
}

export type PipelineStatus =
  | "saved"
  | "applied"
  | "interview"
  | "offer"
  | "rejected";

export interface TrackedJob {
  uid: string;
  pipeline_status: PipelineStatus;
  notes: string;
  saved_at: string;
  updated_at: string;
  job: NormalizedJob;
}

export interface UserPreferences {
  theme: "light" | "dark";
  sidebar_open: boolean;
  default_search_request: SearchRequest;
  client_filters: {
    query: string;
    dedupe: boolean;
    hasSalaryOnly: boolean;
    remoteOnly: boolean;
    minAnnualSalary: number;
    sortBy: "newest" | "salary_desc" | "company_asc" | "title_asc";
    viewMode: "cards" | "table";
  };
  updated_at: string | null;
}

export interface JobScanBackup {
  format: "jobscan-backup";
  backup_version: number;
  exported_at: string;
  contract_version: string;
  preferences: UserPreferences;
  saved_searches: SavedSearch[];
  tracked_jobs: TrackedJob[];
  search_runs: SearchRunDetail[];
}

export interface BackupImportSummary {
  mode: "merge" | "replace";
  preferences_restored: boolean;
  saved_searches_imported: number;
  tracked_jobs_imported: number;
  search_runs_imported: number;
  preferences: UserPreferences;
}

export interface UpstreamCommit {
  sha: string;
  short_sha: string;
  message: string;
  author: string | null;
  date: string | null;
  url: string | null;
}

export interface UpstreamCheckResult {
  checked_at: string;
  reachable: boolean;
  error: string | null;
  latest_release_tag: string | null;
  latest_release_url: string | null;
  latest_main_sha: string | null;
  latest_main_short_sha: string | null;
  commits_behind: number | null;
  update_available: boolean;
  recent_commits: UpstreamCommit[];
}

export interface ContractHealthReport {
  healthy: boolean;
  scrape_jobs_callable: boolean;
  detected_sites_count: number;
  detected_countries_count: number;
  detected_params_count: number;
  newly_discovered_sites: string[];
  newly_discovered_params: string[];
  newly_discovered_fields: string[];
  issues: string[];
}

export interface LastUpdateResult {
  timestamp: string;
  success: boolean;
  rolled_back: boolean;
  before_commit: string | null;
  after_commit: string | null;
  before_version: string | null;
  after_version: string | null;
  new_sites: string[];
  removed_sites: string[];
  new_params: string[];
  removed_params: string[];
  new_fields: string[];
  message: string;
  logs: string;
}

export interface UpdateActionResponse {
  mode: "supervised_restart" | "in_place";
  started: boolean;
  previous_boot_id: string;
  message: string;
  result: LastUpdateResult | null;
}

export interface HealthResponse {
  status: string;
  boot_id: string;
  contract_version: string;
  jobspy_version: string;
}

export interface JobSpySystemStatus {
  contract_version: string;
  boot_id: string;
  supervised: boolean;
  installed_version: string;
  install_mode: string;
  jobspy_module_path: string | null;
  vendor_path: string | null;
  git_branch: string | null;
  git_commit: string | null;
  git_commit_short: string | null;
  git_commit_date: string | null;
  git_commit_message: string | null;
  git_dirty: boolean | null;
  contract_health: ContractHealthReport;
  upstream: UpstreamCheckResult | null;
  last_update: LastUpdateResult | null;
}

export const DEFAULT_SEARCH_REQUEST: SearchRequest = {
  sites: ["indeed", "linkedin"],
  search_term: "software engineer",
  google_search_term: null,
  location: "San Francisco, CA",
  country_indeed: "usa",
  distance: 50,
  is_remote: false,
  job_type: null,
  easy_apply: null,
  results_wanted: 20,
  hours_old: 72,
  offset: 0,
  fetch_description: false,
  description_format: "markdown",
  enforce_annual_salary: false,
  proxies: [],
  linkedin_company_ids: null,
  user_agent: null,
  ca_cert: null,
  extra_params: {},
};
