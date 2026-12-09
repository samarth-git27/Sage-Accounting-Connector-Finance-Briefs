import {
  FileCheck2,
  Landmark,
  MessageSquareText,
  RefreshCw,
  X,
} from "lucide-react";
import type { NavTab } from "../types/api";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  businessName: string;
  financeSyncedAt: string | null;
  schedulerEnabled: boolean;
  overdueCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  description: string;
  icon: typeof MessageSquareText;
}> = [
  {
    id: "briefs",
    label: "Briefs",
    description: "Grounded Q&A",
    icon: MessageSquareText,
  },
  {
    id: "finance",
    label: "Finance",
    description: "Cash, AR & spend",
    icon: Landmark,
  },
  {
    id: "connector",
    label: "Sage Connector",
    description: "Sync & sandbox",
    icon: RefreshCw,
  },
  {
    id: "contract",
    label: "Contract & Mapping",
    description: "Schema & audit",
    icon: FileCheck2,
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  businessName,
  financeSyncedAt,
  schedulerEnabled,
  overdueCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-neutral-200 w-64">
      <div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-neutral-200">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl font-bold tracking-tight text-neutral-900 whitespace-nowrap">
              Buki
            </span>
            <span className="text-xs font-medium text-neutral-500 whitespace-nowrap">
              Finance
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Primary workspace navigation" className="px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? "page" : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-colors ${
                  active
                    ? "bg-teal-50/80 text-teal-900 font-medium"
                    : "text-neutral-600 hover:bg-neutral-100/70 hover:text-neutral-900"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-teal-700" : "text-neutral-400"
                    }`}
                  />
                  <span className="truncate text-sm whitespace-nowrap">{item.label}</span>
                </span>
                {item.id === "finance" && overdueCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-amber-700 font-medium shrink-0">
                    {overdueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-5 py-4 border-t border-neutral-200 space-y-2 text-xs text-neutral-500">
        <div className="font-medium text-neutral-800 truncate">{businessName}</div>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span>Sage v3.1</span>
          <span aria-hidden="true">·</span>
          <span className={schedulerEnabled ? "text-teal-700 font-medium" : "text-neutral-500"}>
            {schedulerEnabled ? "Auto-sync active" : "Auto-sync paused"}
          </span>
        </div>
        <div className="font-mono text-[11px] tabular-nums text-neutral-400 truncate">
          {financeSyncedAt
            ? `Synced ${new Date(financeSyncedAt).toISOString().slice(11, 19)} UTC`
            : "Not synced"}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-neutral-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
