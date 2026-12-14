import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ExternalLink,
  GitBranch,
  GitCommit,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type { CapabilitiesResponse, JobSpySystemStatus } from "../types/api";
import { formatTimestamp } from "../utils/format";

export type UpdatePhase =
  | "idle"
  | "triggering"
  | "restarting"
  | "completed"
  | "failed";

interface EngineStatusModalProps {
  open: boolean;
  onClose: () => void;
  status: JobSpySystemStatus | null;
  capabilities: CapabilitiesResponse | null;
  onCheckUpstream: () => Promise<void>;
  checkingUpstream: boolean;
  onUpdateAndRestart: () => Promise<void>;
  updatePhase: UpdatePhase;
  updateStatusText: string | null;
}

export function EngineStatusModal({
  open,
  onClose,
  status,
  capabilities,
  onCheckUpstream,
  checkingUpstream,
  onUpdateAndRestart,
  updatePhase,
  updateStatusText,
}: EngineStatusModalProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  if (!open) return null;

  const updateCommand = ".\\scripts\\update-jobspy.ps1";
  const isUpdating = updatePhase === "triggering" || updatePhase === "restarting";

  const copyCommand = () => {
    navigator.clipboard.writeText(updateCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const health = status?.contract_health;
  const upstream = status?.upstream;
  const lastUpdate = status?.last_update;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                JobSpy Engine & Upstream Sync
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Decoupled Anti-Corruption Adapter · Contract v{status?.contract_version || "1.0.0"}
                {status?.supervised ? " · Auto-Restart Ready" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isUpdating}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Active Update Progress Banner */}
          {isUpdating && (
            <div className="flex items-start gap-3 rounded-xl border border-indigo-300 bg-indigo-50 p-4 text-xs text-indigo-950 dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-100">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600 dark:text-indigo-400" />
              <div className="space-y-1">
                <div className="font-semibold">
                  Updating upstream JobSpy & restarting local engine...
                </div>
                <p className="text-indigo-800/80 dark:text-indigo-200/80">
                  {updateStatusText ||
                    "Pulling latest commits, syncing Python dependencies, running frontend contract tests, and restarting backend."}
                </p>
                <p className="text-[11px] text-indigo-700/70 dark:text-indigo-300/70">
                  Keep this tab open — JobScan will reconnect automatically once the restarted backend is ready.
                </p>
              </div>
            </div>
          )}

          {/* Installed Engine Summary */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="text-[11px] font-medium text-slate-500">Installed Version</div>
              <div className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
                v{status?.installed_version || "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Mode: <span className="font-mono">{status?.install_mode || "—"}</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="text-[11px] font-medium text-slate-500">Local Vendor Git</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                <GitCommit className="h-4 w-4 text-indigo-500" />
                {status?.git_commit_short || "N/A"}
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                <GitBranch className="h-3 w-3" />
                {status?.git_branch || "detached"}
                {status?.git_dirty === false && (
                  <span className="ml-1 text-emerald-600 dark:text-emerald-400">· clean</span>
                )}
                {status?.git_dirty === true && (
                  <span className="ml-1 text-amber-600 dark:text-amber-400">· modified</span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="text-[11px] font-medium text-slate-500">Frontend Contract</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                {health?.healthy ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                    <span className="text-emerald-700 dark:text-emerald-400">Compatible</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-rose-500" />
                    <span className="text-rose-600">Attention Needed</span>
                  </>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {health?.detected_sites_count ?? 0} boards · {health?.detected_params_count ?? 0} params
              </div>
            </div>
          </div>

          {status?.git_commit_message && (
            <div className="rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-xs dark:border-slate-800">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Installed Commit:{" "}
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {status.git_commit_message}
              </span>
              {status.git_commit_date && (
                <span className="ml-2 text-[11px] text-slate-400">
                  ({formatTimestamp(status.git_commit_date)})
                </span>
              )}
            </div>
          )}

          {/* Upstream GitHub Check + One-Click Update & Restart */}
          <div className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Upstream GitHub (speedyapply/JobSpy)
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Automatically checked on launch. Updates verify contract tests with auto-rollback protection.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={checkingUpstream || isUpdating}
                  onClick={onCheckUpstream}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${checkingUpstream ? "animate-spin" : ""}`}
                  />
                  {checkingUpstream ? "Checking..." : "Check Now"}
                </button>

                <button
                  type="button"
                  disabled={isUpdating || status?.git_dirty === true}
                  onClick={onUpdateAndRestart}
                  title={
                    status?.supervised
                      ? "Pulls latest JobSpy, syncs deps, runs contract tests, and restarts automatically"
                      : "Pulls latest JobSpy, syncs deps, and runs contract tests"
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50 ${
                    upstream?.update_available
                      ? "bg-indigo-600 hover:bg-indigo-700"
                      : "bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600"
                  }`}
                >
                  {isUpdating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                  )}
                  {status?.supervised ? "Update & Restart" : "Run Update"}
                </button>
              </div>
            </div>

            {upstream && (
              <div className="mt-3 space-y-2.5">
                {!upstream.reachable ? (
                  <div className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    {upstream.error || "Could not reach GitHub API."}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {upstream.update_available ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Update available
                          {upstream.commits_behind != null
                            ? ` (${upstream.commits_behind} new commit${upstream.commits_behind === 1 ? "" : "s"})`
                            : ""}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Up to date with origin/main
                        </span>
                      )}

                      {upstream.latest_release_tag && (
                        <a
                          href={
                            upstream.latest_release_url ||
                            "https://github.com/speedyapply/JobSpy/releases"
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          Latest Release: {upstream.latest_release_tag}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {upstream.recent_commits.length > 0 && (
                      <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                        {upstream.recent_commits.map((c) => {
                          const isCurrent = c.sha === status?.git_commit;
                          return (
                            <div
                              key={c.sha}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <a
                                  href={c.url || "#"}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="shrink-0 font-mono font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                                >
                                  {c.short_sha}
                                </a>
                                <span className="truncate text-slate-700 dark:text-slate-300">
                                  {c.message}
                                </span>
                                {isCurrent && (
                                  <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.2 text-[9px] font-bold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                                    INSTALLED
                                  </span>
                                )}
                              </div>
                              <span className="shrink-0 text-[10px] text-slate-400">
                                {c.date ? c.date.slice(0, 10) : ""}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Last Update Report */}
          {lastUpdate && (
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                lastUpdate.success
                  ? "border-emerald-200 bg-emerald-50/60 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
                  : "border-rose-200 bg-rose-50/70 text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-100"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  {lastUpdate.success ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : lastUpdate.rolled_back ? (
                    <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <div>
                    <div className="font-semibold">
                      Last Update ({formatTimestamp(lastUpdate.timestamp)})
                    </div>
                    <p className="mt-0.5 opacity-90">{lastUpdate.message}</p>
                    {(lastUpdate.new_sites.length > 0 ||
                      lastUpdate.new_params.length > 0 ||
                      lastUpdate.new_fields.length > 0) && (
                      <div className="mt-1.5 space-y-0.5 text-[11px]">
                        {lastUpdate.new_sites.length > 0 && (
                          <div>+ New boards: {lastUpdate.new_sites.join(", ")}</div>
                        )}
                        {lastUpdate.new_params.length > 0 && (
                          <div>+ New params: {lastUpdate.new_params.join(", ")}</div>
                        )}
                        {lastUpdate.new_fields.length > 0 && (
                          <div>+ New columns: {lastUpdate.new_fields.join(", ")}</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {lastUpdate.logs && (
                  <button
                    type="button"
                    onClick={() => setShowLogs((v) => !v)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-black/5 px-2 py-1 text-[11px] font-medium hover:bg-black/10 dark:bg-white/10"
                  >
                    Logs
                    {showLogs ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>

              {showLogs && lastUpdate.logs && (
                <pre className="mt-2.5 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[10px] leading-relaxed text-slate-200">
                  {lastUpdate.logs}
                </pre>
              )}
            </div>
          )}

          {/* Runtime Introspected Capabilities */}
          <div className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Live Runtime Introspection (Zero Frontend Hardcoding)
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {capabilities?.sites.length ?? 0}
                </div>
                <div className="text-[11px] text-slate-500">Job Boards</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {capabilities?.countries.length ?? 0}
                </div>
                <div className="text-[11px] text-slate-500">Countries</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {capabilities?.supported_params.length ?? 0}
                </div>
                <div className="text-[11px] text-slate-500">scrape_jobs Params</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {capabilities?.job_post_fields.length ?? 0}
                </div>
                <div className="text-[11px] text-slate-500">JobPost Columns</div>
              </div>
            </div>

            {health &&
              (health.newly_discovered_sites.length > 0 ||
                health.newly_discovered_params.length > 0 ||
                health.newly_discovered_fields.length > 0) && (
                <div className="mt-3 flex items-start gap-2 rounded-lg bg-violet-50 p-2.5 text-xs text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      Auto-Discovered Upstream Additions Active in UI:
                    </div>
                    {health.newly_discovered_sites.length > 0 && (
                      <div>Boards: {health.newly_discovered_sites.join(", ")}</div>
                    )}
                    {health.newly_discovered_params.length > 0 && (
                      <div>Params: {health.newly_discovered_params.join(", ")}</div>
                    )}
                    {health.newly_discovered_fields.length > 0 && (
                      <div>Fields: {health.newly_discovered_fields.join(", ")}</div>
                    )}
                  </div>
                </div>
              )}
          </div>

          {/* CLI Alternative */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Terminal className="h-3.5 w-3.5" />
                CLI Equivalent (optional)
              </div>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {copiedCmd ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-[11px] text-slate-200">
              {updateCommand}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
