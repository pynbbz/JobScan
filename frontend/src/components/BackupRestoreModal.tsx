import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  HardDriveDownload,
  Loader2,
  Lock,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { BackupImportSummary, JobScanBackup } from "../types/api";
import { formatTimestamp } from "../utils/format";

interface BackupRestoreModalProps {
  open: boolean;
  onClose: () => void;
  proxyCount: number;
  presetsCount: number;
  trackedCount: number;
  runsCount: number;
  onImportComplete: (summary: BackupImportSummary) => Promise<void>;
  onExportTriggered: () => void;
}

export function BackupRestoreModal({
  open,
  onClose,
  proxyCount,
  presetsCount,
  trackedCount,
  runsCount,
  onImportComplete,
  onExportTriggered,
}: BackupRestoreModalProps) {
  const [includeHistory, setIncludeHistory] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [parsedBackup, setParsedBackup] = useState<JobScanBackup | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<BackupImportSummary | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleExport = async () => {
    setExporting(true);
    try {
      const url = api.getBackupExportUrl(includeHistory);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") || "";
      const match = disp.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] || `jobscan-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(objectUrl);
      onExportTriggered();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to export backup");
    } finally {
      setExporting(false);
    }
  };

  const loadBackupFile = async (file: File) => {
    setParseError(null);
    setImportSummary(null);
    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data?.format !== "jobscan-backup" || typeof data?.backup_version !== "number") {
        throw new Error(
          'This file is not a valid JobScan backup (missing "format": "jobscan-backup").'
        );
      }
      setParsedBackup(data as JobScanBackup);
    } catch (err) {
      setParsedBackup(null);
      setParseError(
        err instanceof Error ? err.message : "Could not read backup JSON file."
      );
    }
  };

  const handleRestore = async () => {
    if (!parsedBackup) return;
    setImporting(true);
    setParseError(null);
    try {
      const summary = await api.importBackup(parsedBackup, importMode);
      setImportSummary(summary);
      await onImportComplete(summary);
      setParsedBackup(null);
      setSelectedFileName(null);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Failed to import backup."
      );
    } finally {
      setImporting(false);
    }
  };

  const previewProxyCount =
    parsedBackup?.preferences?.default_search_request?.proxies?.length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
              <HardDriveDownload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Portable Backup & Restore
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Move your entire JobScan setup — preferences, proxies, presets & tracker — to any device.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Privacy Reminder */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Backup files contain your local preferences, saved proxy strings, notes, and tracked jobs.
              Store them privately (e.g. password manager or personal drive) — never commit them to a public repo.
            </span>
          </div>

          {/* Section 1: One-Click Export */}
          <section className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Export Backup
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Download a single portable <code className="font-mono">.json</code> snapshot of your current workspace.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {proxyCount}
                </div>
                <div className="text-[11px] text-slate-500">Default Proxies</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {presetsCount}
                </div>
                <div className="text-[11px] text-slate-500">Search Presets</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {trackedCount}
                </div>
                <div className="text-[11px] text-slate-500">Tracked Jobs</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900">
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {runsCount}
                </div>
                <div className="text-[11px] text-slate-500">Archived Runs</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includeHistory}
                  onChange={(e) => setIncludeHistory(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Include archived scrape run history ({runsCount})</span>
              </label>

              <button
                type="button"
                disabled={exporting}
                onClick={handleExport}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>Export Backup (.json)</span>
              </button>
            </div>
          </section>

          {/* Section 2: Import / Restore */}
          <section className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Import & Restore Backup
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pick a previously exported <code className="font-mono">jobscan-backup-*.json</code> file to restore your exact setup on this device.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) loadBackupFile(file);
                e.target.value = "";
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) loadBackupFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
                isDragging
                  ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
                  : "border-slate-200 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-indigo-700"
              }`}
            >
              <Upload className="h-6 w-6 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                {selectedFileName
                  ? `Selected: ${selectedFileName}`
                  : "Drop a JobScan backup JSON here, or click to choose a file"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Validated before anything is modified
              </p>
            </div>

            {parseError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>{parseError}</span>
              </div>
            )}

            {parsedBackup && (
              <div className="space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-900 dark:text-indigo-200">
                    <FileJson className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    Backup Ready to Restore
                  </div>
                  <span className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    Exported {formatTimestamp(parsedBackup.exported_at)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg bg-white/80 px-2.5 py-2 dark:bg-slate-900/80">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {previewProxyCount}
                    </div>
                    <div className="text-[10px] text-slate-500">Default Proxies</div>
                  </div>
                  <div className="rounded-lg bg-white/80 px-2.5 py-2 dark:bg-slate-900/80">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {parsedBackup.saved_searches.length}
                    </div>
                    <div className="text-[10px] text-slate-500">Search Presets</div>
                  </div>
                  <div className="rounded-lg bg-white/80 px-2.5 py-2 dark:bg-slate-900/80">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {parsedBackup.tracked_jobs.length}
                    </div>
                    <div className="text-[10px] text-slate-500">Tracked Jobs</div>
                  </div>
                  <div className="rounded-lg bg-white/80 px-2.5 py-2 dark:bg-slate-900/80">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {parsedBackup.search_runs.length}
                    </div>
                    <div className="text-[10px] text-slate-500">Archived Runs</div>
                  </div>
                </div>

                {/* Merge vs Replace choice */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === "merge"}
                        onChange={() => setImportMode("merge")}
                        className="text-indigo-600"
                      />
                      Merge (recommended)
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === "replace"}
                        onChange={() => setImportMode("replace")}
                        className="text-indigo-600"
                      />
                      Replace all local data
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleRestore}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {importing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Restore Workspace</span>
                  </button>
                </div>
              </div>
            )}

            {importSummary && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <span className="font-semibold">Workspace restored ({importSummary.mode}):</span>{" "}
                  preferences & proxies updated, {importSummary.saved_searches_imported} preset(s),{" "}
                  {importSummary.tracked_jobs_imported} tracked job(s), and{" "}
                  {importSummary.search_runs_imported} archived run(s) loaded.
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
