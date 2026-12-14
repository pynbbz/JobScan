import {
  Bookmark,
  Clock,
  FolderOpen,
  History,
  Play,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { SavedSearch, SearchRequest, SearchRunSummary } from "../types/api";
import { formatTimestamp } from "../utils/format";

interface HistoryPresetsViewProps {
  savedSearches: SavedSearch[];
  runs: SearchRunSummary[];
  onLoadRequest: (req: SearchRequest) => void;
  onRunRequest: (req: SearchRequest) => void;
  onDeleteSavedSearch: (id: string) => Promise<void>;
  onOpenRun: (runId: string) => Promise<void>;
  onDeleteRun: (runId: string) => Promise<void>;
}

export function HistoryPresetsView({
  savedSearches,
  runs,
  onLoadRequest,
  onRunRequest,
  onDeleteSavedSearch,
  onOpenRun,
  onDeleteRun,
}: HistoryPresetsViewProps) {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 lg:grid-cols-2">
      {/* Saved Search Presets */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Saved Query Presets ({savedSearches.length})
          </h2>
        </div>

        {savedSearches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            Save any query configuration from the Query Workbench using the bookmark icon to re-run it with one click.
          </div>
        ) : (
          <div className="space-y-2.5">
            {savedSearches.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.request.search_term || "(any role)"}
                      </span>
                      {item.request.location ? ` · ${item.request.location}` : ""}
                      {item.request.is_remote ? " · Remote" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedSearch(item.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1">
                  {item.request.sites.map((s) => (
                    <span
                      key={s}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    >
                      {s}
                    </span>
                  ))}
                  {item.request.hours_old && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      ≤{item.request.hours_old}h
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRunRequest(item.request)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadRequest(item.request)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Edit in Workbench
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Past Scrape Runs */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Recent Scrape Runs ({runs.length})
          </h2>
        </div>

        {runs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            Completed scrapes are automatically archived locally so you can reopen results instantly without re-scraping.
          </div>
        ) : (
          <div className="space-y-2.5">
            {runs.map((run) => (
              <div
                key={run.run_id}
                className="rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {run.request.search_term || "General Search"}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          run.status === "completed"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : run.status === "partial"
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                        }`}
                      >
                        {run.status}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{run.request.location || run.request.country_indeed.toUpperCase()}</span>
                      <span>·</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {run.total_jobs} jobs
                      </span>
                      {run.jobspy_version && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[11px]">
                            JobSpy v{run.jobspy_version}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteRun(run.run_id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatTimestamp(run.created_at)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenRun(run.run_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Reopen Results
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunRequest(run.request)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Play className="h-3 w-3" />
                      Re-scrape
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
