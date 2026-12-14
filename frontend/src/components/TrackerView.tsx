import { useMemo, useState } from "react";
import {
  Bookmark,
  Download,
  ExternalLink,
  MapPin,
  Search,
  Trash2,
} from "lucide-react";
import type {
  NormalizedJob,
  PipelineStatus,
  SiteCapability,
  TrackedJob,
} from "../types/api";
import {
  PIPELINE_META,
  exportJobsClientSide,
  formatSalary,
  formatTimestamp,
} from "../utils/format";

interface TrackerViewProps {
  trackedJobs: TrackedJob[];
  siteCapabilities: SiteCapability[];
  onSelectJob: (job: NormalizedJob) => void;
  onUpdateStatus: (uid: string, status: PipelineStatus) => Promise<void>;
  onDelete: (uid: string) => Promise<void>;
}

const STATUSES: ("all" | PipelineStatus)[] = [
  "all",
  "saved",
  "applied",
  "interview",
  "offer",
  "rejected",
];

export function TrackerView({
  trackedJobs,
  siteCapabilities,
  onSelectJob,
  onUpdateStatus,
  onDelete,
}: TrackerViewProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | PipelineStatus>("all");
  const [query, setQuery] = useState("");

  const capMap = useMemo(
    () => new Map(siteCapabilities.map((s) => [s.id, s])),
    [siteCapabilities]
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: trackedJobs.length };
    for (const t of trackedJobs) {
      map[t.pipeline_status] = (map[t.pipeline_status] || 0) + 1;
    }
    return map;
  }, [trackedJobs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trackedJobs.filter((t) => {
      if (statusFilter !== "all" && t.pipeline_status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.job.title.toLowerCase().includes(q) ||
        (t.job.company || "").toLowerCase().includes(q) ||
        (t.job.location || "").toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
      );
    });
  }, [trackedJobs, statusFilter, query]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Application Tracker
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Stored locally in SQLite — your saved jobs and notes stay intact across JobSpy updates.
          </p>
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() =>
              exportJobsClientSide(
                filtered.map((t) => t.job),
                "csv",
                `jobscan-tracker-${statusFilter}`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV ({filtered.length})
          </button>
        )}
      </div>

      {/* Status Filter Pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((st) => {
            const active = statusFilter === st;
            const label = st === "all" ? "All" : PIPELINE_META[st].label;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] font-semibold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {counts[st] || 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved jobs or notes..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 py-16 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <Bookmark className="h-9 w-9 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
            No tracked jobs here yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Bookmark any posting from the Discover workbench to track applications, interviews, and private notes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const salary = formatSalary(item.job, true);
            const cap = capMap.get(item.job.site);
            return (
              <div
                key={item.uid}
                onClick={() => onSelectJob(item.job)}
                className="cursor-pointer rounded-xl border border-slate-200/80 bg-white p-4 transition-all hover:border-indigo-300 hover:shadow-xs dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-indigo-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {item.job.title}
                    </h3>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.job.company || "Confidential"}
                      </span>
                      {item.job.location && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />
                          {item.job.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <select
                      value={item.pipeline_status}
                      onChange={(e) =>
                        onUpdateStatus(item.uid, e.target.value as PipelineStatus)
                      }
                      className={`rounded-lg border-0 px-2 py-1 text-[11px] font-semibold focus:outline-none ${PIPELINE_META[item.pipeline_status].bg} ${PIPELINE_META[item.pipeline_status].text}`}
                    >
                      {(["saved", "applied", "interview", "offer", "rejected"] as PipelineStatus[]).map(
                        (s) => (
                          <option key={s} value={s} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                            {PIPELINE_META[s].label}
                          </option>
                        )
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => onDelete(item.uid)}
                      title="Remove from tracker"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {cap?.label || item.job.site}
                  </span>
                  {salary && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {salary}
                    </span>
                  )}
                  <span className="ml-auto text-slate-400">
                    Updated {formatTimestamp(item.updated_at)}
                  </span>
                </div>

                {item.notes && (
                  <p className="mt-2.5 line-clamp-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:bg-slate-950/70 dark:text-slate-400">
                    {item.notes}
                  </p>
                )}

                <div
                  className="mt-3 flex items-center justify-end gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-800/80"
                  onClick={(e) => e.stopPropagation()}
                >
                  <a
                    href={item.job.job_url_direct || item.job.job_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Open Posting
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
