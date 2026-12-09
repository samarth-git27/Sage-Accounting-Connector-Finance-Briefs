import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { AppStateResponse } from "../types/api";

interface ContractViewProps {
  state: AppStateResponse;
}

type CollectionKey = "accounts" | "parties" | "invoices" | "bankTransactions";

const MAPPINGS = [
  {
    sageResource: "GET /ledger_accounts",
    canonicalType: "LedgerAccount",
    fields: "id -> sage:<id>, nominal_code -> code?, name -> name, ledger_account_type -> type",
    omittedRule: "Omit code when nominal_code is null",
  },
  {
    sageResource: "GET /contacts",
    canonicalType: "Party",
    fields: "id -> sage:<id>, name -> name, contact_types -> kind (customer|supplier|both), email -> email?",
    omittedRule: "Omit email when blank or null",
  },
  {
    sageResource: "GET /sales_invoices & /purchase_invoices",
    canonicalType: "Invoice",
    fields: "id -> sage:<id>, contact.id -> partyId, date, due_date -> dueDate?, status, currency, total_amount, outstanding_amount, invoice_lines[].net_amount -> lines[].net",
    omittedRule: "Omit dueDate when null (never classify undated open invoice as overdue); extract net_amount excluding VAT",
  },
  {
    sageResource: "GET /bank_accounts + /bank_transactions",
    canonicalType: "BankTransaction",
    fields: "bank_account.id -> ledger_account.id -> bankAccountId, signed total_amount -> amount, currency, details -> description",
    omittedRule: "Omit accountId / partyId when Sage does not link one; preserve native currency",
  },
];

export function ContractView({ state }: ContractViewProps) {
  const [collection, setCollection] = useState<CollectionKey>("invoices");
  const [note, setNote] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/submission-note")
      .then((r) => r.text())
      .then(setNote)
      .catch(() => {});
  }, [state.store.finance.syncedAt]);

  const handleCopyNote = async () => {
    if (!note) return;
    await navigator.clipboard.writeText(note);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const records = state.store.finance[collection];

  return (
    <div className="space-y-8 max-w-6xl">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-neutral-500">Contract validation</div>
          <div
            className={`font-display text-xl font-semibold ${
              state.validation.ok ? "text-teal-700" : "text-red-700"
            }`}
          >
            {state.validation.ok ? "Passed (0 errors)" : `${state.validation.errors.length} errors`}
          </div>
          <div className="text-xs text-neutral-500 tabular-nums">
            {state.validation.warnings.length} referential warnings
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-neutral-500">Absent-not-default rule</div>
          <div className="font-display text-xl font-semibold text-neutral-900">Enforced</div>
          <div className="text-xs text-neutral-500">
            Blank strings & nulls stripped during normalize()
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-neutral-500">Canonical records synced</div>
          <div className="font-mono text-xl font-semibold text-neutral-900 tabular-nums">
            {state.store.finance.accounts.length +
              state.store.finance.parties.length +
              state.store.finance.invoices.length +
              state.store.finance.bankTransactions.length}
          </div>
          <div className="text-xs text-neutral-500 tabular-nums">
            {state.store.finance.accounts.length} accounts · {state.store.finance.parties.length} parties ·{" "}
            {state.store.finance.invoices.length} invoices
          </div>
        </div>
      </section>

      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Sage v3.1 to Buki Canonical Mapping
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Mapping enforced purely inside <code className="text-neutral-700">src/data/canonical/sage/normalize.ts</code>.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 text-xs text-neutral-500 font-medium">
                <th className="py-2 text-left font-medium">Sage v3.1 Resource</th>
                <th className="py-2 text-left font-medium">Canonical Shape</th>
                <th className="py-2 text-left font-medium">Field Mapping</th>
                <th className="py-2 text-left font-medium">Absent / Edge Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {MAPPINGS.map((row) => (
                <tr key={row.canonicalType} className="align-top">
                  <td className="py-3 pr-4 font-mono text-xs text-neutral-800 whitespace-nowrap">
                    {row.sageResource}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs font-semibold text-teal-800 whitespace-nowrap">
                    {row.canonicalType}
                  </td>
                  <td className="py-3 pr-4 text-xs text-neutral-700 leading-relaxed">
                    {row.fields}
                  </td>
                  <td className="py-3 text-xs text-neutral-600 leading-relaxed">
                    {row.omittedRule}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Canonical store inspector
            </h2>
            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
              {(["accounts", "parties", "invoices", "bankTransactions"] as CollectionKey[]).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCollection(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      collection === key
                        ? "bg-white text-neutral-900 shadow-xs"
                        : "text-neutral-600 hover:text-neutral-900"
                    }`}
                  >
                    {key}
                  </button>
                ),
              )}
            </div>
          </div>

          <pre className="h-80 overflow-auto p-4 text-xs leading-relaxed bg-neutral-950 text-neutral-100 rounded-lg font-mono">
            {JSON.stringify(records, null, 2)}
          </pre>
        </section>

        <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-neutral-900">
                One-page architecture note
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Auto-generated from live connector configuration
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyNote}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Copied" : "Copy note"}</span>
            </button>
          </div>

          <pre className="h-80 overflow-auto p-4 text-xs leading-relaxed bg-neutral-50 border border-neutral-200 text-neutral-800 rounded-lg whitespace-pre-wrap font-sans">
            {note || "Loading submission note..."}
          </pre>
        </section>
      </div>
    </div>
  );
}
