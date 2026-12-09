import { useEffect, useState } from "react";
import { Menu, RefreshCw } from "lucide-react";
import type { NavTab } from "../types/api";

interface TopBarProps {
  activeTab: NavTab;
  nextSyncAt: string | null;
  schedulerEnabled: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onOpenMobileMenu: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  briefs: "Executive Briefs",
  finance: "Finance Module",
  connector: "Sage Connector & Scheduler",
  contract: "Canonical Contract & Mapping",
};

export function TopBar({
  activeTab,
  nextSyncAt,
  schedulerEnabled,
  syncing,
  onSyncNow,
  onOpenMobileMenu,
}: TopBarProps) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!schedulerEnabled || !nextSyncAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((new Date(nextSyncAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [nextSyncAt, schedulerEnabled]);

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-4 bg-white/95 backdrop-blur-sm border-b border-neutral-200 px-4 sm:px-8 h-16 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-neutral-600 hover:text-neutral-900 rounded-md"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-neutral-400 whitespace-nowrap hidden sm:inline">Halden Instruments</span>
          <span className="text-neutral-300 hidden sm:inline" aria-hidden="true">/</span>
          <h1 className="font-display font-semibold text-neutral-900 truncate">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-5 shrink-0">
        {schedulerEnabled && secondsLeft !== null && (
          <span className="hidden sm:inline text-xs text-neutral-500 font-mono tabular-nums whitespace-nowrap">
            Next auto-sync in {secondsLeft}s
          </span>
        )}
        <button
          type="button"
          onClick={onSyncNow}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing..." : "Sync now"}</span>
        </button>
      </div>
    </header>
  );
}
