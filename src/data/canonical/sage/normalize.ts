/**
 * Sage Accounting v3.1 -> Buki Canonical Finance normalizer.
 *
 * Pure functions, zero I/O. Enforces the absent-not-default rule:
 * fields that Sage omits or returns as null/blank remain `undefined` on the
 * canonical record rather than being invented or coerced to 0 / "".
 */

import type {
  BankTransaction,
  Invoice,
  InvoiceLine,
  LedgerAccount,
  Party,
} from "../types";
import type {
  SageBankAccount,
  SageBankTransaction,
  SageContact,
  SageInvoiceLine,
  SageLedgerAccount,
  SagePurchaseInvoice,
  SageSalesInvoice,
} from "./raw/types";

export const canonicalSageId = (sourceId: string): string => `sage:${sourceId}`;

function cleanText(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function toFiniteNumber(value: number | string | null | undefined): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function normalizeIsoDate(value: string | null | undefined): string | undefined {
  const s = cleanText(value);
  if (!s) return undefined;
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : undefined;
}

function mapAccountType(rawTypeId: string | undefined, displayed?: string): LedgerAccount["type"] {
  const token = `${rawTypeId ?? ""} ${displayed ?? ""}`.toUpperCase();
  if (token.includes("SALES") || token.includes("INCOME") || token.includes("OTHER_INCOME") || token.includes("REVENUE")) {
    return "income";
  }
  if (
    token.includes("EXPENSE") ||
    token.includes("DIRECT_EXPENSE") ||
    token.includes("OVERHEAD") ||
    token.includes("DEPRECIATION") ||
    token.includes("COST")
  ) {
    return "expense";
  }
  if (
    token.includes("LIABILITY") ||
    token.includes("CREDIT_CARD") ||
    token.includes("CURRENT_LIABILITY") ||
    token.includes("NON_CURRENT_LIABILITY") ||
    token.includes("TAX") ||
    token.includes("CREDITOR")
  ) {
    return "liability";
  }
  if (token.includes("EQUITY") || token.includes("CAPITAL") || token.includes("RETAINED")) {
    return "equity";
  }
  return "asset";
}

export function normalizeLedgerAccount(raw: SageLedgerAccount): LedgerAccount | null {
  const name = cleanText(raw.name) ?? cleanText(raw.displayed_as);
  if (!raw.id || !name) return null;

  const out: LedgerAccount = {
    id: canonicalSageId(raw.id),
    source: "sage",
    sourceId: raw.id,
    name,
    type: mapAccountType(raw.ledger_account_type?.id, raw.ledger_account_type?.displayed_as),
  };

  if (raw.nominal_code !== undefined && raw.nominal_code !== null) {
    const code = String(raw.nominal_code).trim();
    if (code) out.code = code;
  }
  const updated = cleanText(raw.updated_at) ?? cleanText(raw.created_at);
  if (updated) out.sourceUpdatedAt = updated;

  return out;
}

export function normalizeContact(raw: SageContact): Party | null {
  const name = cleanText(raw.name) ?? cleanText(raw.displayed_as);
  if (!raw.id || !name) return null;

  const types = (raw.contact_types ?? []).map((t) => `${t.id ?? ""} ${t.displayed_as ?? ""}`.toUpperCase());
  const isCustomer = types.some((t) => t.includes("CUSTOMER"));
  const isSupplier = types.some((t) => t.includes("VENDOR") || t.includes("SUPPLIER"));

  let kind: Party["kind"] = "customer";
  if (isCustomer && isSupplier) kind = "both";
  else if (isSupplier) kind = "supplier";

  const out: Party = {
    id: canonicalSageId(raw.id),
    source: "sage",
    sourceId: raw.id,
    name,
    kind,
  };

  const email = cleanText(raw.email);
  if (email) out.email = email;
  const updated = cleanText(raw.updated_at) ?? cleanText(raw.created_at);
  if (updated) out.sourceUpdatedAt = updated;

  return out;
}

function mapInvoiceStatus(
  statusRef: SageSalesInvoice["status"],
  total: number,
  outstanding: number,
  voidReason?: string | null,
): Invoice["status"] {
  if (cleanText(voidReason)) return "void";
  const token = `${statusRef?.id ?? ""} ${statusRef?.displayed_as ?? ""}`.toUpperCase();
  if (token.includes("VOID") || token.includes("CANCEL")) return "void";
  if (token.includes("DRAFT")) return "draft";
  if (token.includes("PAID") && !token.includes("UNPAID") && !token.includes("PART")) return "paid";
  if (token.includes("PART")) return "part_paid";
  if (token.includes("UNPAID") || token.includes("OPEN") || token.includes("SENT") || token.includes("OVERDUE")) {
    return "unpaid";
  }
  if (outstanding <= 0 && total > 0) return "paid";
  if (outstanding < total && outstanding > 0) return "part_paid";
  return "unpaid";
}

function normalizeInvoiceLines(rawLines: SageInvoiceLine[] | undefined): InvoiceLine[] {
  if (!Array.isArray(rawLines)) return [];
  const lines: InvoiceLine[] = [];
  for (const line of rawLines) {
    const net = toFiniteNumber(line.net_amount);
    const ledgerId = cleanText(line.ledger_account?.id);
    const description = cleanText(line.description) ?? cleanText(line.ledger_account?.displayed_as) ?? "Line item";
    if (net === undefined || !ledgerId) continue;
    lines.push({
      description,
      accountId: canonicalSageId(ledgerId),
      net,
    });
  }
  return lines;
}

function normalizeInvoice(
  kind: "sales" | "purchase",
  raw: SageSalesInvoice | SagePurchaseInvoice,
): Invoice | null {
  const date = normalizeIsoDate(raw.date);
  const partySourceId = cleanText(raw.contact?.id);
  const currency = cleanText(raw.currency?.id)?.toUpperCase();
  const total = toFiniteNumber(raw.total_amount);

  if (!raw.id || !date || !partySourceId || !currency || total === undefined) {
    return null;
  }

  const rawOutstanding = toFiniteNumber(raw.outstanding_amount);
  const status = mapInvoiceStatus(raw.status, total, rawOutstanding ?? total, raw.void_reason);
  const outstanding =
    status === "paid" || status === "void"
      ? 0
      : rawOutstanding !== undefined
        ? Math.min(rawOutstanding, total)
        : total;

  const out: Invoice = {
    id: canonicalSageId(raw.id),
    source: "sage",
    sourceId: raw.id,
    kind,
    partyId: canonicalSageId(partySourceId),
    date,
    status,
    currency,
    total,
    outstanding,
    lines: normalizeInvoiceLines(raw.invoice_lines),
  };

  const number =
    cleanText(raw.invoice_number) ??
    ("vendor_reference" in raw ? cleanText(raw.vendor_reference) : undefined) ??
    cleanText(raw.displayed_as);
  if (number) out.number = number;

  const dueDate = normalizeIsoDate(raw.due_date);
  if (dueDate) out.dueDate = dueDate;

  const updated = cleanText(raw.updated_at) ?? cleanText(raw.created_at);
  if (updated) out.sourceUpdatedAt = updated;

  return out;
}

export const normalizeSalesInvoice = (raw: SageSalesInvoice): Invoice | null =>
  normalizeInvoice("sales", raw);

export const normalizePurchaseInvoice = (raw: SagePurchaseInvoice): Invoice | null =>
  normalizeInvoice("purchase", raw);

/**
 * Sage bank transactions reference a `bank_account.id`. In Buki's canonical
 * store, `bankAccountId` points to the canonical `LedgerAccount` id representing
 * that bank account (mapped via `SageBankAccount.ledger_account.id`, or falling
 * back to `bankAccount.id` if already mapped).
 */
export function normalizeBankTransaction(
  raw: SageBankTransaction,
  bankToLedgerAccountId: ReadonlyMap<string, string>,
): BankTransaction | null {
  const date = normalizeIsoDate(raw.date);
  const rawBankId = cleanText(raw.bank_account?.id);
  const currency = cleanText(raw.currency?.id)?.toUpperCase();
  const rawAmount = toFiniteNumber(raw.total_amount);
  const description = cleanText(raw.details) ?? cleanText(raw.reference) ?? cleanText(raw.displayed_as);

  if (!raw.id || !date || !rawBankId || !currency || rawAmount === undefined || !description) {
    return null;
  }

  // Determine sign from transaction_type when Sage sends positive magnitudes
  const txType = `${raw.transaction_type?.id ?? ""} ${raw.transaction_type?.displayed_as ?? ""}`.toUpperCase();
  let signedAmount = rawAmount;
  if (rawAmount > 0 && (txType.includes("PAYMENT") || txType.includes("WITHDRAWAL") || txType.includes("OUT") || txType.includes("CHARGE"))) {
    signedAmount = -rawAmount;
  }

  const ledgerSourceId = bankToLedgerAccountId.get(rawBankId) ?? rawBankId;

  const out: BankTransaction = {
    id: canonicalSageId(raw.id),
    source: "sage",
    sourceId: raw.id,
    bankAccountId: canonicalSageId(ledgerSourceId),
    date,
    amount: signedAmount,
    currency,
    description,
  };

  const accountId = cleanText(raw.ledger_account?.id);
  if (accountId) out.accountId = canonicalSageId(accountId);

  const partyId = cleanText(raw.contact?.id);
  if (partyId) out.partyId = canonicalSageId(partyId);

  const updated = cleanText(raw.updated_at) ?? cleanText(raw.created_at);
  if (updated) out.sourceUpdatedAt = updated;

  return out;
}

export function buildBankLedgerMap(bankAccounts: SageBankAccount[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const ba of bankAccounts) {
    if (ba.id && ba.ledger_account?.id) {
      map.set(ba.id, ba.ledger_account.id);
    }
  }
  return map;
}
