import { useMemo } from "react";
import { Briefcase, DollarSign, Globe2, Layers } from "lucide-react";
import type { NormalizedJob, SiteCapability } from "../types/api";
import { formatAnnualized } from "../utils/format";

interface AnalyticsStripProps {
  jobs: NormalizedJob[];
  rawTotal: number;
  siteCapabilities: SiteCapability[];
}

export function AnalyticsStrip({
  jobs,
  rawTotal,
  siteCapabilities,
}: AnalyticsStripProps) {
  const stats = useMemo(() => {
    const capMap = new Map(siteCapabilities.map((s) => [s.id, s]));
    const salaries = jobs
      .map((j) => {
        if (j.annualized_min != null && j.annualized_max != null) {
          return (j.annualized_min + j.annualized_max) / 2;
        }
        return j.annualized_max ?? j.annualized_min ?? null;
      })
      .filter((v): v is number => v !== null && v > 0)
      .sort((a, b) => a - b);

    const medianSalary =
      salaries.length > 0 ? salaries[Math.floor(salaries.length / 2)] : null;
    const remoteCount = jobs.filter(
      (j) =>
        j.is_remote === true ||
        (j.work_from_home_type || "").toLowerCase().includes("remote")
    ).length;

    const bySite = new Map<string, number>();
    for (const j of jobs) {
      bySite.set(j.site, (bySite.get(j.site) || 0) + 1);
    }

    const boardShares = Array.from(bySite.entries())
      .map(([site, count]) => ({
        site,
        label: capMap.get(site)?.label || site,
        color: capMap.get(site)?.accent_color || "#6366f1",
        count,
        pct: jobs.length > 0 ? (count / jobs.length) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      shown: jobs.length,
      salaryCount: salaries.length,
      medianSalary,
      remotePct: jobs.length > 0 ? Math.round((remoteCount / jobs.length) * 100) : 0,
      remoteCount,
      boardShares,
    };
  }, [jobs, siteCapabilities]);

  if (rawTotal === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-900/70">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>Matching Postings</span>
          <Briefcase className="h-3.5 w-3.5 text-indigo-500" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-mono text-xl font-bold text-slate-900 dark:text-white">
            {stats.shown}
          </span>
          {stats.shown !== rawTotal && (
            <span className="text-[11px] text-slate-400">of {rawTotal} scraped</span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-900/70">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>Median Est. Annual Pay</span>
          <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-mono text-xl font-bold text-slate-900 dark:text-white">
            {formatAnnualized(stats.medianSalary)}
          </span>
          <span className="text-[11px] text-slate-400">
            {stats.salaryCount} with pay
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-900/70">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>Remote Roles</span>
          <Globe2 className="h-3.5 w-3.5 text-sky-500" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-mono text-xl font-bold text-slate-900 dark:text-white">
            {stats.remotePct}%
          </span>
          <span className="text-[11px] text-slate-400">
            {stats.remoteCount} remote
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-900/70">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>Board Breakdown</span>
          <Layers className="h-3.5 w-3.5 text-violet-500" />
        </div>
        <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {stats.boardShares.map((b) => (
            <div
              key={b.site}
              title={`${b.label}: ${b.count} (${Math.round(b.pct)}%)`}
              style={{ width: `${b.pct}%`, backgroundColor: b.color }}
              className="h-full transition-all"
            />
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400">
          {stats.boardShares.slice(0, 3).map((b) => (
            <span key={b.site} className="inline-flex items-center gap-1">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: b.color }}
              />
              {b.label} {b.count}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
