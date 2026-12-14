import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ExternalLink,
  MapPin,
  Star,
  Wifi,
} from "lucide-react";
import type { NormalizedJob, SiteCapability, TrackedJob } from "../types/api";
import {
  PIPELINE_META,
  companyInitials,
  formatRelativeDate,
  formatSalary,
} from "../utils/format";
import type { ViewMode } from "./ResultsToolbar";

interface JobListProps {
  jobs: NormalizedJob[];
  viewMode: ViewMode;
  selectedUid: string | null;
  onSelect: (job: NormalizedJob) => void;
  trackedMap: Map<string, TrackedJob>;
  onToggleSave: (job: NormalizedJob) => void;
  siteCapabilities: SiteCapability[];
}

export function JobList({
  jobs,
  viewMode,
  selectedUid,
  onSelect,
  trackedMap,
  onToggleSave,
  siteCapabilities,
}: JobListProps) {
  const capMap = new Map(siteCapabilities.map((s) => [s.id, s]));

  if (jobs.length === 0) {
    return null;
  }

  if (viewMode === "table") {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-3.5 py-2.5">Role & Company</th>
                <th className="px-3 py-2.5">Location</th>
                <th className="px-3 py-2.5">Compensation</th>
                <th className="px-3 py-2.5">Board</th>
                <th className="px-3 py-2.5">Posted</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {jobs.map((job) => {
                const cap = capMap.get(job.site);
                const salary = formatSalary(job, true);
                const tracked = trackedMap.get(job.uid);
                const selected = selectedUid === job.uid;

                return (
                  <tr
                    key={job.uid}
                    onClick={() => onSelect(job)}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-indigo-50/70 dark:bg-indigo-950/40"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <td className="max-w-[320px] px-3.5 py-2.5">
                      <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {job.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">{job.company || "Confidential"}</span>
                        {job.company_rating != null && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                            <Star className="h-2.5 w-2.5 fill-current" />
                            {job.company_rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[200px] px-3 py-2.5 text-slate-600 dark:text-slate-300">
                      <div className="truncate">{job.location || "—"}</div>
                      {job.is_remote && (
                        <span className="mt-0.5 inline-block rounded bg-sky-50 px-1.5 py-0.2 text-[10px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                          Remote
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px]">
                      {salary ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {salary}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: cap?.accent_color || "#6366f1" }}
                        />
                        {cap?.label || job.site}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-500 dark:text-slate-400">
                      {formatRelativeDate(job.date_posted)}
                    </td>
                    <td
                      className="whitespace-nowrap px-3 py-2.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleSave(job)}
                          title={tracked ? "Remove from tracker" : "Save to tracker"}
                          className={`rounded-md p-1.5 transition-colors ${
                            tracked
                              ? "text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950"
                              : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          }`}
                        >
                          {tracked ? (
                            <BookmarkCheck className="h-4 w-4" />
                          ) : (
                            <Bookmark className="h-4 w-4" />
                          )}
                        </button>
                        {job.job_url && (
                          <a
                            href={job.job_url_direct || job.job_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open posting"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Rich Cards View
  return (
    <div className="space-y-2.5">
      {jobs.map((job) => {
        const cap = capMap.get(job.site);
        const salary = formatSalary(job, true);
        const tracked = trackedMap.get(job.uid);
        const selected = selectedUid === job.uid;

        return (
          <article
            key={job.uid}
            onClick={() => onSelect(job)}
            className={`group cursor-pointer rounded-xl border p-4 transition-all ${
              selected
                ? "border-indigo-500 bg-indigo-50/40 shadow-sm ring-2 ring-indigo-500/15 dark:border-indigo-500 dark:bg-indigo-950/30"
                : "border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-xs dark:border-slate-800/80 dark:bg-slate-900/70 dark:hover:border-slate-700"
            }`}
          >
            <div className="flex items-start gap-3.5">
              {/* Logo or Monogram */}
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
                {job.company_logo ? (
                  <img
                    src={job.company_logo}
                    alt={job.company || ""}
                    className="h-full w-full object-contain p-1"
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                ) : (
                  <span>{companyInitials(job.company)}</span>
                )}
              </div>

              {/* Body */}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                      {job.title}
                    </h3>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        {job.company || "Confidential Employer"}
                      </span>
                      {job.company_rating != null && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                          <Star className="h-3 w-3 fill-current" />
                          {job.company_rating.toFixed(1)}
                          {job.company_reviews_count != null && (
                            <span className="text-slate-400">
                              ({job.company_reviews_count.toLocaleString()})
                            </span>
                          )}
                        </span>
                      )}
                      {job.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {job.location}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {tracked && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PIPELINE_META[tracked.pipeline_status].bg} ${PIPELINE_META[tracked.pipeline_status].text}`}
                      >
                        {PIPELINE_META[tracked.pipeline_status].label}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleSave(job)}
                      title={tracked ? "Remove from tracker" : "Bookmark to tracker"}
                      className={`rounded-lg p-1.5 transition-colors ${
                        tracked
                          ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400"
                          : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      }`}
                    >
                      {tracked ? (
                        <BookmarkCheck className="h-4 w-4" />
                      ) : (
                        <Bookmark className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Metadata Badges */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: cap?.accent_color || "#6366f1" }}
                    />
                    {cap?.label || job.site}
                  </span>

                  {salary && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {salary}
                      {job.salary_source && job.salary_source !== "direct_data" && (
                        <span className="font-sans text-[10px] font-normal opacity-75">
                          ({job.salary_source})
                        </span>
                      )}
                    </span>
                  )}

                  {(job.is_remote || job.work_from_home_type) && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                      <Wifi className="h-3 w-3" />
                      {job.work_from_home_type || "Remote"}
                    </span>
                  )}

                  {job.job_type.slice(0, 2).map((jt) => (
                    <span
                      key={jt}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] capitalize text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    >
                      {jt}
                    </span>
                  ))}

                  {job.job_level && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {job.job_level}
                    </span>
                  )}

                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Calendar className="h-3 w-3" />
                    {formatRelativeDate(job.date_posted)}
                  </span>
                </div>

                {/* Skills preview if present */}
                {job.skills.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {job.skills.slice(0, 5).map((skill) => (
                      <span
                        key={skill}
                        className="rounded border border-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400"
                      >
                        {skill}
                      </span>
                    ))}
                    {job.skills.length > 5 && (
                      <span className="px-1 text-[10px] text-slate-400">
                        +{job.skills.length - 5} more
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
