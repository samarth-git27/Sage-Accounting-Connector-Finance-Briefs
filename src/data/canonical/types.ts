/**
 * Canonical Buki data shapes. Every connector normalizes INTO these types,
 * and every downstream consumer (store, brief engine, Finance module) reads
 * ONLY these types.
 *
 * Absent-not-default rule: fields a source cannot supply remain `undefined`
 * (absent) rather than being defaulted to 0, "", or synthetic values.
 */

// ---------------------------------------------------------------------------
// HR
// ---------------------------------------------------------------------------

export type HrSource = "bamboohr";
export const HR_SOURCES: readonly HrSource[] = ["bamboohr"];

export interface Employee {
  id: string; // `${source}:${sourceId}`
  source: HrSource;
  sourceId: string;
  displayName: string;
  title: string;
  department: string;
  location: string;
  managerId: string | null;
  hireDate: string; // YYYY-MM-DD
  terminationDate: string | null;
  status: "active" | "terminated";
  annualSalary?: number;
  currency?: string; // ISO 4217
  employmentType?: "full-time" | "part-time" | "contractor";
  workEmail?: string;
  sourceUpdatedAt?: string;
}

export type PartialEmployee = Employee;

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------

export type FinanceSource = "sage";
export const FINANCE_SOURCES: readonly FinanceSource[] = ["sage"];

export interface LedgerAccount {
  id: string; // `${source}:${sourceId}`
  source: FinanceSource;
  sourceId: string;
  code?: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  sourceUpdatedAt?: string;
}

export interface Party {
  id: string;
  source: FinanceSource;
  sourceId: string;
  name: string;
  kind: "customer" | "supplier" | "both";
  email?: string;
  sourceUpdatedAt?: string;
}

export interface InvoiceLine {
  description: string;
  accountId: string; // canonical LedgerAccount id
  net: number;
}

export interface Invoice {
  id: string;
  source: FinanceSource;
  sourceId: string;
  kind: "sales" | "purchase";
  partyId: string; // canonical Party id
  number?: string;
  date: string; // YYYY-MM-DD
  dueDate?: string;
  status: "draft" | "unpaid" | "part_paid" | "paid" | "void";
  currency: string; // ISO 4217
  total: number;
  outstanding: number;
  lines: InvoiceLine[];
  sourceUpdatedAt?: string;
}

export interface BankTransaction {
  id: string;
  source: FinanceSource;
  sourceId: string;
  bankAccountId: string; // canonical LedgerAccount id of the bank account
  date: string; // YYYY-MM-DD
  amount: number; // signed: money in is positive, money out is negative
  currency: string;
  description: string;
  accountId?: string;
  partyId?: string;
  sourceUpdatedAt?: string;
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export type Domain = "hr" | "finance";
export type AnySource = HrSource | FinanceSource;

export const SOURCE_LABEL: Record<AnySource, string> = {
  bamboohr: "BambooHR",
  sage: "Sage",
};

export interface SyncRun {
  at: string;
  domain: Domain;
  source: AnySource;
  ok: boolean;
  pulled: number;
  added: number;
  changed: number;
  removed: number;
  durationMs: number;
  error?: string;
  mode?: "full" | "incremental";
}
