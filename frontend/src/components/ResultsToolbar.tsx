import { useState } from "react";
import {
  ArrowDownUp,
  Download,
  Filter,
  LayoutGrid,
  Search,
  Sparkles,
  TableProperties,
} from "lucide-react";

export type SortMode = "newest" | "salary_desc" | "company_asc" | "title_asc";
export type ViewMode = "cards" | "table";

export interface ClientFilters {
  query: string;
  dedupe: boolean;
  hasSalaryOnly: boolean;
  remoteOnly: boolean;
  minAnnualSalary: number;
  sortBy: SortMode;
  viewMode: ViewMode;
}

interface ResultsToolbarProps {
  filters: ClientFilters;
  onChange: (next: ClientFilters) => void;
  onExport: (format: "csv" | "json" | "jsonl") => void;
  extraColumnsDiscovered: string[];
  disabled: boolean;
  filterInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function ResultsToolbar({
  filters,
  onChange,
  onExport,
  extraColumnsDiscovered,
  disabled,
  filterInputRef,
}: ResultsToolbarProps) {
  const [exportOpen, setExportOpen] = useState(false);

  const patch = <K extends keyof ClientFilters>(key: K, val: ClientFilters[K]) => {
    onChange({ ...filters, [key]: val });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800/80 dark:bg-slate-900/80">
      {/* Instant client-side search */}
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          ref={filterInputRef}
          type="text"
          value={filters.query}
          onChange={(e) => patch("query", e.target.value)}
          placeholder="Instant filter results by title, company, skill... (press /)"
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>

      {/* Quick Filter Toggles */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => patch("dedupe", !filters.dedupe)}
          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            filters.dedupe
              ? "border-indigo-500/60 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          }`}
        >
          Dedupe
        </button>

        <button
          type="button"
          onClick={() => patch("hasSalaryOnly", !filters.hasSalaryOnly)}
          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            filters.hasSalaryOnly
              ? "border-emerald-500/60 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          }`}
        >
          Has Salary
        </button>

        <button
          type="button"
          onClick={() => patch("remoteOnly", !filters.remoteOnly)}
          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            filters.remoteOnly
              ? "border-sky-500/60 bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          }`}
        >
          Remote
        </button>

        {/* Min Annual Pay Filter */}
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-800">
          <Filter className="h-3 w-3 text-slate-400" />
          <select
            value={filters.minAnnualSalary}
            onChange={(e) => patch("minAnnualSalary", Number(e.target.value))}
            aria-label="Minimum annualized salary"
            className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none dark:text-slate-300"
          >
            <option value={0}>Any pay</option>
            <option value={60000}>$60k+</option>
            <option value={100000}>$100k+</option>
            <option value={140000}>$140k+</option>
            <option value={180000}>$180k+</option>
            <option value={220000}>$220k+</option>
          </select>
        </div>

        {/* Sort */}
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-800">
          <ArrowDownUp className="h-3 w-3 text-slate-400" />
          <select
            value={filters.sortBy}
            onChange={(e) => patch("sortBy", e.target.value as SortMode)}
            aria-label="Sort results"
            className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none dark:text-slate-300"
          >
            <option value="newest">Newest</option>
            <option value="salary_desc">Highest Pay</option>
            <option value="company_asc">Company A–Z</option>
            <option value="title_asc">Title A–Z</option>
          </select>
        </div>

        {/* View Toggle */}
        <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => patch("viewMode", "cards")}
            title="Card view"
            className={`rounded-md p-1 ${
              filters.viewMode === "cards"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => patch("viewMode", "table")}
            title="Table view"
            className={`rounded-md p-1 ${
              filters.viewMode === "table"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
            }`}
          >
            <TableProperties className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Export Dropdown */}
        <div className="relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setExportOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          {exportOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setExportOpen(false)}
              />
              <div className="absolute right-0 z-30 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                {(["csv", "json", "jsonl"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport(fmt);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span>Export {fmt.toUpperCase()}</span>
                    <span className="font-mono text-[10px] text-slate-400">.{fmt}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {extraColumnsDiscovered.length > 0 && (
        <div className="flex w-full items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1 text-[11px] text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>
            New upstream JobSpy columns auto-captured:{" "}
            <span className="font-mono font-semibold">
              {extraColumnsDiscovered.join(", ")}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
