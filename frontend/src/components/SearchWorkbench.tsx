import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  HelpCircle,
  Loader2,
  MapPin,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import type {
  CapabilitiesResponse,
  ExtraParamCapability,
  SearchRequest,
} from "../types/api";
import { DEFAULT_SEARCH_REQUEST } from "../types/api";
import { getCountryWarnings } from "../utils/format";

interface SearchWorkbenchProps {
  capabilities: CapabilitiesResponse | null;
  request: SearchRequest;
  onChange: (next: SearchRequest) => void;
  onRun: () => void;
  onCancel: () => void;
  onSavePreset: (name: string) => Promise<void>;
  isRunning: boolean;
}

const HOURS_PRESETS: { label: string; value: number | null }[] = [
  { label: "Any time", value: null },
  { label: "24h", value: 24 },
  { label: "3d", value: 72 },
  { label: "7d", value: 168 },
  { label: "14d", value: 336 },
  { label: "30d", value: 720 },
];

function parseProxies(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function sameStringList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

export function SearchWorkbench({
  capabilities,
  request,
  onChange,
  onRun,
  onCancel,
  onSavePreset,
  isRunning,
}: SearchWorkbenchProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showQueryTips, setShowQueryTips] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [proxiesText, setProxiesText] = useState(() => (request.proxies ?? []).join("\n"));

  useEffect(() => {
    const incoming = request.proxies ?? [];
    setProxiesText((current) =>
      sameStringList(parseProxies(current), incoming) ? current : incoming.join("\n")
    );
  }, [request.proxies]);

  const sites = capabilities?.sites ?? [];
  const countries = capabilities?.countries ?? [{ id: "usa", label: "USA" }];
  const jobTypes = capabilities?.job_types ?? [];
  const descFormats = capabilities?.description_formats ?? ["markdown", "plain", "html"];
  const extraParams = capabilities?.extra_params ?? [];

  const countryWarnings = useMemo(
    () => getCountryWarnings(request.sites, request.country_indeed, sites),
    [request.sites, request.country_indeed, sites]
  );

  const update = <K extends keyof SearchRequest>(key: K, value: SearchRequest[K]) => {
    onChange({ ...request, [key]: value });
  };

  const toggleSite = (siteId: string) => {
    const exists = request.sites.includes(siteId);
    const nextSites = exists
      ? request.sites.filter((s) => s !== siteId)
      : [...request.sites, siteId];
    if (nextSites.length === 0) return; // keep at least 1 site
    update("sites", nextSites);
  };

  const selectPopularSites = () => {
    const preferred = ["indeed", "linkedin", "glassdoor", "zip_recruiter"].filter((id) =>
      sites.some((s) => s.id === id && s.available)
    );
    if (preferred.length) update("sites", preferred);
  };

  const appendToken = (token: string) => {
    const cur = (request.search_term || "").trim();
    update("search_term", cur ? `${cur} ${token}` : token);
  };

  const handleSavePresetSubmit = async () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    setSavingPreset(true);
    try {
      await onSavePreset(trimmed);
      setPresetName("");
      setShowSaveInput(false);
    } finally {
      setSavingPreset(false);
    }
  };

  const handleExtraParamChange = (param: ExtraParamCapability, raw: unknown) => {
    const next = { ...(request.extra_params || {}) };
    if (raw === "" || raw === null || raw === undefined) {
      delete next[param.name];
    } else {
      next[param.name] = raw;
    }
    update("extra_params", next);
  };

  const googleSelected = request.sites.includes("google");
  const linkedinSelected = request.sites.includes("linkedin");

  return (
    <aside className="flex h-full flex-col border-r border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-700 uppercase dark:text-slate-300">
            Query Workbench
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange({ ...DEFAULT_SEARCH_REQUEST });
            setProxiesText("");
          }}
          title="Reset query to defaults"
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!isRunning) onRun();
        }}
        className="flex flex-1 flex-col overflow-y-auto"
      >
        <div className="space-y-5 p-4">
          {/* Search Term */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Search Query
              </label>
              <button
                type="button"
                onClick={() => setShowQueryTips((v) => !v)}
                className="flex items-center gap-1 text-[11px] text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                <HelpCircle className="h-3 w-3" />
                Boolean syntax
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={request.search_term ?? ""}
                onChange={(e) => update("search_term", e.target.value)}
                placeholder='e.g. "software engineer" python -intern'
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            {/* Quick Boolean Chips */}
            <div className="flex flex-wrap gap-1">
              {[
                { label: '+ "exact"', token: '""' },
                { label: "+ OR", token: "OR" },
                { label: "-exclude", token: "-senior" },
                { label: "+ (A OR B)", token: "(python OR typescript)" },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => appendToken(chip.token)}
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {showQueryTips && (
              <div className="rounded-lg border border-indigo-200/70 bg-indigo-50/60 p-2.5 text-[11px] leading-relaxed text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
                <p className="font-semibold">Pro Tip (especially for Indeed):</p>
                <p className="mt-0.5">
                  Indeed searches descriptions too. Wrap phrases in{" "}
                  <code className="rounded bg-indigo-100 px-1 dark:bg-indigo-900">&quot;quotes&quot;</code>,
                  group alternatives with{" "}
                  <code className="rounded bg-indigo-100 px-1 dark:bg-indigo-900">(java OR python)</code>,
                  and filter noise with{" "}
                  <code className="rounded bg-indigo-100 px-1 dark:bg-indigo-900">-marketing</code>.
                </p>
              </div>
            )}
          </div>

          {/* Location + Country */}
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Location
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={request.location ?? ""}
                  onChange={(e) => update("location", e.target.value)}
                  placeholder="City, State or Country (e.g. Austin, TX)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Globe className="h-3 w-3 text-slate-400" />
                  Board Country
                </label>
                <select
                  value={request.country_indeed}
                  onChange={(e) => update("country_indeed", e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                >
                  {countries.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Radius (miles)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={request.distance ?? ""}
                  onChange={(e) =>
                    update("distance", e.target.value === "" ? null : Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Job Boards (Dynamically driven by /api/v1/capabilities!) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Job Boards ({request.sites.length})
              </label>
              <button
                type="button"
                onClick={selectPopularSites}
                className="text-[11px] font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Select top 4
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {sites.map((site) => {
                const selected = request.sites.includes(site.id);
                return (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => toggleSite(site.id)}
                    title={site.notes || site.label}
                    className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                      selected
                        ? "border-indigo-500/70 bg-indigo-50 text-indigo-900 shadow-2xs dark:border-indigo-500/60 dark:bg-indigo-950/60 dark:text-indigo-100"
                        : site.available
                          ? "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-700"
                          : "border-dashed border-slate-200 bg-slate-50/50 text-slate-400 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: selected ? site.accent_color : "#94a3b8",
                      }}
                    />
                    <span>{site.label}</span>
                    {site.is_discovered_upstream && (
                      <span className="rounded bg-violet-100 px-1 py-0.2 text-[9px] font-bold text-violet-700 dark:bg-violet-900/60 dark:text-violet-300">
                        NEW
                      </span>
                    )}
                    {selected && <Check className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />}
                  </button>
                );
              })}
            </div>

            {countryWarnings.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                {countryWarnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Google Search Term (auto-shown if Google selected) */}
          {googleSelected && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Google Jobs Search Term
              </label>
              <input
                type="text"
                value={request.google_search_term ?? ""}
                onChange={(e) => update("google_search_term", e.target.value || null)}
                placeholder='e.g. "software engineer jobs near San Francisco since yesterday"'
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {/* Posted Within */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Posted Within
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {HOURS_PRESETS.map((preset) => {
                const active = request.hours_old === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => update("hours_old", preset.value)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Job Type & Results per Board */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Job Type
              </label>
              <select
                value={request.job_type ?? ""}
                onChange={(e) => update("job_type", e.target.value || null)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Any type</option>
                {jobTypes.map((jt) => (
                  <option key={jt.id} value={jt.id}>
                    {jt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Results / Board
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={request.results_wanted}
                onChange={(e) =>
                  update("results_wanted", Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Core Toggles */}
          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800/80 dark:bg-slate-900/50">
            <label className="flex cursor-pointer items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">Remote Only</span>
              <input
                type="checkbox"
                checked={request.is_remote}
                onChange={(e) => update("is_remote", e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Easy Apply Only
              </span>
              <input
                type="checkbox"
                checked={Boolean(request.easy_apply)}
                onChange={(e) => update("easy_apply", e.target.checked ? true : null)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label
              className="flex cursor-pointer items-center justify-between text-xs"
              title="Fetches each job page for boards that omit descriptions in search results (slower; adds 1 request/job)"
            >
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Fetch Full Descriptions
              </span>
              <input
                type="checkbox"
                checked={request.fetch_description}
                onChange={(e) => update("fetch_description", e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Annualize Salaries
              </span>
              <input
                type="checkbox"
                checked={request.enforce_annual_salary}
                onChange={(e) => update("enforce_annual_salary", e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>

          {/* Expandable Advanced Settings */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <span className="flex items-center gap-1.5">
                Advanced & Proxy Settings
                {extraParams.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-900/50 dark:text-violet-300">
                    <Sparkles className="h-2.5 w-2.5" />+{extraParams.length} upstream
                  </span>
                )}
              </span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-3 border-t border-slate-200/80 p-3 dark:border-slate-800/80">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Description Format
                    </label>
                    <select
                      value={request.description_format}
                      onChange={(e) => update("description_format", e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      {descFormats.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Pagination Offset
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={request.offset}
                      onChange={(e) => update("offset", Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    />
                  </div>
                </div>

                {linkedinSelected && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      LinkedIn Company IDs (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={(request.linkedin_company_ids || []).join(", ")}
                      onChange={(e) => {
                        const nums = e.target.value
                          .split(",")
                          .map((s) => Number(s.trim()))
                          .filter((n) => Number.isInteger(n) && n > 0);
                        update("linkedin_company_ids", nums.length ? nums : null);
                      }}
                      placeholder="e.g. 1441, 1035"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-800 dark:bg-slate-900"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Proxies (one per line — rotated round-robin)
                    </label>
                    {request.proxies.length > 0 && (
                      <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                        {request.proxies.length}{" "}
                        {request.proxies.length === 1 ? "proxy" : "proxies"}
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={proxiesText}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setProxiesText(raw);
                      const parsed = parseProxies(raw);
                      if (!sameStringList(parsed, request.proxies ?? [])) {
                        update("proxies", parsed);
                      }
                    }}
                    placeholder={
                      "host:port:user:pass (e.g. Decodo)\nuser:pass@host:port\nsocks5://user:pass@host:port"
                    }
                    spellCheck={false}
                    className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Custom User-Agent
                  </label>
                  <input
                    type="text"
                    value={request.user_agent ?? ""}
                    onChange={(e) => update("user_agent", e.target.value || null)}
                    placeholder="Optional User-Agent override"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Proxy CA Cert Path
                  </label>
                  <input
                    type="text"
                    value={request.ca_cert ?? ""}
                    onChange={(e) => update("ca_cert", e.target.value || null)}
                    placeholder="Optional local .pem/.crt file path"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-900"
                  />
                </div>

                {/* Dynamically discovered upstream parameters */}
                {extraParams.length > 0 && (
                  <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      Auto-Discovered Upstream Parameters
                    </div>
                    {extraParams.map((param) => {
                      const val = request.extra_params?.[param.name];
                      if (param.value_type === "boolean") {
                        return (
                          <label
                            key={param.name}
                            className="flex cursor-pointer items-center justify-between text-xs"
                          >
                            <span className="text-slate-700 dark:text-slate-300">
                              {param.label}
                            </span>
                            <input
                              type="checkbox"
                              checked={Boolean(val ?? param.default)}
                              onChange={(e) =>
                                handleExtraParamChange(param, e.target.checked)
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                            />
                          </label>
                        );
                      }
                      return (
                        <div key={param.name} className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {param.label}{" "}
                            <span className="font-mono text-[10px] text-slate-400">
                              ({param.name})
                            </span>
                          </label>
                          <input
                            type={
                              param.value_type === "integer" || param.value_type === "number"
                                ? "number"
                                : "text"
                            }
                            value={val !== undefined && val !== null ? String(val) : ""}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (param.value_type === "integer" || param.value_type === "number") {
                                handleExtraParamChange(param, raw === "" ? null : Number(raw));
                              } else if (param.value_type === "string_list") {
                                const list = raw
                                  .split(",")
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                handleExtraParamChange(param, list.length ? list : null);
                              } else {
                                handleExtraParamChange(param, raw);
                              }
                            }}
                            placeholder={
                              param.default !== null && param.default !== undefined
                                ? `Default: ${String(param.default)}`
                                : ""
                            }
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom CTA */}
        <div className="sticky bottom-0 mt-auto space-y-2 border-t border-slate-200/80 bg-white/95 p-4 backdrop-blur dark:border-slate-800/80 dark:bg-slate-950/95">
          {showSaveInput && (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSavePresetSubmit();
                  }
                }}
                placeholder="Preset name (e.g. SF Staff Eng)"
                autoFocus
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                disabled={savingPreset || !presetName.trim()}
                onClick={handleSavePresetSubmit}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
              >
                Save
              </button>
            </div>
          )}

          <div className="flex gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={onCancel}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-rose-700"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Cancel Scrape</span>
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={request.sites.length === 0}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Scrape {request.sites.length} {request.sites.length === 1 ? "Board" : "Boards"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSaveInput((v) => !v)}
              title="Save current query as a reusable preset"
              className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-slate-600 transition-colors hover:bg-slate-50 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <BookmarkPlus className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
