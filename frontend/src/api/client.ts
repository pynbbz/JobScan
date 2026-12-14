import type {
  BackupImportSummary,
  CapabilitiesResponse,
  HealthResponse,
  JobScanBackup,
  JobSpySystemStatus,
  NormalizedJob,
  PipelineStatus,
  SavedSearch,
  SearchRequest,
  SearchRunDetail,
  SearchRunSummary,
  SiteExecutionStatus,
  TrackedJob,
  UpdateActionResponse,
  UserPreferences,
} from "../types/api";

const API_BASE = "/api/v1";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  async getHealth(): Promise<HealthResponse> {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) throw new Error(`Health check failed (${res.status})`);
    return res.json() as Promise<HealthResponse>;
  },

  getCapabilities(): Promise<CapabilitiesResponse> {
    return apiFetch("/capabilities");
  },

  getSystemStatus(checkRemote = false): Promise<JobSpySystemStatus> {
    return apiFetch(`/system/status?check_remote=${checkRemote ? "true" : "false"}`);
  },

  triggerJobSpyUpdate(ref?: string): Promise<UpdateActionResponse> {
    return apiFetch("/system/update", {
      method: "POST",
      body: JSON.stringify(ref ? { ref } : {}),
    });
  },

  startSearch(payload: SearchRequest): Promise<SearchRunSummary> {
    return apiFetch("/search", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  cancelSearch(runId: string): Promise<{ cancelled: boolean }> {
    return apiFetch(`/search/${encodeURIComponent(runId)}/cancel`, {
      method: "POST",
    });
  },

  listSearchRuns(limit = 30): Promise<SearchRunSummary[]> {
    return apiFetch(`/search?limit=${limit}`);
  },

  getSearchRun(runId: string): Promise<SearchRunDetail> {
    return apiFetch(`/search/${encodeURIComponent(runId)}`);
  },

  deleteSearchRun(runId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/search/${encodeURIComponent(runId)}`, {
      method: "DELETE",
    });
  },

  getExportUrl(
    runId: string,
    format: "csv" | "json" | "jsonl",
    dedupe: boolean
  ): string {
    const params = new URLSearchParams({
      format,
      dedupe: dedupe ? "true" : "false",
    });
    return `${API_BASE}/search/${encodeURIComponent(runId)}/export?${params.toString()}`;
  },

  listSavedSearches(): Promise<SavedSearch[]> {
    return apiFetch("/saved-searches");
  },

  createSavedSearch(name: string, request: SearchRequest): Promise<SavedSearch> {
    return apiFetch("/saved-searches", {
      method: "POST",
      body: JSON.stringify({ name, request }),
    });
  },

  deleteSavedSearch(id: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/saved-searches/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  listTrackedJobs(pipelineStatus?: PipelineStatus): Promise<TrackedJob[]> {
    const query = pipelineStatus ? `?pipeline_status=${pipelineStatus}` : "";
    return apiFetch(`/tracked-jobs${query}`);
  },

  upsertTrackedJob(
    job: NormalizedJob,
    pipeline_status: PipelineStatus = "saved",
    notes = ""
  ): Promise<TrackedJob> {
    return apiFetch(`/tracked-jobs/${encodeURIComponent(job.uid)}`, {
      method: "PUT",
      body: JSON.stringify({ job, pipeline_status, notes }),
    });
  },

  patchTrackedJob(
    uid: string,
    patch: { pipeline_status?: PipelineStatus; notes?: string }
  ): Promise<TrackedJob> {
    return apiFetch(`/tracked-jobs/${encodeURIComponent(uid)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteTrackedJob(uid: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/tracked-jobs/${encodeURIComponent(uid)}`, {
      method: "DELETE",
    });
  },

  getPreferences(): Promise<UserPreferences> {
    return apiFetch("/preferences");
  },

  savePreferences(prefs: UserPreferences): Promise<UserPreferences> {
    return apiFetch("/preferences", {
      method: "PUT",
      body: JSON.stringify(prefs),
    });
  },

  getBackupExportUrl(includeHistory = true): string {
    return `${API_BASE}/backup/export?include_history=${includeHistory ? "true" : "false"}`;
  },

  importBackup(
    backup: JobScanBackup,
    mode: "merge" | "replace" = "merge"
  ): Promise<BackupImportSummary> {
    return apiFetch("/backup/import", {
      method: "POST",
      body: JSON.stringify({ mode, backup }),
    });
  },
};

export interface StreamCallbacks {
  onSnapshot?: (detail: SearchRunDetail) => void;
  onSiteStarted?: (site: string) => void;
  onSiteResult?: (payload: {
    site_status: SiteExecutionStatus;
    jobs: NormalizedJob[];
    total_jobs: number;
    unique_jobs_count: number;
    extra_columns_discovered: string[];
  }) => void;
  onRunFinished?: (summary: SearchRunSummary) => void;
  onError?: (err: string) => void;
}

export function subscribeToSearchRun(
  runId: string,
  callbacks: StreamCallbacks
): () => void {
  const es = new EventSource(`${API_BASE}/search/${encodeURIComponent(runId)}/events`);

  es.addEventListener("snapshot", (ev) => {
    try {
      callbacks.onSnapshot?.(JSON.parse((ev as MessageEvent).data));
    } catch {
      // ignore malformed
    }
  });

  es.addEventListener("site_started", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data);
      callbacks.onSiteStarted?.(data.site);
    } catch {
      // ignore
    }
  });

  es.addEventListener("site_result", (ev) => {
    try {
      callbacks.onSiteResult?.(JSON.parse((ev as MessageEvent).data));
    } catch {
      // ignore
    }
  });

  es.addEventListener("run_finished", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data);
      callbacks.onRunFinished?.(data.summary);
    } finally {
      es.close();
    }
  });

  es.addEventListener("error", (ev) => {
    if (es.readyState === EventSource.CLOSED) return;
    const msgEv = ev as MessageEvent;
    if (msgEv?.data) {
      try {
        const parsed = JSON.parse(msgEv.data);
        callbacks.onError?.(parsed.detail || "Stream error");
      } catch {
        callbacks.onError?.("Search stream interrupted");
      }
      es.close();
    }
  });

  return () => {
    es.close();
  };
}
