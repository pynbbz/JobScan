import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpCircle,
  Compass,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  X,
} from "lucide-react";
import { api, subscribeToSearchRun } from "./api/client";
import { AnalyticsStrip } from "./components/AnalyticsStrip";
import { BackupRestoreModal } from "./components/BackupRestoreModal";
import { EngineStatusModal, type UpdatePhase } from "./components/EngineStatusModal";
import { HistoryPresetsView } from "./components/HistoryPresetsView";
import { JobDetailDrawer } from "./components/JobDetailDrawer";
import { JobList } from "./components/JobList";
import { type ClientFilters, ResultsToolbar } from "./components/ResultsToolbar";
import { SearchWorkbench } from "./components/SearchWorkbench";
import { SiteProgressBar } from "./components/SiteProgressBar";
import { type NavTab, TopBar } from "./components/TopBar";
import { TrackerView } from "./components/TrackerView";
import type {
  BackupImportSummary,
  CapabilitiesResponse,
  JobSpySystemStatus,
  NormalizedJob,
  PipelineStatus,
  SavedSearch,
  SearchRequest,
  SearchRunSummary,
  SiteExecutionStatus,
  TrackedJob,
  UserPreferences,
} from "./types/api";
import { DEFAULT_SEARCH_REQUEST } from "./types/api";
import { exportJobsClientSide } from "./utils/format";

const DEFAULT_CLIENT_FILTERS: ClientFilters = {
  query: "",
  dedupe: true,
  hasSalaryOnly: false,
  remoteOnly: false,
  minAnnualSalary: 0,
  sortBy: "newest",
  viewMode: "cards",
};

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("jobscan-theme");
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  const [activeTab, setActiveTab] = useState<NavTab>("discover");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [systemStatus, setSystemStatus] = useState<JobSpySystemStatus | null>(null);
  const [checkingUpstream, setCheckingUpstream] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updatePhase, setUpdatePhase] = useState<UpdatePhase>("idle");
  const [updateStatusText, setUpdateStatusText] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [request, setRequest] = useState<SearchRequest>(DEFAULT_SEARCH_REQUEST);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [siteStatuses, setSiteStatuses] = useState<SiteExecutionStatus[]>([]);
  const [rawJobs, setRawJobs] = useState<NormalizedJob[]>([]);
  const [extraColumnsDiscovered, setExtraColumnsDiscovered] = useState<string[]>([]);

  const [filters, setFilters] = useState<ClientFilters>(DEFAULT_CLIENT_FILTERS);
  const [activeSiteFilter, setActiveSiteFilter] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<NormalizedJob | null>(null);

  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [runHistory, setRunHistory] = useState<SearchRunSummary[]>([]);
  const [trackedJobs, setTrackedJobs] = useState<TrackedJob[]>([]);

  const [toast, setToast] = useState<string | null>(null);

  const unsubRef = useRef<(() => void) | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Theme sync
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    localStorage.setItem("jobscan-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  // Initial bootstrap: capabilities, engine status, preferences, history, presets, tracker
  const loadInitialData = useCallback(async () => {
    try {
      setBootError(null);
      const [caps, sys, prefs, presets, history, tracked] = await Promise.all([
        api.getCapabilities(),
        api.getSystemStatus(false),
        api.getPreferences(),
        api.listSavedSearches(),
        api.listSearchRuns(30),
        api.listTrackedJobs(),
      ]);
      setCapabilities(caps);
      setSystemStatus(sys);
      setSavedSearches(presets);
      setRunHistory(history);
      setTrackedJobs(tracked);

      if (prefs.updated_at) {
        // Restore user's persisted preferences, workbench query & proxy defaults
        setDarkMode(prefs.theme === "dark");
        setSidebarOpen(prefs.sidebar_open);
        setRequest({ ...DEFAULT_SEARCH_REQUEST, ...prefs.default_search_request });
        setFilters({ ...DEFAULT_CLIENT_FILTERS, ...prefs.client_filters });
      } else {
        // Fresh install: sync default sites from live capabilities
        const defaults = caps.sites.filter((s) => s.default_enabled).map((s) => s.id);
        if (defaults.length > 0) {
          setRequest((prev) => ({ ...prev, sites: defaults }));
        }
      }
      setPrefsHydrated(true);

      // Non-blocking background upstream update check on launch
      setCheckingUpstream(true);
      api
        .getSystemStatus(true)
        .then((remoteSys) => {
          setSystemStatus(remoteSys);
        })
        .catch(() => {
          // ignore offline GitHub check on startup
        })
        .finally(() => {
          setCheckingUpstream(false);
        });
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : "Could not connect to local JobScan backend on port 8000."
      );
    }
  }, []);

  useEffect(() => {
    loadInitialData();
    return () => {
      unsubRef.current?.();
    };
  }, [loadInitialData]);

  // Auto-persist workspace preferences & proxy/query defaults to local SQLite (debounced)
  useEffect(() => {
    if (!prefsHydrated) return;
    const handle = window.setTimeout(() => {
      const payload: UserPreferences = {
        theme: darkMode ? "dark" : "light",
        sidebar_open: sidebarOpen,
        default_search_request: request,
        client_filters: { ...filters, query: "" },
        updated_at: null,
      };
      api.savePreferences(payload).catch(() => {
        // ignore transient save error if backend is restarting
      });
    }, 600);
    return () => window.clearTimeout(handle);
  }, [prefsHydrated, darkMode, sidebarOpen, request, filters]);

  // Keyboard shortcuts: "/" focuses instant filter, "Escape" closes detail drawer or modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");

      if (e.key === "Escape") {
        if (backupModalOpen) setBackupModalOpen(false);
        else if (engineModalOpen) setEngineModalOpen(false);
        else if (selectedJob) setSelectedJob(null);
      } else if (e.key === "/" && !isInput && activeTab === "discover") {
        e.preventDefault();
        filterInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab, backupModalOpen, engineModalOpen, selectedJob]);

  const trackedMap = useMemo(
    () => new Map(trackedJobs.map((t) => [t.uid, t])),
    [trackedJobs]
  );

  // Execute live multi-board scrape + subscribe to SSE stream
  const runSearch = useCallback(
    async (reqToRun: SearchRequest) => {
      unsubRef.current?.();
      setActiveTab("discover");
      setIsRunning(true);
      setRawJobs([]);
      setSelectedJob(null);
      setActiveSiteFilter(null);
      setExtraColumnsDiscovered([]);
      setSiteStatuses(
        reqToRun.sites.map((site) => ({
          site,
          status: "pending",
          jobs_count: 0,
          duration_ms: null,
          error: null,
          warnings: [],
        }))
      );

      try {
        const summary = await api.startSearch(reqToRun);
        setActiveRunId(summary.run_id);
        setSiteStatuses(summary.site_statuses);

        const unsub = subscribeToSearchRun(summary.run_id, {
          onSnapshot: (detail) => {
            setSiteStatuses(detail.site_statuses);
            setRawJobs(detail.jobs);
            setExtraColumnsDiscovered(detail.extra_columns_discovered);
          },
          onSiteStarted: (site) => {
            setSiteStatuses((prev) =>
              prev.map((s) => (s.site === site ? { ...s, status: "running" } : s))
            );
          },
          onSiteResult: (payload) => {
            setSiteStatuses((prev) =>
              prev.map((s) =>
                s.site === payload.site_status.site ? payload.site_status : s
              )
            );
            setRawJobs((prev) => {
              const seen = new Set(prev.map((j) => j.uid));
              const merged = [...prev];
              for (const job of payload.jobs) {
                if (!seen.has(job.uid)) {
                  seen.add(job.uid);
                  merged.push(job);
                }
              }
              return merged;
            });
            if (payload.extra_columns_discovered.length > 0) {
              setExtraColumnsDiscovered(payload.extra_columns_discovered);
            }
          },
          onRunFinished: async (finalSummary) => {
            setSiteStatuses(finalSummary.site_statuses);
            setIsRunning(false);
            try {
              const history = await api.listSearchRuns(30);
              setRunHistory(history);
            } catch {
              // ignore history refresh failure
            }
            showToast(
              `Scrape finished: ${finalSummary.total_jobs} jobs across ${finalSummary.site_statuses.length} board(s)`
            );
          },
          onError: (msg) => {
            setIsRunning(false);
            showToast(msg);
          },
        });
        unsubRef.current = unsub;
      } catch (err) {
        setIsRunning(false);
        showToast(err instanceof Error ? err.message : "Failed to start scrape");
      }
    },
    [showToast]
  );

  const handleCancel = async () => {
    if (!activeRunId) return;
    try {
      await api.cancelSearch(activeRunId);
      showToast("Cancelling remaining boards...");
    } catch {
      // ignore
    }
  };

  // Client-side filtered, deduplicated, and sorted jobs
  const displayedJobs = useMemo(() => {
    let list = rawJobs;

    if (activeSiteFilter) {
      list = list.filter((j) => j.site === activeSiteFilter);
    }

    if (filters.dedupe) {
      const seen = new Set<string>();
      const unique: NormalizedJob[] = [];
      for (const job of list) {
        if (!seen.has(job.dedupe_key)) {
          seen.add(job.dedupe_key);
          unique.push(job);
        }
      }
      list = unique;
    }

    if (filters.hasSalaryOnly) {
      list = list.filter((j) => j.min_amount != null || j.max_amount != null);
    }

    if (filters.remoteOnly) {
      list = list.filter(
        (j) =>
          j.is_remote === true ||
          (j.work_from_home_type || "").toLowerCase().includes("remote")
      );
    }

    if (filters.minAnnualSalary > 0) {
      list = list.filter((j) => {
        const pay = j.annualized_max ?? j.annualized_min ?? 0;
        return pay >= filters.minAnnualSalary;
      });
    }

    const q = filters.query.trim().toLowerCase();
    if (q) {
      list = list.filter((j) => {
        const hay = [
          j.title,
          j.company || "",
          j.location || "",
          j.skills.join(" "),
          j.job_level || "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (filters.sortBy === "salary_desc") {
        const pa = a.annualized_max ?? a.annualized_min ?? -1;
        const pb = b.annualized_max ?? b.annualized_min ?? -1;
        return pb - pa;
      }
      if (filters.sortBy === "company_asc") {
        return (a.company || "zzz").localeCompare(b.company || "zzz");
      }
      if (filters.sortBy === "title_asc") {
        return a.title.localeCompare(b.title);
      }
      // newest
      return (b.date_posted || "0000-00-00").localeCompare(a.date_posted || "0000-00-00");
    });

    return sorted;
  }, [rawJobs, activeSiteFilter, filters]);

  // Saved Search Preset handlers
  const handleSavePreset = async (name: string) => {
    const saved = await api.createSavedSearch(name, request);
    setSavedSearches((prev) => [saved, ...prev]);
    showToast(`Saved preset "${saved.name}"`);
  };

  const handleDeleteSavedSearch = async (id: string) => {
    await api.deleteSavedSearch(id);
    setSavedSearches((prev) => prev.filter((s) => s.id !== id));
    showToast("Deleted saved preset");
  };

  // Run History handlers
  const handleOpenRun = async (runId: string) => {
    try {
      const detail = await api.getSearchRun(runId);
      setActiveRunId(detail.run_id);
      setRequest(detail.request);
      setSiteStatuses(detail.site_statuses);
      setRawJobs(detail.jobs);
      setExtraColumnsDiscovered(detail.extra_columns_discovered);
      setSelectedJob(null);
      setActiveSiteFilter(null);
      setActiveTab("discover");
      showToast(`Loaded ${detail.jobs.length} archived jobs`);
    } catch {
      showToast("Failed to load run");
    }
  };

  const handleDeleteRun = async (runId: string) => {
    await api.deleteSearchRun(runId);
    setRunHistory((prev) => prev.filter((r) => r.run_id !== runId));
    showToast("Removed run from history");
  };

  // Tracker handlers
  const handleToggleSaveJob = async (job: NormalizedJob) => {
    if (trackedMap.has(job.uid)) {
      await api.deleteTrackedJob(job.uid);
      setTrackedJobs((prev) => prev.filter((t) => t.uid !== job.uid));
      showToast("Removed from tracker");
    } else {
      const created = await api.upsertTrackedJob(job, "saved", "");
      setTrackedJobs((prev) => [created, ...prev.filter((t) => t.uid !== job.uid)]);
      showToast("Saved to tracker");
    }
  };

  const handleSaveJobStatus = async (
    job: NormalizedJob,
    status: PipelineStatus,
    notes: string
  ) => {
    const updated = await api.upsertTrackedJob(job, status, notes);
    setTrackedJobs((prev) => [updated, ...prev.filter((t) => t.uid !== job.uid)]);
  };

  const handlePatchTrackedStatus = async (uid: string, status: PipelineStatus) => {
    const updated = await api.patchTrackedJob(uid, { pipeline_status: status });
    setTrackedJobs((prev) => prev.map((t) => (t.uid === uid ? updated : t)));
  };

  const handleDeleteTracked = async (uid: string) => {
    await api.deleteTrackedJob(uid);
    setTrackedJobs((prev) => prev.filter((t) => t.uid !== uid));
    showToast("Removed from tracker");
  };

  // Upstream GitHub Check
  const handleCheckUpstream = async () => {
    setCheckingUpstream(true);
    try {
      const updated = await api.getSystemStatus(true);
      setSystemStatus(updated);
      if (updated.upstream?.update_available) {
        setUpdateBannerDismissed(false);
      }
    } finally {
      setCheckingUpstream(false);
    }
  };

  // One-click Update JobSpy & Restart Backend flow
  const handleUpdateAndRestart = async () => {
    setEngineModalOpen(true);
    setUpdatePhase("triggering");
    setUpdateStatusText("Sending update request to local JobScan backend...");

    try {
      const res = await api.triggerJobSpyUpdate();

      if (res.mode === "supervised_restart") {
        setUpdatePhase("restarting");
        setUpdateStatusText(
          "Backend stopped to pull speedyapply/JobSpy, sync dependencies, run contract tests, and restart..."
        );

        const prevBootId = res.previous_boot_id;
        const deadline = Date.now() + 180_000; // up to 3 min if new deps download
        let restarted = false;

        // Give supervisor time to tear down previous process before first poll
        await new Promise((r) => setTimeout(r, 1400));

        while (Date.now() < deadline) {
          try {
            const health = await api.getHealth();
            if (health.status === "ok" && health.boot_id && health.boot_id !== prevBootId) {
              restarted = true;
              break;
            }
          } catch {
            // Backend is restarting / updating — expected while polling
          }
          await new Promise((r) => setTimeout(r, 1200));
        }

        if (!restarted) {
          setUpdatePhase("failed");
          setUpdateStatusText(
            "Timed out waiting for the restarted backend. Check the JobScan terminal window."
          );
          return;
        }

        const [newCaps, newSys] = await Promise.all([
          api.getCapabilities(),
          api.getSystemStatus(true),
        ]);
        setCapabilities(newCaps);
        setSystemStatus(newSys);
        setUpdateBannerDismissed(true);
        setUpdatePhase("completed");
        setUpdateStatusText(null);
        showToast(
          newSys.last_update?.message ||
            `Backend restarted on JobSpy v${newSys.installed_version}`
        );
      } else {
        // Unsupervised fallback
        const [newCaps, newSys] = await Promise.all([
          api.getCapabilities(),
          api.getSystemStatus(true),
        ]);
        setCapabilities(newCaps);
        setSystemStatus(newSys);
        setUpdatePhase(res.result?.success === false ? "failed" : "completed");
        setUpdateStatusText(res.message);
        showToast(res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update JobSpy";
      setUpdatePhase("failed");
      setUpdateStatusText(msg);
      showToast(msg);
    }
  };

  const handleBackupImported = async (summary: BackupImportSummary) => {
    const [presets, history, tracked] = await Promise.all([
      api.listSavedSearches(),
      api.listSearchRuns(30),
      api.listTrackedJobs(),
    ]);
    setSavedSearches(presets);
    setRunHistory(history);
    setTrackedJobs(tracked);

    const p = summary.preferences;
    setDarkMode(p.theme === "dark");
    setSidebarOpen(p.sidebar_open);
    setRequest({ ...DEFAULT_SEARCH_REQUEST, ...p.default_search_request });
    setFilters({ ...DEFAULT_CLIENT_FILTERS, ...p.client_filters });
    showToast(
      `Restored backup: ${summary.saved_searches_imported} preset(s), ${summary.tracked_jobs_imported} tracked job(s)`
    );
  };

  const handleExport = (format: "csv" | "json" | "jsonl") => {
    if (displayedJobs.length === 0) return;
    // Export the exact currently-filtered view cleanly
    exportJobsClientSide(
      displayedJobs,
      format,
      `jobscan-${activeRunId || "results"}`
    );
    showToast(`Exported ${displayedJobs.length} jobs as ${format.toUpperCase()}`);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        trackedCount={trackedJobs.length}
        historyCount={savedSearches.length + runHistory.length}
        systemStatus={systemStatus}
        onOpenEngineModal={() => setEngineModalOpen(true)}
        onOpenBackupModal={() => setBackupModalOpen(true)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />

      {bootError && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-6 py-2.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>
              Backend offline: {bootError} — Launch locally via{" "}
              <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono dark:bg-rose-900">
                Launch JobScan.bat
              </code>{" "}
              or{" "}
              <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono dark:bg-rose-900">
                .\scripts\start.ps1
              </code>
            </span>
          </div>
          <button
            type="button"
            onClick={loadInitialData}
            className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Automatic Upstream Update Banner (gives user choice to Review, Update & Restart, or Dismiss) */}
      {!bootError &&
        !updateBannerDismissed &&
        systemStatus?.upstream?.update_available &&
        updatePhase !== "triggering" &&
        updatePhase !== "restarting" && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/90 bg-amber-50/90 px-6 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <ArrowUpCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <span className="font-semibold">Upstream JobSpy update available</span>
                {systemStatus.upstream.commits_behind != null && (
                  <span>
                    {" "}
                    ({systemStatus.upstream.commits_behind} new commit
                    {systemStatus.upstream.commits_behind === 1 ? "" : "s"} on{" "}
                    <span className="font-mono">speedyapply/JobSpy</span>)
                  </span>
                )}
                {systemStatus.upstream.recent_commits[0]?.message && (
                  <span className="hidden text-amber-800/80 dark:text-amber-200/80 lg:inline">
                    {" "}
                    — Latest: &ldquo;{systemStatus.upstream.recent_commits[0].message}&rdquo;
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEngineModalOpen(true)}
                className="rounded-lg border border-amber-300/80 bg-white/80 px-2.5 py-1 font-medium text-amber-900 hover:bg-white dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
              >
                Review Changes
              </button>
              <button
                type="button"
                onClick={handleUpdateAndRestart}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                {systemStatus.supervised ? "Update & Restart" : "Update Now"}
              </button>
              <button
                type="button"
                onClick={() => setUpdateBannerDismissed(true)}
                aria-label="Dismiss update notification"
                className="rounded p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300 dark:hover:bg-amber-900/60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Live Reconnecting Banner during Update & Restart */}
      {(updatePhase === "triggering" || updatePhase === "restarting") && (
        <div className="flex items-center justify-center gap-2.5 border-b border-indigo-200 bg-indigo-600 px-6 py-2 text-xs font-medium text-white">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>
            {updateStatusText || "Updating upstream JobSpy and restarting backend..."}
          </span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {activeTab === "discover" && (
          <>
            {/* Left Workbench Sidebar */}
            {sidebarOpen && (
              <div className="w-[330px] shrink-0 overflow-hidden xl:w-[355px]">
                <SearchWorkbench
                  capabilities={capabilities}
                  request={request}
                  onChange={setRequest}
                  onRun={() => runSearch(request)}
                  onCancel={handleCancel}
                  onSavePreset={handleSavePreset}
                  isRunning={isRunning}
                />
              </div>
            )}

            {/* Center Results Workspace */}
            <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
              <div className="space-y-4 p-4 sm:p-5">
                {/* Sidebar Collapse Toggle + Header */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSidebarOpen((v) => !v)}
                      title={sidebarOpen ? "Collapse query workbench" : "Expand query workbench"}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      {sidebarOpen ? (
                        <PanelLeftClose className="h-4 w-4" />
                      ) : (
                        <PanelLeftOpen className="h-4 w-4" />
                      )}
                    </button>
                    <div>
                      <h1 className="text-sm font-bold text-slate-900 dark:text-white">
                        {rawJobs.length > 0 || isRunning
                          ? `Results for "${request.search_term || "All Roles"}"`
                          : "Live Job Discovery"}
                      </h1>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {request.location || request.country_indeed.toUpperCase()} ·{" "}
                        {request.sites.length} board{request.sites.length === 1 ? "" : "s"} selected
                      </p>
                    </div>
                  </div>
                </div>

                {/* Live Per-Board Progress & Diagnostics */}
                <SiteProgressBar
                  statuses={siteStatuses}
                  siteCapabilities={capabilities?.sites ?? []}
                  activeSiteFilter={activeSiteFilter}
                  onSelectSiteFilter={setActiveSiteFilter}
                />

                {/* Analytics Overview */}
                <AnalyticsStrip
                  jobs={displayedJobs}
                  rawTotal={rawJobs.length}
                  siteCapabilities={capabilities?.sites ?? []}
                />

                {/* Instant Client-Side Filter Toolbar */}
                {(rawJobs.length > 0 || isRunning) && (
                  <ResultsToolbar
                    filters={filters}
                    onChange={setFilters}
                    onExport={handleExport}
                    extraColumnsDiscovered={extraColumnsDiscovered}
                    disabled={displayedJobs.length === 0}
                    filterInputRef={filterInputRef}
                  />
                )}

                {/* Results List or Empty State */}
                {displayedJobs.length > 0 ? (
                  <JobList
                    jobs={displayedJobs}
                    viewMode={filters.viewMode}
                    selectedUid={selectedJob?.uid ?? null}
                    onSelect={setSelectedJob}
                    trackedMap={trackedMap}
                    onToggleSave={handleToggleSaveJob}
                    siteCapabilities={capabilities?.sites ?? []}
                  />
                ) : !isRunning && rawJobs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-20 text-center dark:border-slate-800 dark:bg-slate-900/40">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                      <Compass className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                      Ready to scrape live job boards
                    </h2>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Configure your query, location, and target boards in the Query Workbench and hit{" "}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Scrape Boards
                      </span>
                      . Results stream in live as each job board completes.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      {[
                        {
                          label: "Remote Software Engineer (US)",
                          patch: {
                            search_term: "software engineer",
                            location: "United States",
                            is_remote: true,
                            sites: ["indeed", "linkedin"],
                            hours_old: 72,
                          },
                        },
                        {
                          label: "AI / ML Engineer · San Francisco",
                          patch: {
                            search_term: '"machine learning" OR "AI engineer"',
                            location: "San Francisco, CA",
                            is_remote: false,
                            sites: ["indeed", "linkedin"],
                            hours_old: 168,
                          },
                        },
                        {
                          label: "Product Designer · New York",
                          patch: {
                            search_term: "product designer",
                            location: "New York, NY",
                            is_remote: false,
                            sites: ["indeed", "linkedin"],
                            hours_old: 168,
                          },
                        },
                      ].map((sample) => (
                        <button
                          key={sample.label}
                          type="button"
                          onClick={() => {
                            const next = { ...request, ...sample.patch };
                            setRequest(next);
                            runSearch(next);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-all hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                          {sample.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : !isRunning && rawJobs.length > 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
                    All {rawJobs.length} scraped postings were hidden by your current instant filters.{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setFilters(DEFAULT_CLIENT_FILTERS);
                        setActiveSiteFilter(null);
                      }}
                      className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : null}
              </div>
            </main>

            {/* Right Split-Pane Job Detail Drawer */}
            {selectedJob && (
              <div className="w-[420px] shrink-0 overflow-hidden xl:w-[480px]">
                <JobDetailDrawer
                  job={selectedJob}
                  tracked={trackedMap.get(selectedJob.uid)}
                  siteCapabilities={capabilities?.sites ?? []}
                  onClose={() => setSelectedJob(null)}
                  onSaveStatus={handleSaveJobStatus}
                  onUnsave={handleDeleteTracked}
                />
              </div>
            )}
          </>
        )}

        {activeTab === "tracker" && (
          <>
            <div className="flex-1 overflow-y-auto">
              <TrackerView
                trackedJobs={trackedJobs}
                siteCapabilities={capabilities?.sites ?? []}
                onSelectJob={setSelectedJob}
                onUpdateStatus={handlePatchTrackedStatus}
                onDelete={handleDeleteTracked}
              />
            </div>
            {selectedJob && (
              <div className="w-[420px] shrink-0 overflow-hidden xl:w-[480px]">
                <JobDetailDrawer
                  job={selectedJob}
                  tracked={trackedMap.get(selectedJob.uid)}
                  siteCapabilities={capabilities?.sites ?? []}
                  onClose={() => setSelectedJob(null)}
                  onSaveStatus={handleSaveJobStatus}
                  onUnsave={handleDeleteTracked}
                />
              </div>
            )}
          </>
        )}

        {activeTab === "history" && (
          <div className="flex-1 overflow-y-auto">
            <HistoryPresetsView
              savedSearches={savedSearches}
              runs={runHistory}
              onLoadRequest={(req) => {
                setRequest(req);
                setActiveTab("discover");
                showToast("Loaded preset into Query Workbench");
              }}
              onRunRequest={(req) => {
                setRequest(req);
                runSearch(req);
              }}
              onDeleteSavedSearch={handleDeleteSavedSearch}
              onOpenRun={handleOpenRun}
              onDeleteRun={handleDeleteRun}
            />
          </div>
        )}
      </div>

      {/* Portable Backup & Restore Modal */}
      <BackupRestoreModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        proxyCount={request.proxies.length}
        presetsCount={savedSearches.length}
        trackedCount={trackedJobs.length}
        runsCount={runHistory.length}
        onImportComplete={handleBackupImported}
        onExportTriggered={() => showToast("Backup downloaded")}
      />

      {/* Engine Status & Upstream Sync Modal */}
      <EngineStatusModal
        open={engineModalOpen}
        onClose={() => setEngineModalOpen(false)}
        status={systemStatus}
        capabilities={capabilities}
        onCheckUpstream={handleCheckUpstream}
        checkingUpstream={checkingUpstream}
        onUpdateAndRestart={handleUpdateAndRestart}
        updatePhase={updatePhase}
        updateStatusText={updateStatusText}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl dark:bg-slate-100 dark:text-slate-900">
          {toast}
        </div>
      )}
    </div>
  );
}
