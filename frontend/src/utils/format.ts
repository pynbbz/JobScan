import type { NormalizedJob, PipelineStatus, SiteCapability } from "../types/api";

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  CAD: "CA$",
  EUR: "€",
  GBP: "£",
  AUD: "A$",
  NZD: "NZ$",
  INR: "₹",
  SGD: "S$",
  JPY: "¥",
  CHF: "CHF ",
};

function fmtNum(n: number, compact = false): string {
  if (compact && Math.abs(n) >= 1000) {
    const k = n / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

export function formatSalary(
  job: Pick<NormalizedJob, "min_amount" | "max_amount" | "currency" | "interval">,
  compact = false
): string | null {
  if (job.min_amount == null && job.max_amount == null) return null;
  const code = (job.currency || "USD").toUpperCase();
  const sym = CURRENCY_SYMBOLS[code] ?? `${code} `;
  const suffixMap: Record<string, string> = {
    yearly: "/yr",
    monthly: "/mo",
    weekly: "/wk",
    daily: "/day",
    hourly: "/hr",
  };
  const suffix = job.interval ? suffixMap[job.interval.toLowerCase()] ?? "" : "";

  if (job.min_amount != null && job.max_amount != null) {
    if (Math.round(job.min_amount) === Math.round(job.max_amount)) {
      return `${sym}${fmtNum(job.min_amount, compact)}${suffix}`;
    }
    return `${sym}${fmtNum(job.min_amount, compact)} – ${sym}${fmtNum(job.max_amount, compact)}${suffix}`;
  }
  const single = job.min_amount ?? job.max_amount!;
  return `${sym}${fmtNum(single, compact)}${suffix}`;
}

export function formatAnnualized(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "—";
  const sym = CURRENCY_SYMBOLS[(currency || "USD").toUpperCase()] ?? "$";
  return `${sym}${fmtNum(amount, true)}/yr`;
}

export function formatRelativeDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Date N/A";
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const now = new Date();
  const diffDays = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      parsed.getTime()) /
      86_400_000
  );
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "1d ago";
  if (diffDays < 30) return `${diffDays}d ago`;
  const months = Math.floor(diffDays / 30);
  if (months < 12) return `${months}mo ago`;
  return isoDate;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function companyInitials(company: string | null | undefined): string {
  if (!company) return "?";
  const words = company
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function getCountryWarnings(
  selectedSites: string[],
  country: string,
  capabilities: SiteCapability[]
): string[] {
  const warnings: string[] = [];
  const capMap = new Map(capabilities.map((c) => [c.id, c]));
  const cLower = country.toLowerCase();

  for (const sid of selectedSites) {
    const cap = capMap.get(sid);
    if (!cap) continue;
    if (!cap.available) {
      warnings.push(
        `${cap.label}: upstream JobSpy notes this board is currently unavailable.`
      );
      continue;
    }
    if (cap.supported_countries && cap.supported_countries.length > 0) {
      if (!cap.supported_countries.includes(cLower)) {
        const preview = cap.supported_countries.slice(0, 5).map((x) => x.toUpperCase()).join(", ");
        const more = cap.supported_countries.length > 5 ? ` (+${cap.supported_countries.length - 5})` : "";
        warnings.push(
          `${cap.label} expects Country in [${preview}${more}], not "${country.toUpperCase()}".`
        );
      }
    }
  }
  return warnings;
}

export const PIPELINE_META: Record<
  PipelineStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  saved: {
    label: "Saved",
    bg: "bg-indigo-50 dark:bg-indigo-950/60",
    text: "text-indigo-700 dark:text-indigo-300",
    dot: "bg-indigo-500",
  },
  applied: {
    label: "Applied",
    bg: "bg-sky-50 dark:bg-sky-950/60",
    text: "text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  interview: {
    label: "Interview",
    bg: "bg-amber-50 dark:bg-amber-950/60",
    text: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  offer: {
    label: "Offer",
    bg: "bg-emerald-50 dark:bg-emerald-950/60",
    text: "text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  rejected: {
    label: "Rejected",
    bg: "bg-rose-50 dark:bg-rose-950/60",
    text: "text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  },
};

export function exportJobsClientSide(
  jobs: NormalizedJob[],
  format: "csv" | "json" | "jsonl",
  filenameBase = "jobscan-export"
): void {
  let content = "";
  let mime = "text/plain;charset=utf-8";

  if (format === "json") {
    content = JSON.stringify(jobs, null, 2);
    mime = "application/json;charset=utf-8";
  } else if (format === "jsonl") {
    content = jobs.map((j) => JSON.stringify(j)).join("\n");
    mime = "application/x-ndjson;charset=utf-8";
  } else {
    const baseCols = [
      "site",
      "title",
      "company",
      "location",
      "date_posted",
      "job_type",
      "is_remote",
      "min_amount",
      "max_amount",
      "currency",
      "interval",
      "annualized_min",
      "annualized_max",
      "job_url",
      "job_url_direct",
      "skills",
      "emails",
    ];
    const extraKeys: string[] = [];
    for (const j of jobs) {
      for (const k of Object.keys(j.extra_fields || {})) {
        if (!extraKeys.includes(k) && !baseCols.includes(k)) extraKeys.push(k);
      }
    }
    const headers = [...baseCols, ...extraKeys];
    const esc = (v: unknown) => {
      const s = v == null ? "" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = [headers.join(",")];
    for (const j of jobs) {
      const rec = j as unknown as Record<string, unknown>;
      rows.push(
        headers
          .map((h) => esc(h in rec ? rec[h] : j.extra_fields?.[h]))
          .join(",")
      );
    }
    content = rows.join("\r\n");
    mime = "text/csv;charset=utf-8";
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenameBase}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
