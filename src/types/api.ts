import type {
  BankTransaction,
  Employee,
  Invoice,
  LedgerAccount,
  Party,
  SyncRun,
} from "../data/canonical/types";
import type {
  SageContact,
  SageLedgerAccount,
  SagePurchaseInvoice,
  SageSalesInvoice,
} from "../data/canonical/sage/raw/types";
import type { SageFaultMode } from "../data/canonical/sage/sandbox";

export type NavTab = "briefs" | "finance" | "connector" | "contract";

export interface MoneyEntry {
  currency: string;
  amount: number;
}

export interface FinanceSummary {
  asOfDate: string;
  thisMonth: string;
  thisMonthLabel: string;
  lastMonth: string;
  lastMonthLabel: string;
  cashTotals: MoneyEntry[];
  cashByAccount: Array<{
    bankAccountId: string;
    name: string;
    balances: MoneyEntry[];
    transactions: number;
  }>;
  invoicedThisMonth: {
    total: MoneyEntry[];
    count: number;
  };
  invoicedLastMonth: {
    total: MoneyEntry[];
    count: number;
  };
  overdue: {
    total: MoneyEntry[];
    count: number;
    noDueDateCount: number;
    invoices: Array<{
      id: string;
      number: string;
      customerName: string;
      date: string;
      dueDate: string | null;
      currency: string;
      total: number;
      outstanding: number;
      status: string;
    }>;
  };
  spendLastMonth: Array<{
    accountId: string;
    name: string;
    totals: MoneyEntry[];
    lines: number;
  }>;
  biggestCustomers: Array<{
    partyId: string;
    name: string;
    invoiced: MoneyEntry[];
    outstanding: MoneyEntry[];
    invoices: number;
  }>;
  hrSummary: {
    onPayrollCount: number;
    notStartedCount: number;
    departments: Array<{
      department: string;
      headcount: number;
      totals: MoneyEntry[];
      missingSalaryCount: number;
    }>;
  };
}

export interface ValidationFinding {
  level: "error" | "warning";
  collection: string;
  id: string;
  field: string;
  message: string;
}

export interface AppStateResponse {
  store: {
    hr: {
      source: "bamboohr" | null;
      syncedAt: string | null;
      employees: Employee[];
    };
    finance: {
      source: "sage" | null;
      syncedAt: string | null;
      accounts: LedgerAccount[];
      parties: Party[];
      invoices: Invoice[];
      bankTransactions: BankTransaction[];
    };
    runs: SyncRun[];
  };
  figures: FinanceSummary;
  validation: {
    ok: boolean;
    errors: ValidationFinding[];
    warnings: ValidationFinding[];
  };
  scheduler: {
    enabled: boolean;
    intervalSec: number;
    nextSyncAt: string | null;
    syncInProgress: boolean;
    lastError: string | null;
  };
  sage: {
    mode: "sandbox" | "live";
    connected: boolean;
    businessId: string | null;
    businessName: string;
    expiresInSeconds: number | null;
    refreshCount: number;
    faultMode: SageFaultMode;
    oauthConfigured: boolean;
  };
}

export interface BriefResponse {
  question: string;
  answer: string;
  figures: Array<{ label: string; value: string }>;
  cited: {
    source: "bamboohr" | "sage" | null;
    syncedAt: string | null;
    records: number;
  };
}

export interface SageSandboxResponse {
  businessId: string;
  businessName: string;
  faultMode: SageFaultMode;
  tokenExpiresInSec: number;
  refreshCount: number;
  counts: {
    ledgerAccounts: number;
    contacts: number;
    salesInvoices: number;
    purchaseInvoices: number;
    bankAccounts: number;
    bankTransactions: number;
  };
  salesInvoices: SageSalesInvoice[];
  purchaseInvoices: SagePurchaseInvoice[];
  contacts: SageContact[];
  ledgerAccounts: SageLedgerAccount[];
}
