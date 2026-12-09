import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { FinanceSummary, MoneyEntry } from "../types/api";
import type { Invoice, Party } from "../data/canonical/types";
import { fmtDate, fmtMoney } from "../lib/format";

interface FinanceViewProps {
  figures: FinanceSummary;
  invoices: Invoice[];
  parties: Party[];
  syncedAt: string | null;
}

function MoneyStack({ entries, empty = "None" }: { entries: MoneyEntry[]; empty?: string }) {
  if (!entries.length) {
    return <span className="text-neutral-400 font-mono text-sm">{empty}</span>;
  }
  const ordered = [...entries].sort((a, b) => b.amount - a.amount);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono tabular-nums">
      {ordered.map((entry, idx) => (
        <span key={entry.currency} className="inline-flex items-baseline whitespace-nowrap">
          <span>{fmtMoney(entry.amount, entry.currency)}</span>
          {idx < ordered.length - 1 && (
            <span className="text-neutral-300 ml-2 text-base font-normal" aria-hidden="true">
              +
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

type InvoiceFilter = "all" | "sales" | "purchase" | "overdue";

export function FinanceView({ figures, invoices, parties, syncedAt }: FinanceViewProps) {
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const partyNames = useMemo(
    () => new Map(parties.map((p) => [p.id, p.name])),
    [parties],
  );

  const softwareSpend = useMemo(() => {
    const match = figures.spendLastMonth.find((row) =>
      row.name.toLowerCase().includes("software"),
    );
    return match ? match.totals : [];
  }, [figures.spendLastMonth]);

  const maxSpendMagnitude = useMemo(() => {
    let max = 0;
    for (const row of figures.spendLastMonth) {
      const sum = row.totals.reduce((acc, t) => acc + t.amount, 0);
      if (sum > max) max = sum;
    }
    return max || 1;
  }, [figures.spendLastMonth]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (invoiceFilter === "sales" && inv.kind !== "sales") return false;
        if (invoiceFilter === "purchase" && inv.kind !== "purchase") return false;
        if (invoiceFilter === "overdue") {
          const isOpen = inv.status === "unpaid" || inv.status === "part_paid";
          if (inv.kind !== "sales" || !isOpen || !inv.dueDate || inv.dueDate >= figures.asOfDate) {
            return false;
          }
        }
        if (!q) return true;
        const party = (partyNames.get(inv.partyId) ?? "").toLowerCase();
        const num = (inv.number ?? inv.sourceId).toLowerCase();
        const desc = inv.lines.map((l) => l.description.toLowerCase()).join(" ");
        return party.includes(q) || num.includes(q) || desc.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [invoices, invoiceFilter, searchQuery, partyNames, figures.asOfDate]);

  return (
    <div className="space-y-8 max-w-6xl">
      <section aria-label="Finance key figures" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-neutral-500">Cash on file (by currency)</div>
          <div className="text-2xl font-semibold text-neutral-900">
            <MoneyStack entries={figures.cashTotals} empty="No transactions" />
          </div>
          <div className="text-xs text-neutral-500">
            {figures.cashByAccount.length} bank accounts · not converted
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-neutral-500">
            Invoiced in {figures.lastMonthLabel}
          </div>
          <div className="text-2xl font-semibold text-neutral-900">
            <MoneyStack entries={figures.invoicedLastMonth.total} empty="None" />
          </div>
          <div className="text-xs text-neutral-500 tabular-nums">
            {figures.invoicedLastMonth.count} live sales invoices · void & draft excluded
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-neutral-500">Overdue receivables</div>
          <div className="text-2xl font-semibold text-red-700">
            <MoneyStack entries={figures.overdue.total} empty="£0" />
          </div>
          <div className="text-xs text-neutral-500 tabular-nums">
            {figures.overdue.count} past due
            {figures.overdue.noDueDateCount > 0 &&
              ` · ${figures.overdue.noDueDateCount} open without due date`}
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-neutral-500">
            Software spend ({figures.lastMonthLabel})
          </div>
          <div className="text-2xl font-semibold text-neutral-900">
            <MoneyStack entries={softwareSpend} empty="None" />
          </div>
          <div className="text-xs text-neutral-500">
            Net of VAT · Sage nominal 7500
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-base font-semibold text-neutral-900">
                Cash by bank account
              </h2>
              <span className="text-xs text-neutral-500">Sum of synced transactions</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                    <th className="py-2 text-left font-medium">Account</th>
                    <th className="py-2 text-right font-medium">Txns</th>
                    <th className="py-2 text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {figures.cashByAccount.map((acc) => (
                    <tr key={acc.bankAccountId} className="hover:bg-neutral-50/70">
                      <td className="py-2.5 pr-4 text-neutral-900 font-medium">{acc.name}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-neutral-500 tabular-nums">
                        {acc.transactions}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-neutral-900">
                        <MoneyStack entries={acc.balances} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-neutral-500 pt-2 border-t border-neutral-100">
            Running total from pulled Sage bank transactions, not a bank statement balance.
          </p>
        </section>

        <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Spend by expense account ({figures.lastMonthLabel})
            </h2>
            <span className="text-xs text-neutral-500">Net of VAT</span>
          </div>

          {figures.spendLastMonth.length === 0 ? (
            <p className="text-sm text-neutral-500 py-6">
              No purchase invoice lines dated in {figures.lastMonthLabel}.
            </p>
          ) : (
            <div className="space-y-3.5">
              {figures.spendLastMonth.map((row) => {
                const magnitude = row.totals.reduce((acc, t) => acc + t.amount, 0);
                const widthPct = Math.max(4, Math.round((magnitude / maxSpendMagnitude) * 100));
                return (
                  <div key={row.accountId} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-4 text-sm">
                      <span className="text-neutral-800 font-medium truncate">{row.name}</span>
                      <span className="flex items-baseline gap-3 shrink-0">
                        <span className="text-xs text-neutral-400 tabular-nums">
                          {row.lines} {row.lines === 1 ? "line" : "lines"}
                        </span>
                        <span className="font-semibold text-neutral-900">
                          <MoneyStack entries={row.totals} />
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full bg-neutral-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Overdue receivables
            </h2>
            <span className="text-xs text-neutral-500">
              As of {fmtDate(figures.asOfDate)}
              {figures.overdue.noDueDateCount > 0 &&
                ` · ${figures.overdue.noDueDateCount} open invoice missing due date (excluded)`}
            </span>
          </div>

          {figures.overdue.invoices.length === 0 ? (
            <p className="text-sm text-neutral-500 py-4">No sales invoices are overdue.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                    <th className="py-2 text-left font-medium">Invoice</th>
                    <th className="py-2 text-left font-medium">Customer</th>
                    <th className="py-2 text-left font-medium">Due date</th>
                    <th className="py-2 text-right font-medium">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {figures.overdue.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-neutral-50/70">
                      <td className="py-2.5 pr-3 font-mono text-xs text-neutral-700 whitespace-nowrap">
                        {inv.number}
                      </td>
                      <td className="py-2.5 pr-3 text-neutral-900 font-medium">
                        {inv.customerName}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-red-700 whitespace-nowrap tabular-nums">
                        {fmtDate(inv.dueDate)}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-neutral-900 whitespace-nowrap tabular-nums">
                        {fmtMoney(inv.outstanding, inv.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-2 bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Biggest customers
            </h2>
            <span className="text-xs text-neutral-500">By invoiced total</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                  <th className="py-2 text-left font-medium">Customer</th>
                  <th className="py-2 text-right font-medium">Invoiced</th>
                  <th className="py-2 text-right font-medium">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {figures.biggestCustomers.map((cust) => (
                  <tr key={cust.partyId} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3 text-neutral-900 font-medium">{cust.name}</td>
                    <td className="py-2.5 px-2 text-right text-neutral-900 font-medium">
                      <MoneyStack entries={cust.invoiced} />
                    </td>
                    <td className="py-2.5 pl-2 text-right text-neutral-600">
                      <MoneyStack entries={cust.outstanding} empty="—" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Canonical invoice ledger
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Normalized from Sage sales_invoices & purchase_invoices
              {syncedAt ? ` · synced ${fmtDate(syncedAt)}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
              {(["all", "sales", "purchase", "overdue"] as InvoiceFilter[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setInvoiceFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap cursor-pointer ${
                    invoiceFilter === tab
                      ? "bg-white text-neutral-900 shadow-xs"
                      : "text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Filter invoices"
                placeholder="Filter party or ref..."
                className="h-8 pl-8 pr-3 text-xs bg-white border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                <th className="py-2 text-left font-medium">Ref</th>
                <th className="py-2 text-left font-medium">Kind</th>
                <th className="py-2 text-left font-medium">Party</th>
                <th className="py-2 text-left font-medium">Date</th>
                <th className="py-2 text-left font-medium">Due date</th>
                <th className="py-2 text-left font-medium">Status</th>
                <th className="py-2 text-right font-medium">Total</th>
                <th className="py-2 text-right font-medium">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredInvoices.map((inv) => {
                const isOverdue =
                  inv.kind === "sales" &&
                  (inv.status === "unpaid" || inv.status === "part_paid") &&
                  Boolean(inv.dueDate && inv.dueDate < figures.asOfDate);
                return (
                  <tr key={inv.id} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3 font-mono text-xs text-neutral-800 whitespace-nowrap">
                      {inv.number ?? inv.sourceId}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-neutral-600 capitalize whitespace-nowrap">
                      {inv.kind}
                    </td>
                    <td className="py-2.5 pr-3 text-neutral-900 font-medium">
                      {partyNames.get(inv.partyId) ?? inv.partyId}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-neutral-600 tabular-nums whitespace-nowrap">
                      {fmtDate(inv.date)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs tabular-nums whitespace-nowrap">
                      {inv.dueDate ? (
                        <span className={isOverdue ? "text-red-700 font-medium" : "text-neutral-600"}>
                          {fmtDate(inv.dueDate)}
                        </span>
                      ) : (
                        <span className="text-neutral-400 italic">Absent</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          isOverdue
                            ? "text-red-700 font-medium"
                            : inv.status === "paid"
                              ? "text-teal-700 font-medium"
                              : inv.status === "void" || inv.status === "draft"
                                ? "text-neutral-400"
                                : "text-amber-700 font-medium"
                        }
                      >
                        {isOverdue ? "Overdue" : inv.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-neutral-900 whitespace-nowrap">
                      {fmtMoney(inv.total, inv.currency)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-neutral-700 whitespace-nowrap">
                      {inv.outstanding > 0 ? fmtMoney(inv.outstanding, inv.currency) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
