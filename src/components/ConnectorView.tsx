import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, ExternalLink, Pause, Play, Plus, RotateCcw } from "lucide-react";
import type { AppStateResponse, SageSandboxResponse } from "../types/api";
import type { SageFaultMode } from "../data/canonical/sage/sandbox";
import { fmtDateTime, fmtMoney } from "../lib/format";

interface ConnectorViewProps {
  state: AppStateResponse;
  onRefreshState: () => Promise<void>;
  onIncrementalSync: () => Promise<void>;
}

const FAULT_OPTIONS: Array<{ id: SageFaultMode; label: string; detail: string }> = [
  { id: "none", label: "Nominal", detail: "Healthy 200 OK envelopes" },
  {
    id: "expired_token",
    label: "Expired Token",
    detail: "300s token expired; client refreshes automatically",
  },
  { id: "rate_limit", label: "HTTP 429", detail: "Rate limit error; store preserved" },
  { id: "timeout", label: "10s Timeout", detail: "AbortSignal timeout; store preserved" },
  { id: "bad_shape", label: "Bad Envelope", detail: "Missing $items array; typed shape error" },
];

export function ConnectorView({
  state,
  onRefreshState,
  onIncrementalSync,
}: ConnectorViewProps) {
  const [sandbox, setSandbox] = useState<SageSandboxResponse | null>(null);
  const [kind, setKind] = useState<"sales" | "purchase">("sales");
  const [contactId, setContactId] = useState("con-2002");
  const [description, setDescription] = useState("Q4 Enterprise Telemetry Add-on");
  const [netAmount, setNetAmount] = useState("4500");
  const [currency, setCurrency] = useState("GBP");
  const [date, setDate] = useState("2026-11-26");
  const [dueDate, setDueDate] = useState("2026-12-03");
  const [ledgerAccountId, setLedgerAccountId] = useState("acc-7500");
  const [pendingAction, setPendingAction] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);

  const fetchSandbox = useCallback(async () => {
    try {
      const res = await fetch("/api/sage/sandbox");
      if (res.ok) {
        setSandbox((await res.json()) as SageSandboxResponse);
      }
    } catch {
      // ignore transient poll error
    }
  }, []);

  useEffect(() => {
    fetchSandbox();
  }, [fetchSandbox, state.store.finance.syncedAt]);

  useEffect(() => {
    if (!state.sage.oauthConfigured) {
      setOauthUrl(null);
      return;
    }
    fetch("/api/sage/auth-url")
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (body?.url) setOauthUrl(body.url);
      })
      .catch(() => {});
  }, [state.sage.oauthConfigured, state.sage.connected]);

  const handleKindChange = (nextKind: "sales" | "purchase") => {
    setKind(nextKind);
    if (nextKind === "sales") {
      setContactId("con-2002");
      setDescription("Q4 Enterprise Telemetry Add-on");
      setDueDate("2026-12-03");
    } else {
      setContactId("con-2005");
      setDescription("Observability SaaS Seat Expansion");
      setLedgerAccountId("acc-7500");
    }
  };

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setPendingAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/sage/sandbox/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          contactId,
          description,
          netAmount: Number(netAmount),
          currency,
          date,
          dueDate: kind === "sales" ? dueDate : undefined,
          ledgerAccountId: kind === "purchase" ? ledgerAccountId : undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to add Sage invoice");
      const ref =
        body.invoice?.invoice_number || body.invoice?.vendor_reference || body.invoice?.id;
      setNotice(
        `Created ${ref} directly in Sage. The next scheduled sync (every ${state.scheduler.intervalSec}s) will pick it up automatically without clicking Sync.`,
      );
      await fetchSandbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingAction(false);
    }
  };

  const handleMarkPaid = async (id: string) => {
    setPendingAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/sage/sandbox/invoice/${id}/pay`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to mark invoice paid in Sage");
      setNotice(
        `Marked ${id} as Paid in Sage. Wait for the next autonomous sync tick to see the diff recorded.`,
      );
      await fetchSandbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingAction(false);
    }
  };

  const handleFaultChange = async (mode: SageFaultMode) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/sage/sandbox/fault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (res.ok) {
      await Promise.all([fetchSandbox(), onRefreshState()]);
      setNotice(
        mode === "none"
          ? "Sage sandbox fault cleared."
          : `Fault "${mode}" armed for the next sync cycle.`,
      );
    }
  };

  const handleSchedulerUpdate = async (patch: { enabled?: boolean; intervalSec?: number }) => {
    const res = await fetch("/api/scheduler", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await onRefreshState();
    }
  };

  const handleReset = async () => {
    setPendingAction(true);
    setNotice(null);
    setError(null);
    try {
      await fetch("/api/sage/sandbox/reset", { method: "POST" });
      await Promise.all([fetchSandbox(), onRefreshState()]);
      setNotice("Sage sandbox and Buki store reset to baseline UK trial data.");
    } finally {
      setPendingAction(false);
    }
  };

  const handleConnectOAuth = async () => {
    setError(null);
    const res = await fetch("/api/sage/auth-url");
    const body = await res.json();
    if (!res.ok) {
      setError(body.error || "OAuth credentials not configured in environment.");
      return;
    }
    window.location.assign(body.url);
  };

  const handleDisconnectLive = async () => {
    setPendingAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/sage/disconnect", { method: "POST" });
      if (!res.ok) throw new Error("Failed to disconnect live Sage session");
      await Promise.all([fetchSandbox(), onRefreshState()]);
      setNotice("Disconnected live Sage session and switched back to Sandbox v3.1 trial data.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingAction(false);
    }
  };

  const contactsForKind = (sandbox?.contacts ?? []).filter((c) => {
    const tokens = (c.contact_types ?? []).map((t) => t.id ?? "");
    return kind === "sales" ? tokens.includes("CUSTOMER") : tokens.includes("VENDOR");
  });

  const openSageInvoices = [
    ...(sandbox?.salesInvoices ?? []).filter((i) => i.status?.id !== "PAID" && i.status?.id !== "VOID" && i.status?.id !== "DRAFT"),
  ];

  return (
    <div className="space-y-8 max-w-6xl">
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Sage Accounting v3.1 Connection
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                {state.sage.businessName} · Business ID{" "}
                <span className="font-mono text-neutral-700">{state.sage.businessId}</span>
              </p>
            </div>
            <span className="text-xs font-medium text-teal-700 whitespace-nowrap">
              {state.sage.mode === "live" ? "Live OAuth 2.0" : "Sandbox v3.1"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-neutral-100 text-xs">
            <div>
              <div className="text-neutral-500">Access token TTL</div>
              <div className="font-mono text-sm font-semibold text-neutral-900 mt-1 tabular-nums">
                {state.sage.expiresInSeconds !== null ? `${state.sage.expiresInSeconds}s` : "—"}
              </div>
            </div>
            <div>
              <div className="text-neutral-500">Token refreshes</div>
              <div className="font-mono text-sm font-semibold text-neutral-900 mt-1 tabular-nums">
                {state.sage.refreshCount}
              </div>
            </div>
            <div>
              <div className="text-neutral-500">Page envelope</div>
              <div className="font-mono text-sm font-semibold text-neutral-900 mt-1 tabular-nums">
                {state.sage.mode === "live" ? "$next · 200/page" : "$next · 4/page"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={onIncrementalSync}
              className="px-3.5 py-2 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Incremental sync (since last)
            </button>
            {state.sage.oauthConfigured ? (
              oauthUrl ? (
                <a
                  href={oauthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{state.sage.connected ? "Reconnect Live Sage UK" : "Authorize Live Sage UK"}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectOAuth}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Authorize Live Sage UK</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )
            ) : (
              <span className="text-xs text-neutral-500">
                Set <code className="text-neutral-700">SAGE_CLIENT_ID</code> &{" "}
                <code className="text-neutral-700">SAGE_CLIENT_SECRET</code> in Secrets for live Sage OAuth
              </span>
            )}
            {state.sage.mode === "live" && state.sage.connected && (
              <button
                type="button"
                onClick={handleDisconnectLive}
                disabled={pendingAction}
                className="px-3 py-2 text-xs font-medium text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Use Sandbox
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Autonomous Sync Scheduler
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                Keeps Buki Finance and Briefs current on a background timer without manual action.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSchedulerUpdate({ enabled: !state.scheduler.enabled })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                state.scheduler.enabled
                  ? "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
                  : "border-teal-700 text-teal-800 bg-teal-50 hover:bg-teal-100"
              }`}
            >
              {state.scheduler.enabled ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause auto-sync</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume auto-sync</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <div className="text-xs text-neutral-500">Sync cadence</div>
            <div className="flex flex-wrap items-center gap-2">
              {[15, 30, 60, 300].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => handleSchedulerUpdate({ intervalSec: sec })}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors cursor-pointer ${
                    state.scheduler.intervalSec === sec
                      ? "border-teal-700 bg-teal-50 text-teal-900 font-semibold"
                      : "border-neutral-200 bg-white text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <button
                type="button"
                onClick={handleReset}
                disabled={pendingAction}
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset trial data</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-neutral-100">
            <div className="text-xs text-neutral-500">Resilience & fault simulation</div>
            <div className="flex flex-wrap gap-1.5">
              {FAULT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.detail}
                  onClick={() => handleFaultChange(opt.id)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    state.sage.faultMode === opt.id
                      ? opt.id === "none"
                        ? "border-teal-700 bg-teal-50 text-teal-900 font-medium"
                        : "border-red-600 bg-red-50 text-red-800 font-medium"
                      : "border-neutral-200 text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {notice && (
        <div className="p-3.5 text-sm text-teal-900 bg-teal-50 border border-teal-200 rounded-lg">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form
          onSubmit={handleCreateInvoice}
          className="lg:col-span-3 bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Make a change in Sage
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Writes directly to the Sage source without calling Buki sync so you can observe the
                scheduled sync detect it.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
              {(["sales", "purchase"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKindChange(k)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                    kind === k ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600"
                  }`}
                >
                  {k} invoice
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sage-contact" className="block text-xs font-medium text-neutral-700 mb-1">
                {kind === "sales" ? "Customer" : "Supplier"}
              </label>
              <select
                id="sage-contact"
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-neutral-300 rounded-lg text-neutral-900"
              >
                {contactsForKind.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sage-amount" className="block text-xs font-medium text-neutral-700 mb-1">
                Net amount
              </label>
              <div className="flex gap-2">
                <input
                  id="sage-amount"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={netAmount}
                  onChange={(e) => setNetAmount(e.target.value)}
                  className="flex-1 h-9 px-3 text-sm font-mono bg-white border border-neutral-300 rounded-lg text-neutral-900"
                />
                <select
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-24 h-9 px-2 text-sm font-mono bg-white border border-neutral-300 rounded-lg text-neutral-900"
                >
                  <option value="GBP">GBP</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sage-desc" className="block text-xs font-medium text-neutral-700 mb-1">
                Line description
              </label>
              <input
                id="sage-desc"
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-neutral-300 rounded-lg text-neutral-900"
              />
            </div>

            <div>
              <label htmlFor="sage-date" className="block text-xs font-medium text-neutral-700 mb-1">
                Invoice date
              </label>
              <input
                id="sage-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-neutral-300 rounded-lg text-neutral-900"
              />
            </div>

            {kind === "sales" ? (
              <div>
                <label htmlFor="sage-due-date" className="block text-xs font-medium text-neutral-700 mb-1">
                  Due date (leave blank to test absent)
                </label>
                <input
                  id="sage-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-neutral-300 rounded-lg text-neutral-900"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="sage-ledger" className="block text-xs font-medium text-neutral-700 mb-1">
                  Expense ledger account
                </label>
                <select
                  id="sage-ledger"
                  value={ledgerAccountId}
                  onChange={(e) => setLedgerAccountId(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-neutral-300 rounded-lg text-neutral-900"
                >
                  {(sandbox?.ledgerAccounts ?? [])
                    .filter((a) => {
                      const t = (a.ledger_account_type?.id ?? "").toUpperCase();
                      return t.includes("EXPENSE") || t.includes("OVERHEAD");
                    })
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nominal_code} · {a.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={pendingAction}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create in Sage</span>
            </button>
          </div>
        </form>

        <div className="lg:col-span-2 bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Open Sage sales invoices
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Settle an invoice in Sage and watch the next scheduled sync clear it from Overdue.
            </p>
          </div>

          <div className="divide-y divide-neutral-100">
            {openSageInvoices.length === 0 ? (
              <p className="text-sm text-neutral-500 py-4">No open sales invoices in Sage.</p>
            ) : (
              openSageInvoices.map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-neutral-900 truncate">
                      {inv.invoice_number} · {inv.contact?.displayed_as}
                    </div>
                    <div className="text-xs text-neutral-500 font-mono tabular-nums">
                      {fmtMoney(Number(inv.outstanding_amount ?? 0), inv.currency?.id ?? "GBP")}
                      {inv.due_date ? ` · due ${inv.due_date}` : " · no due date"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleMarkPaid(inv.id)}
                    disabled={pendingAction}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    <span>Mark paid</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Sync run ledger
          </h2>
          <span className="text-xs text-neutral-500 font-mono tabular-nums">
            Last {state.store.runs.length} runs
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                <th className="py-2 text-left font-medium">Timestamp</th>
                <th className="py-2 text-left font-medium">Domain</th>
                <th className="py-2 text-left font-medium">Source</th>
                <th className="py-2 text-left font-medium">Mode</th>
                <th className="py-2 text-right font-medium">Pulled</th>
                <th className="py-2 text-right font-medium">Diff (+ / ~ / -)</th>
                <th className="py-2 text-right font-medium">Duration</th>
                <th className="py-2 text-left font-medium pl-4">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {state.store.runs.slice(0, 15).map((run, idx) => (
                <tr key={`${run.at}-${run.domain}-${idx}`} className="hover:bg-neutral-50/70">
                  <td className="py-2.5 pr-3 font-mono text-xs text-neutral-600 tabular-nums whitespace-nowrap">
                    {fmtDateTime(run.at)}
                  </td>
                  <td className="py-2.5 pr-3 text-xs font-medium text-neutral-800 uppercase whitespace-nowrap">
                    {run.domain}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-neutral-700 capitalize whitespace-nowrap">
                    {run.source}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-neutral-500 whitespace-nowrap">
                    {run.mode ?? "full"}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-neutral-800">
                    {run.pulled}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-neutral-700 whitespace-nowrap">
                    +{run.added} / ~{run.changed} / -{run.removed}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-neutral-500 whitespace-nowrap">
                    {run.durationMs}ms
                  </td>
                  <td className="py-2.5 pl-4 text-xs">
                    {run.ok ? (
                      <span className="text-teal-700 font-medium">Succeeded</span>
                    ) : (
                      <span className="text-red-700 font-medium">{run.error ?? "Failed"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
