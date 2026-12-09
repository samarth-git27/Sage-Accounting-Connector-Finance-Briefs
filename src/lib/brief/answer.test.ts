import test from "node:test";
import assert from "node:assert/strict";
import { answerBrief, CANNOT_ANSWER, NO_FINANCE_SOURCE } from "./answer";
import { emptyFinance, emptyHr, type Store } from "../store/store";
import { sageSandbox } from "../../data/canonical/sage/sandbox";
import {
  buildBankLedgerMap,
  normalizeBankTransaction,
  normalizeContact,
  normalizeLedgerAccount,
  normalizePurchaseInvoice,
  normalizeSalesInvoice,
} from "../../data/canonical/sage/normalize";
import { bamboohrProvider } from "../../data/canonical/bamboohr/seed";

const NOW = new Date("2026-12-08T12:00:00Z");

async function buildSampleStore(): Promise<Store> {
  const sb = sageSandbox.getState();
  const bankMap = buildBankLedgerMap(sb.bankAccounts);
  const employees = await bamboohrProvider.employees();

  return {
    hr: {
      source: "bamboohr",
      syncedAt: "2026-12-08T11:55:00Z",
      employees,
    },
    finance: {
      source: "sage",
      syncedAt: "2026-12-08T11:55:00Z",
      accounts: sb.ledgerAccounts.map(normalizeLedgerAccount).filter((x) => x !== null),
      parties: sb.contacts.map(normalizeContact).filter((x) => x !== null),
      invoices: [
        ...sb.salesInvoices.map(normalizeSalesInvoice).filter((x) => x !== null),
        ...sb.purchaseInvoices.map(normalizePurchaseInvoice).filter((x) => x !== null),
      ],
      bankTransactions: sb.bankTransactions
        .map((t) => normalizeBankTransaction(t, bankMap))
        .filter((x) => x !== null),
    },
    runs: [],
  };
}

test("answers 'Who owes us money?' from Sage data and cites missing dueDate honestly", async () => {
  const store = await buildSampleStore();
  const res = answerBrief("Who owes us money?", store, NOW);
  assert.ok(res.answer.includes("Pinecrest Health Group"));
  assert.ok(res.answer.includes("Tolliver & Reed LLP"));
  assert.ok(res.answer.includes("Kestrel Mobility GmbH"));
  assert.ok(res.answer.includes("no due date on file"));
  assert.equal(res.cited.source, "sage");
});

test("answers 'What did we spend on software last month?' in net GBP from November purchase lines", async () => {
  const store = await buildSampleStore();
  const res = answerBrief("What did we spend on software last month?", store, NOW);
  // Nov 2026 software lines: 2650 + 600 + 1180 + 350 = 4780
  assert.ok(res.answer.includes("£4,780"));
  assert.ok(res.answer.includes("November 2026"));
  assert.equal(res.cited.source, "sage");
});

test("answers 'How much cash do we have?' across multi-currency accounts without converting", async () => {
  const store = await buildSampleStore();
  const res = answerBrief("How much cash do we have?", store, NOW);
  assert.ok(res.answer.includes("more than one currency on file, not converted"));
  assert.ok(res.answer.includes("€32,500"));
});

test("refuses finance questions when no finance source is connected", () => {
  const empty: Store = { hr: emptyHr(), finance: emptyFinance(), runs: [] };
  const res = answerBrief("How much cash do we have?", empty, NOW);
  assert.equal(res.answer, NO_FINANCE_SOURCE);
});

test("refuses out-of-scope questions cleanly", async () => {
  const store = await buildSampleStore();
  assert.equal(answerBrief("What is our churn rate?", store, NOW).answer, CANNOT_ANSWER);
});
