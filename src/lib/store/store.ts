import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  BankTransaction,
  Employee,
  FinanceSource,
  HrSource,
  Invoice,
  LedgerAccount,
  Party,
  SyncRun,
} from "../../data/canonical/types";

export interface HrStore {
  source: HrSource | null;
  syncedAt: string | null;
  employees: Employee[];
}

export interface FinanceStore {
  source: FinanceSource | null;
  syncedAt: string | null;
  accounts: LedgerAccount[];
  parties: Party[];
  invoices: Invoice[];
  bankTransactions: BankTransaction[];
}

export interface Store {
  hr: HrStore;
  finance: FinanceStore;
  runs: SyncRun[];
}

const RUNS_KEPT = 50;
export const STORE_PATH = path.join(process.cwd(), ".data", "store.json");

export const emptyHr = (): HrStore => ({ source: null, syncedAt: null, employees: [] });

export const emptyFinance = (): FinanceStore => ({
  source: null,
  syncedAt: null,
  accounts: [],
  parties: [],
  invoices: [],
  bankTransactions: [],
});

export const emptyStore = (): Store => ({
  hr: emptyHr(),
  finance: emptyFinance(),
  runs: [],
});

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function readStore(): Promise<Store> {
  let text: string;
  try {
    text = await readFile(STORE_PATH, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyStore();
    throw err;
  }
  const parsed = JSON.parse(text) as Partial<Store>;
  const hr: Partial<HrStore> = parsed.hr ?? {};
  const fin: Partial<FinanceStore> = parsed.finance ?? {};
  return {
    hr: {
      source: hr.source ?? null,
      syncedAt: hr.syncedAt ?? null,
      employees: list(hr.employees),
    },
    finance: {
      source: fin.source ?? null,
      syncedAt: fin.syncedAt ?? null,
      accounts: list(fin.accounts),
      parties: list(fin.parties),
      invoices: list(fin.invoices),
      bankTransactions: list(fin.bankTransactions),
    },
    runs: list(parsed.runs),
  };
}

export async function writeStore(store: Store): Promise<void> {
  await mkdir(path.dirname(STORE_PATH), { recursive: true });
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  const trimmed: Store = { ...store, runs: store.runs.slice(0, RUNS_KEPT) };
  await writeFile(tmp, JSON.stringify(trimmed, null, 2) + "\n", "utf8");
  await rename(tmp, STORE_PATH);
}
