import {
  Bookmark,
  Compass,
  Cpu,
  HardDriveDownload,
  History,
  Moon,
  Sun,
} from "lucide-react";
import type { JobSpySystemStatus } from "../types/api";

export type NavTab = "discover" | "tracker" | "history";

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  trackedCount: number;
  historyCount: number;
  systemStatus: JobSpySystemStatus | null;
  onOpenEngineModal: () => void;
  onOpenBackupModal: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  trackedCount,
  historyCount,
  systemStatus,
  onOpenEngineModal,
  onOpenBackupModal,
  darkMode,
  onToggleDarkMode,
}: TopBarProps) {
  const healthy = systemStatus?.contract_health.healthy ?? true;
  const updateAvailable = systemStatus?.upstream?.update_available ?? false;

  const navItems: { id: NavTab; label: string; icon: typeof Compass; badge?: number }[] = [
    { id: "discover", label: "Discover", icon: Compass },
    { id: "tracker", label: "Tracker", icon: Bookmark, badge: trackedCount || undefined },
    { id: "history", label: "Presets & History", icon: History, badge: historyCount || undefined },
  ];

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex h-full max-w-[1800px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
            <Compass className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                JobScan
              </span>
              <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400 sm:inline">
                LOCAL
              </span>
            </div>
          </div>
        </div>

        {/* Center Navigation */}
        <nav className="flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-slate-900">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      active
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                        : "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Backup/Restore + JobSpy Engine Pill + Theme */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenBackupModal}
            title="Export or restore your local preferences, proxies, presets, and tracker"
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Backup</span>
          </button>

          <button
            type="button"
            onClick={onOpenEngineModal}
            title="Inspect JobSpy engine version, compatibility & upstream updates"
            className="group flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-all hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                !healthy
                  ? "bg-rose-500"
                  : updateAvailable
                    ? "bg-amber-400 animate-pulse"
                    : "bg-emerald-500"
              }`}
            />
            <Cpu className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-500" />
            <span className="font-mono text-[11px]">
              JobSpy{" "}
              {systemStatus
                ? `v${systemStatus.installed_version}`
                : "..."}
            </span>
            {systemStatus?.git_commit_short && (
              <span className="hidden rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400 md:inline">
                {systemStatus.git_commit_short}
              </span>
            )}
            {updateAvailable && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                Update
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle color theme"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
