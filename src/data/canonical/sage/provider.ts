/**
 * The Sage FinanceProvider: wires SageClient + normalize.ts behind Buki's
 * canonical FinanceProvider contract.
 */

import type { FinanceProvider } from "../providers/types";
import type { BankTransaction, Invoice, LedgerAccount, Party } from "../types";
import { SageClient, SageClientError, configFromEnv } from "./client";
import {
  buildBankLedgerMap,
  normalizeBankTransaction,
  normalizeContact,
  normalizeLedgerAccount,
  normalizePurchaseInvoice,
  normalizeSalesInvoice,
} from "./normalize";

let singletonClient: SageClient | null = null;

export function getSageClient(): SageClient {
  if (!singletonClient) {
    singletonClient = new SageClient(configFromEnv());
  }
  return singletonClient;
}

export function resetSageClient(): void {
  singletonClient = new SageClient(configFromEnv());
}

export const sageProvider: FinanceProvider = {
  source: "sage",

  async health() {
    try {
      const client = getSageClient();
      const accounts = await client.ledgerAccounts();
      const summary = client.getTokenSummary();
      return {
        ok: true,
        detail: `${accounts.length} ledger accounts reachable via Sage (${summary.mode}, business ${summary.businessId ?? "unassigned"})`,
      };
    } catch (err) {
      const kind = err instanceof SageClientError ? err.kind : "unknown";
      return {
        ok: false,
        detail: `${kind}: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },

  async accounts(): Promise<LedgerAccount[]> {
    const raw = await getSageClient().ledgerAccounts();
    return raw.map(normalizeLedgerAccount).filter((a): a is LedgerAccount => a !== null);
  },

  async parties(): Promise<Party[]> {
    const raw = await getSageClient().contacts();
    return raw.map(normalizeContact).filter((p): p is Party => p !== null);
  },

  async invoices(since?: string): Promise<Invoice[]> {
    const client = getSageClient();
    const [sales, purchases] = await Promise.all([
      client.salesInvoices(since),
      client.purchaseInvoices(since),
    ]);
    return [
      ...sales.map(normalizeSalesInvoice).filter((i): i is Invoice => i !== null),
      ...purchases.map(normalizePurchaseInvoice).filter((i): i is Invoice => i !== null),
    ];
  },

  async bankTransactions(since?: string): Promise<BankTransaction[]> {
    const client = getSageClient();
    const [bankAccounts, txns] = await Promise.all([
      client.bankAccounts(),
      client.bankTransactions(since),
    ]);
    const bankMap = buildBankLedgerMap(bankAccounts);
    return txns
      .map((t) => normalizeBankTransaction(t, bankMap))
      .filter((t): t is BankTransaction => t !== null);
  },
};
