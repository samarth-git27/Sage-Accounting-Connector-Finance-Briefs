import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import { createServer as createViteServer } from "vite";
import { answerBrief } from "./src/lib/brief/answer";
import { validateFinanceSet } from "./src/lib/check/validate";
import {
  biggestCustomers,
  cashByBankAccount,
  overdueReceivables,
  salesInvoicedIn,
  spendByAccountIn,
  type Money,
} from "./src/lib/finance/figures";
import { monthBefore, monthLabel, yearMonth } from "./src/lib/format";
import { costByDepartment, headcount, periodsOf } from "./src/lib/people/figures";
import { readStore, writeStore, emptyStore } from "./src/lib/store/store";
import { runSync } from "./src/lib/sync/runSync";
import { buildAuthorizeUrl, configFromEnv } from "./src/data/canonical/sage/client";
import { getSageClient, resetSageClient } from "./src/data/canonical/sage/provider";
import { sageSandbox, type SageFaultMode } from "./src/data/canonical/sage/sandbox";

const PORT = 3000;

interface SchedulerState {
  enabled: boolean;
  intervalSec: number;
  nextSyncAt: string | null;
  syncInProgress: boolean;
  lastError: string | null;
}

const initialInterval = Math.max(10, Number(process.env.SYNC_INTERVAL_SECONDS || 30));
const scheduler: SchedulerState = {
  enabled: true,
  intervalSec: Number.isFinite(initialInterval) ? initialInterval : 30,
  nextSyncAt: null,
  syncInProgress: false,
  lastError: null,
};

let schedulerTimer: NodeJS.Timeout | null = null;
const pendingOauthStates = new Map<string, string | undefined>();

function resolveRequestCallbackUrl(req: express.Request): string | undefined {
  if (process.env.SAGE_CALLBACK_URL) return process.env.SAGE_CALLBACK_URL;
  const proto = (req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0].trim();
  const host = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  if (host && !host.startsWith("127.0.0.1") && !host.startsWith("0.0.0.0")) {
    return `${proto}://${host}/api/sage/callback`;
  }
  return undefined;
}

function serializeMoney(m: Money): Array<{ currency: string; amount: number }> {
  return [...m.entries()].map(([currency, amount]) => ({ currency, amount }));
}

function buildFinanceSummary(store: Awaited<ReturnType<typeof readStore>>, now: Date = new Date()) {
  const fin = store.finance;
  const { today, thisMonth, lastMonth } = periodsOf(now);
  const cash = cashByBankAccount(fin.bankTransactions, fin.accounts);
  const revThis = salesInvoicedIn(fin.invoices, thisMonth);
  const revLast = salesInvoicedIn(fin.invoices, lastMonth);
  const overdue = overdueReceivables(fin.invoices, today);
  const spendLast = spendByAccountIn(fin.invoices, fin.accounts, lastMonth);
  const customers = biggestCustomers(fin.invoices, fin.parties, 8);

  const cashTotals: Money = new Map();
  for (const row of cash) {
    for (const [ccy, amt] of row.balance) {
      cashTotals.set(ccy, (cashTotals.get(ccy) ?? 0) + amt);
    }
  }

  const partyMap = new Map(fin.parties.map((p) => [p.id, p.name]));

  const hrToday = headcount(store.hr.employees, today);
  const departments = costByDepartment(store.hr.employees, today);

  return {
    asOfDate: today,
    thisMonth,
    thisMonthLabel: monthLabel(thisMonth),
    lastMonth,
    lastMonthLabel: monthLabel(lastMonth),
    cashTotals: serializeMoney(cashTotals),
    cashByAccount: cash.map((c) => ({
      bankAccountId: c.bankAccountId,
      name: c.name,
      balances: serializeMoney(c.balance),
      transactions: c.transactions,
    })),
    invoicedThisMonth: {
      total: serializeMoney(revThis.total),
      count: revThis.count,
    },
    invoicedLastMonth: {
      total: serializeMoney(revLast.total),
      count: revLast.count,
    },
    overdue: {
      total: serializeMoney(overdue.total),
      count: overdue.invoices.length,
      noDueDateCount: overdue.noDueDate,
      invoices: overdue.invoices.map((inv) => ({
        id: inv.id,
        number: inv.number ?? inv.sourceId,
        customerName: partyMap.get(inv.partyId) ?? "customer not on file",
        date: inv.date,
        dueDate: inv.dueDate ?? null,
        currency: inv.currency,
        total: inv.total,
        outstanding: inv.outstanding,
        status: inv.status,
      })),
    },
    spendLastMonth: spendLast.map((s) => ({
      accountId: s.accountId,
      name: s.name,
      totals: serializeMoney(s.total),
      lines: s.lines,
    })),
    biggestCustomers: customers.map((c) => ({
      partyId: c.partyId,
      name: c.name,
      invoiced: serializeMoney(c.invoiced),
      outstanding: serializeMoney(c.outstanding),
      invoices: c.invoices,
    })),
    hrSummary: {
      onPayrollCount: hrToday.onPayroll.length,
      notStartedCount: hrToday.notStarted.length,
      departments: departments.map((d) => ({
        department: d.department,
        headcount: d.headcount,
        totals: serializeMoney(d.total),
        missingSalaryCount: d.missing,
      })),
    },
  };
}

async function triggerSync(incremental = false) {
  if (scheduler.syncInProgress) {
    return null;
  }
  scheduler.syncInProgress = true;
  try {
    const report = await runSync({ incremental });
    scheduler.lastError = report.ok
      ? null
      : report.runs.find((r) => !r.ok)?.error ?? "Sync failed";
    scheduleNextTick();
    return report;
  } finally {
    scheduler.syncInProgress = false;
  }
}

function scheduleNextTick() {
  if (schedulerTimer) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
  if (!scheduler.enabled) {
    scheduler.nextSyncAt = null;
    return;
  }
  const delayMs = scheduler.intervalSec * 1000;
  scheduler.nextSyncAt = new Date(Date.now() + delayMs).toISOString();
  schedulerTimer = setTimeout(async () => {
    await triggerSync(false);
  }, delayMs);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Ensure initial sync populates store cleanly on fresh start
  const existing = await readStore();
  if (!existing.finance.source || !existing.hr.source) {
    await runSync();
  }
  scheduleNextTick();

  app.get("/api/state", async (_req, res) => {
    try {
      const store = await readStore();
      const validation = validateFinanceSet({
        accounts: store.finance.accounts,
        parties: store.finance.parties,
        invoices: store.finance.invoices,
        bankTransactions: store.finance.bankTransactions,
      });
      const figures = buildFinanceSummary(store);
      const client = getSageClient();
      const sb = sageSandbox.getState();

      res.json({
        store,
        figures,
        validation: {
          ok: validation.errors.length === 0,
          errors: validation.errors,
          warnings: validation.warnings,
        },
        scheduler,
        sage: {
          ...client.getTokenSummary(),
          businessName: client.getTokenSummary().businessName ?? sb.businessName,
          faultMode: sb.faultMode,
          oauthConfigured: Boolean(process.env.SAGE_CLIENT_ID && process.env.SAGE_CLIENT_SECRET),
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/brief", async (req, res) => {
    try {
      const question = typeof req.body?.question === "string" ? req.body.question : "";
      const store = await readStore();
      const answer = answerBrief(question, store, new Date());
      res.json({ question, ...answer });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/sync", async (req, res) => {
    try {
      const incremental = Boolean(req.body?.incremental);
      const report = await triggerSync(incremental);
      res.json({ ok: true, report, scheduler });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/scheduler", (req, res) => {
    if (typeof req.body?.enabled === "boolean") {
      scheduler.enabled = req.body.enabled;
    }
    if (typeof req.body?.intervalSec === "number" && req.body.intervalSec >= 10 && req.body.intervalSec <= 3600) {
      scheduler.intervalSec = Math.round(req.body.intervalSec);
    }
    scheduleNextTick();
    res.json({ ok: true, scheduler });
  });

  app.get("/api/sage/sandbox", (_req, res) => {
    const sb = sageSandbox.getState();
    res.json({
      businessId: sb.businessId,
      businessName: sb.businessName,
      faultMode: sb.faultMode,
      tokenExpiresInSec: Math.round((sb.tokenExpiresAtMs - Date.now()) / 1000),
      refreshCount: sb.refreshCount,
      counts: {
        ledgerAccounts: sb.ledgerAccounts.length,
        contacts: sb.contacts.length,
        salesInvoices: sb.salesInvoices.length,
        purchaseInvoices: sb.purchaseInvoices.length,
        bankAccounts: sb.bankAccounts.length,
        bankTransactions: sb.bankTransactions.length,
      },
      salesInvoices: sb.salesInvoices,
      purchaseInvoices: sb.purchaseInvoices,
      contacts: sb.contacts,
      ledgerAccounts: sb.ledgerAccounts,
    });
  });

  app.post("/api/sage/sandbox/invoice", (req, res) => {
    const kind = req.body?.kind === "purchase" ? "purchase" : "sales";
    const contactId = typeof req.body?.contactId === "string" ? req.body.contactId : "con-2002";
    const description =
      typeof req.body?.description === "string" && req.body.description.trim()
        ? req.body.description.trim()
        : kind === "sales"
          ? "Advisory Support Retainer"
          : "Cloud Security Scanner (Annual)";
    const netAmount = Number(req.body?.netAmount);
    if (!Number.isFinite(netAmount) || netAmount <= 0) {
      res.status(400).json({ error: "netAmount must be a positive number" });
      return;
    }
    const currency = typeof req.body?.currency === "string" ? req.body.currency.toUpperCase() : "GBP";
    const date = typeof req.body?.date === "string" ? req.body.date : "2026-11-25";

    if (kind === "sales") {
      const dueDate =
        typeof req.body?.dueDate === "string" && req.body.dueDate.trim()
          ? req.body.dueDate.trim()
          : undefined;
      const status = req.body?.status === "PAID" ? "PAID" : "UNPAID";
      const created = sageSandbox.addSalesInvoice({
        contactId,
        description,
        netAmount,
        currency,
        date,
        dueDate,
        status,
      });
      res.json({ ok: true, invoice: created });
      return;
    }

    const ledgerAccountId =
      typeof req.body?.ledgerAccountId === "string" ? req.body.ledgerAccountId : "acc-7500";
    const created = sageSandbox.addPurchaseInvoice({
      contactId,
      description,
      ledgerAccountId,
      netAmount,
      currency,
      date,
    });
    res.json({ ok: true, invoice: created });
  });

  app.post("/api/sage/sandbox/invoice/:id/pay", (req, res) => {
    const updated = sageSandbox.markInvoicePaid(req.params.id);
    if (!updated) {
      res.status(404).json({ error: "Invoice not found in Sage sandbox" });
      return;
    }
    res.json({ ok: true, invoice: updated });
  });

  app.post("/api/sage/sandbox/fault", (req, res) => {
    const allowed: SageFaultMode[] = ["none", "expired_token", "rate_limit", "timeout", "bad_shape"];
    const mode = req.body?.mode as SageFaultMode;
    if (!allowed.includes(mode)) {
      res.status(400).json({ error: "Invalid fault mode" });
      return;
    }
    sageSandbox.setFaultMode(mode);
    res.json({ ok: true, faultMode: mode });
  });

  app.post("/api/sage/sandbox/reset", async (_req, res) => {
    sageSandbox.reset();
    resetSageClient();
    await writeStore(emptyStore());
    const report = await triggerSync(false);
    res.json({ ok: true, report });
  });

  app.get("/api/sage/auth-url", (req, res) => {
    try {
      const baseCfg = configFromEnv();
      const callbackUrl = resolveRequestCallbackUrl(req) ?? baseCfg.callbackUrl;
      const cfg = { ...baseCfg, callbackUrl };
      const state = crypto.randomBytes(16).toString("hex");
      pendingOauthStates.set(state, callbackUrl);
      const url = buildAuthorizeUrl(cfg, state);
      res.json({ url, state, callbackUrl });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/sage/callback", async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !pendingOauthStates.has(state)) {
      res.status(400).send("Invalid OAuth callback state or missing authorization code.");
      return;
    }
    const callbackUrl = pendingOauthStates.get(state) ?? resolveRequestCallbackUrl(req);
    pendingOauthStates.delete(state);
    try {
      const client = getSageClient();
      const token = await client.exchangeCode(code, callbackUrl);
      // Clear sandbox store before pulling live Sage records
      const current = await readStore();
      await writeStore({
        ...current,
        finance: {
          source: null,
          syncedAt: null,
          accounts: [],
          parties: [],
          invoices: [],
          bankTransactions: [],
        },
      });
      const report = await triggerSync(false);
      const finRun = report?.runs.find((r) => r.domain === "finance");
      res.send(
        `<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:48px auto;padding:24px;color:#171717;line-height:1.5;">
          <h2 style="margin:0 0 8px;">Sage UK Connected to Buki</h2>
          <p style="margin:0 0 12px;color:#525252;">Business: <strong>${token.businessName ?? token.businessId}</strong> (<code>${token.businessId}</code>)</p>
          <p style="margin:0 0 16px;color:#525252;">Initial sync: ${finRun?.ok ? `Pulled ${finRun.pulled} records from Sage Accounting v3.1.` : finRun?.error ?? "Queued"}</p>
          <p style="font-size:13px;color:#737373;">You can close this tab and return to Buki — your dashboard refreshes automatically.</p>
        </body></html>`,
      );
    } catch (err) {
      res.status(500).send(`Sage OAuth failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  app.post("/api/sage/disconnect", async (_req, res) => {
    try {
      const client = getSageClient();
      client.disconnectLive();
      await writeStore(emptyStore());
      const report = await triggerSync(false);
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/submission-note", async (_req, res) => {
    const store = await readStore();
    const lastMonth = monthLabel(monthBefore(yearMonth(new Date())));
    const note = `# Bringing Sage into Buki — Architecture & Submission Note

## What I pulled, and what I left out
The Sage connector reads six Sage Business Cloud Accounting v3.1 resources via \`src/data/canonical/sage/client.ts\` and maps them cleanly into Buki's four canonical finance collections in \`src/data/canonical/sage/normalize.ts\`:
- \`ledger_accounts\` -> \`LedgerAccount\` (\`id: sage:<id>\`, \`code\` from \`nominal_code\`, \`name\`, \`type\` mapped from \`ledger_account_type\`).
- \`contacts\` -> \`Party\` (\`kind\` from \`contact_types\`, optional \`email\` omitted when null or whitespace).
- \`sales_invoices\` & \`purchase_invoices\` -> \`Invoice\` (line items mapped with \`net_amount\` excluding VAT so expense figures reflect net spend; \`dueDate\` omitted when Sage returns null so undated open invoices are never misclassified as overdue).
- \`bank_accounts\` + \`bank_transactions\` -> \`BankTransaction\` (resolving \`bank_account.id\` to the canonical bank \`LedgerAccount\` ID and applying transaction-type sign conventions).
Left out: tax-rate lookup tables, journal entries, and multi-currency FX conversion—Buki preserves native currencies (\`${[...new Set(store.finance.invoices.map((i) => i.currency))].join(", ") || "GBP, EUR"}\`) without inventing conversion rates.

## How it stays in sync
- Initial sync pulls paginated \`$items\` envelopes across all resources (\`$next\` traversal) and writes an atomic snapshot to \`.data/store.json\` (${store.finance.accounts.length} accounts, ${store.finance.parties.length} contacts, ${store.finance.invoices.length} invoices, ${store.finance.bankTransactions.length} bank transactions).
- Autonomous scheduler triggers \`runSync()\` every ${scheduler.intervalSec}s without user interaction, computing stable-JSON record diffs (\`added\`, \`changed\`, \`removed\`) per sync run.
- Incremental reads pass \`updated_or_created_since\` when requested, merging updated records by canonical ID.

## When Sage is slow, down, or returns something unexpected
- **Expired token (300s TTL)**: \`ensureFreshToken()\` proactively refreshes within 60s of expiry via \`POST /token\`.
- **Rate limit (429), timeout (10s \`AbortSignal.timeout\`), or malformed \`$items\` envelope**: \`SageClient\` throws a typed \`SageClientError\`. \`runSync()\` catches the error, logs a failed \`SyncRun\` with \`ok: false\` and exact error text, and leaves the previous canonical store completely untouched so Buki never shows zeroed metrics during an outage.

## What I would still worry about
- Sage v3.1 credit notes (\`sales_credit_notes\` / \`purchase_credit_notes\`) reducing true customer receivables.
- Opening bank balances vs. transaction-sum cash when historical bank statements predate the synced transaction window.
- Webhook signatures / distributed locking if multiple Buki worker replicas schedule concurrent syncs.
`;
    res.type("text/markdown").send(note);
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(process.cwd(), "dist")));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Buki + Sage server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
