import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBankLedgerMap,
  normalizeBankTransaction,
  normalizeContact,
  normalizeLedgerAccount,
  normalizePurchaseInvoice,
  normalizeSalesInvoice,
} from "./normalize";

test("normalizeLedgerAccount maps Sage nominal types and leaves missing code absent", () => {
  const acc = normalizeLedgerAccount({
    id: "acc-7500",
    name: "Software Subscriptions",
    nominal_code: null,
    ledger_account_type: { id: "OVERHEADS", displayed_as: "Overheads" },
  });
  assert.ok(acc);
  assert.equal(acc.id, "sage:acc-7500");
  assert.equal(acc.type, "expense");
  assert.equal("code" in acc, false);
});

test("normalizeContact omits email when Sage returns empty string or null", () => {
  const party = normalizeContact({
    id: "con-9",
    name: "Tolliver & Reed LLP",
    contact_types: [{ id: "CUSTOMER" }],
    email: "   ",
  });
  assert.ok(party);
  assert.equal(party.kind, "customer");
  assert.equal("email" in party, false);
});

test("normalizeSalesInvoice preserves absent dueDate and extracts net lines", () => {
  const inv = normalizeSalesInvoice({
    id: "si-10",
    invoice_number: "SI-10",
    contact: { id: "con-1" },
    date: "2026-12-01",
    due_date: null,
    status: { id: "UNPAID" },
    currency: { id: "gbp" },
    total_amount: 1200,
    outstanding_amount: 1200,
    invoice_lines: [
      {
        description: "Licence",
        ledger_account: { id: "acc-4000" },
        net_amount: 1000,
        tax_amount: 200,
      },
    ],
  });
  assert.ok(inv);
  assert.equal(inv.currency, "GBP");
  assert.equal("dueDate" in inv, false);
  assert.equal(inv.lines[0].net, 1000);
});

test("normalizePurchaseInvoice forces outstanding to 0 on void or paid invoices", () => {
  const inv = normalizePurchaseInvoice({
    id: "pi-20",
    vendor_reference: "V-20",
    contact: { id: "con-2" },
    date: "2026-11-12",
    status: { id: "PAID" },
    currency: { id: "GBP" },
    total_amount: 500,
    outstanding_amount: 0,
    invoice_lines: [
      {
        description: "Cloud",
        ledger_account: { id: "acc-7500" },
        net_amount: 500,
      },
    ],
  });
  assert.ok(inv);
  assert.equal(inv.kind, "purchase");
  assert.equal(inv.status, "paid");
  assert.equal(inv.outstanding, 0);
});

test("normalizeBankTransaction maps bank account to ledger account and negates vendor payments", () => {
  const map = buildBankLedgerMap([
    { id: "ba-1", ledger_account: { id: "acc-1200" } },
  ]);
  const tx = normalizeBankTransaction(
    {
      id: "bt-1",
      bank_account: { id: "ba-1" },
      transaction_type: { id: "PAYMENT", displayed_as: "Vendor Payment" },
      date: "2026-11-15",
      total_amount: 1416,
      currency: { id: "GBP" },
      details: "Software vendor",
    },
    map,
  );
  assert.ok(tx);
  assert.equal(tx.bankAccountId, "sage:acc-1200");
  assert.equal(tx.amount, -1416);
});
