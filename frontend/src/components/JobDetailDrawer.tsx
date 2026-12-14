import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Sparkles,
  Star,
  Trash2,
  Users,
  Wifi,
  X,
} from "lucide-react";
import type {
  NormalizedJob,
  PipelineStatus,
  SiteCapability,
  TrackedJob,
} from "../types/api";
import {
  PIPELINE_META,
  companyInitials,
  formatAnnualized,
  formatSalary,
} from "../utils/format";

interface JobDetailDrawerProps {
  job: NormalizedJob | null;
  tracked: TrackedJob | undefined;
  siteCapabilities: SiteCapability[];
  onClose: () => void;
  onSaveStatus: (job: NormalizedJob, status: PipelineStatus, notes: string) => Promise<void>;
  onUnsave: (uid: string) => Promise<void>;
}

const PIPELINE_ORDER: PipelineStatus[] = [
  "saved",
  "applied",
  "interview",
  "offer",
  "rejected",
];

export function JobDetailDrawer({
  job,
  tracked,
  siteCapabilities,
  onClose,
  onSaveStatus,
  onUnsave,
}: JobDetailDrawerProps) {
  const [notes, setNotes] = useState(tracked?.notes ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  useEffect(() => {
    setNotes(tracked?.notes ?? "");
  }, [job?.uid, tracked?.notes]);

  if (!job) return null;

  const cap = siteCapabilities.find((s) => s.id === job.site);
  const salary = formatSalary(job, false);
  const extraEntries = Object.entries(job.extra_fields || {});

  const handleStatusClick = async (status: PipelineStatus) => {
    setSavingNotes(true);
    try {
      await onSaveStatus(job, status, notes);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleNotesBlur = async () => {
    if (!tracked && !notes.trim()) return;
    if (tracked && tracked.notes === notes) return;
    setSavingNotes(true);
    try {
      await onSaveStatus(job, tracked?.pipeline_status ?? "saved", notes);
    } finally {
      setSavingNotes(false);
    }
  };

  const copyEmail = (email: string) => {
    navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 1500);
  };

  return (
    <aside className="flex h-full flex-col border-l border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-slate-950">
      {/* Sticky Header */}
      <div className="border-b border-slate-200/80 p-4 dark:border-slate-800/80">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {job.company_logo ? (
                <img
                  src={job.company_logo}
                  alt={job.company || ""}
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <span>{companyInitials(job.company)}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: cap?.accent_color || "#6366f1" }}
                  />
                  {cap?.label || job.site}
                </span>
                {job.date_posted && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Calendar className="h-3 w-3" />
                    {job.date_posted}
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-base font-bold leading-snug text-slate-900 dark:text-white">
                {job.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {job.company || "Confidential"}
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
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Apply & External Links */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {job.job_url_direct ? (
            <a
              href={job.job_url_direct}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              Apply Directly
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          {job.job_url && (
            <a
              href={job.job_url}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                job.job_url_direct
                  ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              View on {cap?.label || job.site}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {(job.company_url_direct || job.company_url) && (
            <a
              href={job.company_url_direct || job.company_url || "#"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5" />
              Company
            </a>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* Application Tracker Card */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800/80 dark:bg-slate-900/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              {tracked ? (
                <BookmarkCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              ) : (
                <Bookmark className="h-4 w-4 text-slate-400" />
              )}
              <span>Application Tracker</span>
              {savingNotes && (
                <span className="text-[10px] font-normal text-slate-400">Saving...</span>
              )}
            </div>
            {tracked && (
              <button
                type="button"
                onClick={() => onUnsave(job.uid)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PIPELINE_ORDER.map((status) => {
              const meta = PIPELINE_META[status];
              const active = tracked?.pipeline_status === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => handleStatusClick(status)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    active
                      ? `border-transparent ${meta.bg} ${meta.text} ring-2 ring-indigo-500/20`
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                  {meta.label}
                </button>
              );
            })}
          </div>

          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={handleNotesBlur}
            placeholder="Add private notes (referral contact, interview dates, resume version)..."
            className="mt-2.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
          />
        </div>

        {/* Structured Compensation & Role Facts */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800/80">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
              Compensation
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-slate-900 dark:text-white">
              {salary || "Not disclosed"}
            </div>
            {job.salary_source && (
              <div className="mt-0.5 text-[10px] text-slate-400">
                Source: {job.salary_source.replace("_", " ")}
                {job.interval && job.interval !== "yearly" && job.annualized_max
                  ? ` · ~${formatAnnualized(job.annualized_max, job.currency)}`
                  : ""}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800/80">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Wifi className="h-3.5 w-3.5 text-sky-500" />
              Work Mode & Type
            </div>
            <div className="mt-1 text-xs font-semibold capitalize text-slate-900 dark:text-white">
              {job.work_from_home_type || (job.is_remote ? "Remote" : "On-site / Unspecified")}
            </div>
            {job.job_type.length > 0 && (
              <div className="mt-0.5 text-[10px] capitalize text-slate-400">
                {job.job_type.join(", ")}
              </div>
            )}
          </div>

          {(job.job_level || job.experience_range || job.job_function) && (
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800/80">
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Briefcase className="h-3.5 w-3.5 text-indigo-500" />
                Role Details
              </div>
              <div className="mt-1 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
                {job.job_level && <div>Level: {job.job_level}</div>}
                {job.experience_range && <div>Exp: {job.experience_range}</div>}
                {job.job_function && <div>Function: {job.job_function}</div>}
              </div>
            </div>
          )}

          {(job.company_industry || job.company_num_employees || job.company_revenue) && (
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800/80">
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Users className="h-3.5 w-3.5 text-violet-500" />
                Company Profile
              </div>
              <div className="mt-1 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
                {job.company_industry && <div>{job.company_industry}</div>}
                {job.company_num_employees && <div>Size: {job.company_num_employees}</div>}
                {job.company_revenue && <div>Rev: {job.company_revenue}</div>}
              </div>
            </div>
          )}
        </div>

        {/* Skills & Contact Emails */}
        {job.skills.length > 0 && (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Skills Detected
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {job.skills.map((s) => (
                <span
                  key={s}
                  className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {job.emails.length > 0 && (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Contact Emails Extracted
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {job.emails.map((email) => (
                <button
                  key={email}
                  type="button"
                  onClick={() => copyEmail(email)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  <Mail className="h-3 w-3 text-indigo-500" />
                  {email}
                  {copiedEmail === email ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-400" />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Upstream Extra Fields (auto-rendered when future JobSpy adds new columns!) */}
        {extraEntries.length > 0 && (
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/50 p-3.5 dark:border-violet-900/50 dark:bg-violet-950/30">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              Additional Upstream Fields (Auto-Captured)
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-1.5 text-xs">
              {extraEntries.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="font-mono text-[11px] text-violet-700/80 dark:text-violet-300/80">
                    {k}
                  </dt>
                  <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {typeof v === "object" ? JSON.stringify(v) : String(v)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* Description */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Building2 className="h-3.5 w-3.5" />
            Job Description
          </h3>
          {job.description ? (
            job.description_format === "plain" ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {job.description}
              </pre>
            ) : (
              <div className="job-prose">
                <Markdown remarkPlugins={[remarkGfm]}>{job.description}</Markdown>
              </div>
            )
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              No description was returned by this board&apos;s search listing. Enable{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Fetch Full Descriptions
              </span>{" "}
              in the Query Workbench or open the external job link above.
            </div>
          )}
        </div>

        {/* Company Bio */}
        {job.company_description && (
          <div className="space-y-1.5 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              About {job.company || "Company"}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {job.company_description}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
