import test from "node:test";
import assert from "node:assert/strict";
import { validateFinanceSet } from "./validate";
import { sageSandbox } from "../../data/canonical/sage/sandbox";
import {
  buildBankLedgerMap,
  normalizeBankTransaction,
  normalizeContact,
  normalizeLedgerAccount,
  normalizePurchaseInvoice,
  normalizeSalesInvoice,
} from "../../data/canonical/sage/normalize";

test("validateFinanceSet passes cleanly on normalized Sage Sandbox dataset", () => {
  const sb = sageSandbox.getState();
  const bankMap = buildBankLedgerMap(sb.bankAccounts);
  const res = validateFinanceSet({
    accounts: sb.ledgerAccounts.map(normalizeLedgerAccount).filter(Boolean),
    parties: sb.contacts.map(normalizeContact).filter(Boolean),
    invoices: [
      ...sb.salesInvoices.map(normalizeSalesInvoice).filter(Boolean),
      ...sb.purchaseInvoices.map(normalizePurchaseInvoice).filter(Boolean),
    ],
    bankTransactions: sb.bankTransactions
      .map((t) => normalizeBankTransaction(t, bankMap))
      .filter(Boolean),
  });

  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.ok(res.set !== null);
});

test("validateFinanceSet rejects defaulted blank strings on optional fields", () => {
  const res = validateFinanceSet({
    accounts: [],
    parties: [
      {
        id: "sage:con-1",
        source: "sage",
        sourceId: "con-1",
        name: "Acme Ltd",
        kind: "customer",
        email: "",
      },
    ],
    invoices: [],
    bankTransactions: [],
  });

  assert.equal(res.errors.length, 1);
  assert.ok(res.errors[0].message.includes("absent fields must be omitted"));
});
