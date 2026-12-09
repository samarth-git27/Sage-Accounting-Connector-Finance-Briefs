import { useCallback, useEffect, useState } from "react";
import type { AppStateResponse, NavTab } from "./types/api";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { BriefsView } from "./components/BriefsView";
import { FinanceView } from "./components/FinanceView";
import { ConnectorView } from "./components/ConnectorView";
import { ContractView } from "./components/ContractView";

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("briefs");
  const [state, setState] = useState<AppStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch("/api/state");
      if (!res.ok) throw new Error(`Failed to load Buki state (HTTP ${res.status})`);
      const data = (await res.json()) as AppStateResponse;
      setState(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
    // Poll state every 4s so autonomous background scheduled syncs reflect live in UI
    const id = setInterval(fetchState, 4000);
    return () => clearInterval(id);
  }, [fetchState]);

  const handleSync = async (incremental = false) => {
    setSyncing(true);
    try {
      await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incremental }),
      });
      await fetchState();
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="text-sm text-neutral-500">Loading Buki workspace...</div>
      </div>
    );
  }

  if (error && !state) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md space-y-3">
          <h1 className="font-display text-base font-semibold text-neutral-900">
            Unable to connect to Buki server
          </h1>
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={fetchState}
            className="px-4 py-2 text-xs font-medium text-white bg-neutral-900 rounded-lg cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!state) return null;

  return (
    <div className="min-h-screen flex bg-neutral-50 text-neutral-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        businessName={state.sage.businessName}
        financeSyncedAt={state.store.finance.syncedAt}
        schedulerEnabled={state.scheduler.enabled}
        overdueCount={state.figures.overdue.count}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          nextSyncAt={state.scheduler.nextSyncAt}
          schedulerEnabled={state.scheduler.enabled}
          syncing={syncing || state.scheduler.syncInProgress}
          onSyncNow={() => handleSync(false)}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-8 py-8">
          {state.scheduler.lastError && (
            <div className="mb-6 max-w-6xl p-3.5 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
              <span>
                Latest sync failed ({state.scheduler.lastError}). Previous Sage figures remain intact.
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("connector")}
                className="text-xs font-medium underline text-amber-900 cursor-pointer"
              >
                Inspect in Connector
              </button>
            </div>
          )}

          {activeTab === "briefs" && (
            <BriefsView
              financeSyncedAt={state.store.finance.syncedAt}
              hrSyncedAt={state.store.hr.syncedAt}
            />
          )}

          {activeTab === "finance" && (
            <FinanceView
              figures={state.figures}
              invoices={state.store.finance.invoices}
              parties={state.store.finance.parties}
              syncedAt={state.store.finance.syncedAt}
            />
          )}

          {activeTab === "connector" && (
            <ConnectorView
              state={state}
              onRefreshState={fetchState}
              onIncrementalSync={() => handleSync(true)}
            />
          )}

          {activeTab === "contract" && <ContractView state={state} />}
        </main>
      </div>
    </div>
  );
}
