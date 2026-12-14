import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from "lucide-react";
import type { SiteCapability, SiteExecutionStatus } from "../types/api";
import { formatDuration } from "../utils/format";

interface SiteProgressBarProps {
  statuses: SiteExecutionStatus[];
  siteCapabilities: SiteCapability[];
  activeSiteFilter: string | null;
  onSelectSiteFilter: (site: string | null) => void;
}

export function SiteProgressBar({
  statuses,
  siteCapabilities,
  activeSiteFilter,
  onSelectSiteFilter,
}: SiteProgressBarProps) {
  if (statuses.length === 0) return null;

  const capMap = new Map(siteCapabilities.map((s) => [s.id, s]));
  const diagnostics = statuses.filter((s) => s.error || s.warnings.length > 0);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {statuses.map((st) => {
          const cap = capMap.get(st.site);
          const label = cap?.label || st.site;
          const selected = activeSiteFilter === st.site;

          return (
            <button
              key={st.site}
              type="button"
              onClick={() => onSelectSiteFilter(selected ? null : st.site)}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                selected
                  ? "border-indigo-500 bg-indigo-50 text-indigo-900 ring-2 ring-indigo-500/20 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100"
                  : st.status === "failed"
                    ? "border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
                    : st.warnings.length > 0
                      ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              {st.status === "running" && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
              )}
              {st.status === "pending" && <Clock className="h-3.5 w-3.5 text-slate-400" />}
              {st.status === "completed" &&
                (st.warnings.length > 0 ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                ))}
              {st.status === "failed" && <XCircle className="h-3.5 w-3.5 text-rose-500" />}
              {st.status === "cancelled" && <XCircle className="h-3.5 w-3.5 text-slate-400" />}

              <span>{label}</span>

              <span className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px] font-semibold dark:bg-white/10">
                {st.jobs_count}
              </span>

              {st.duration_ms != null && (
                <span className="font-mono text-[10px] text-slate-400">
                  {formatDuration(st.duration_ms)}
                </span>
              )}
            </button>
          );
        })}

        {activeSiteFilter && (
          <button
            type="button"
            onClick={() => onSelectSiteFilter(null)}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Show all boards
          </button>
        )}
      </div>

      {/* Per-board error / warning diagnostic callouts */}
      {diagnostics.length > 0 && (
        <div className="space-y-1.5">
          {diagnostics.map((d) => {
            const label = capMap.get(d.site)?.label || d.site;
            return (
              <div key={d.site} className="space-y-1">
                {d.error && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                    <div>
                      <span className="font-semibold">{label}:</span> {d.error}
                      {d.error.includes("429") && (
                        <span className="ml-1.5 text-rose-700/80 dark:text-rose-300/80">
                          — Tip: Wait ~60s, reduce Results/Board, or add proxies under Advanced Settings.
                        </span>
                      )}
                    </div>
                  </div>
                )}
                {d.warnings.map((w, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <div>
                      <span className="font-semibold">{label}:</span> {w}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
