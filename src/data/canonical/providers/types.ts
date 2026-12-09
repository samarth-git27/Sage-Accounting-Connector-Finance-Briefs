import type {
  BankTransaction,
  FinanceSource,
  HrSource,
  Invoice,
  LedgerAccount,
  PartialEmployee,
  Party,
} from "../types";

export interface ProviderHealth {
  ok: boolean;
  detail: string;
}

export interface HrProvider {
  source: HrSource;
  health(): Promise<ProviderHealth>;
  employees(): Promise<PartialEmployee[]>;
}

export interface FinanceProvider {
  source: FinanceSource;
  health(): Promise<ProviderHealth>;
  accounts(): Promise<LedgerAccount[]>;
  parties(): Promise<Party[]>;
  invoices(since?: string): Promise<Invoice[]>;
  bankTransactions(since?: string): Promise<BankTransaction[]>;
}

export interface ProviderRegistry {
  hr: Partial<Record<HrSource, HrProvider>>;
  finance: Partial<Record<FinanceSource, FinanceProvider>>;
}
