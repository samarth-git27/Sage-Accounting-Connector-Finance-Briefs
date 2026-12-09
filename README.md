# Buki — Sage Business Cloud Accounting v3.1 Connector

Brings **Sage Business Cloud Accounting v3.1** data into **Buki's Briefs and Finance** modules and keeps it synchronized automatically on a background schedule without manual intervention.

Designed around Buki's canonical `FinanceProvider` contract (`buki-connector-kit`), this application connects to either a **live Sage UK Accounting v3.1** business via OAuth 2.0 or an interactive **Sage v3.1 UK Trial Sandbox** with live record mutation and fault simulation.

---

## Core Capabilities

- **Sage v3.1 Canonical Connector (`src/data/canonical/sage/`)**: It Pulls `ledger_accounts`, `contacts`, `sales_invoices`, `purchase_invoices`, `bank_accounts`, and `bank_transactions` using `?attributes=all` and `$next` envelope pagination, normalizing them into Buki's `LedgerAccount`, `Party`, `Invoice`, and `BankTransaction` models.
- **Strict Canonical Integrity**:
  - **Absent, never defaulted**: Optional fields omitted or blank in Sage (`dueDate`, `email`, `code`) remain `undefined` rather than being coerced to `""` or synthetic defaults, preventing undated open invoices from being misclassified as overdue.
  - **Native multi-currency preservation**: Totals across `GBP`, `EUR`, and `USD` remain separate per currency without inventing FX conversion rates.
  - **Net-of-VAT line extraction**: Invoice line items map `net_amount` (excluding VAT) into spend breakdowns so expense briefs reflect net cost.
- **Founder Briefs (`POST /api/brief`)**: Answers natural-language operational questions (*"Who owes us money?"*, *"What did we spend on software last month?"*, *"How much cash do we have?"*, *"What did we invoice last month?"*, *"Biggest customers"*, plus HR headcount/payroll queries from BambooHR) with deterministic calculations, source citations, sync timestamps, and explicit missing-field disclosures.
- **Finance Module**: Live multi-currency cash by bank account, monthly invoiced revenue, overdue vs. undated open receivables, net expense spend by nominal account, top customers, and a filterable invoice ledger.
- **Autonomous Sync & Fault Isolation (`src/lib/sync/runSync.ts`)**: Runs a configurable background timer (default `30s`) with stable-JSON diff tracking (`+added / ~changed / -removed`), optional incremental `updated_or_created_since` reads, atomic `.data/store.json` writes, proactive OAuth token refresh within 60s of expiry, and domain-isolated failure handling that preserves prior synced data during Sage outages.

---

## Architecture & Data Mapping

```text
Sage Accounting v3.1 (Live OAuth 2.0 or Sandbox)
   │  GET /ledger_accounts, /contacts, /sales_invoices,
   │      /purchase_invoices, /bank_accounts, /bank_transactions
   │      (?attributes=all, $next pagination, updated_or_created_since)
   ▼
SageClient (src/data/canonical/sage/client.ts)
   │  Proactive 60s token refresh · 10s AbortSignal timeout · Typed SageClientError
   ▼
Normalizer (src/data/canonical/sage/normalize.ts)
   │  sage:<id> prefix · Absent-not-default · Net-of-VAT lines · Bank-to-ledger IDs
   ▼
sageProvider (src/data/canonical/sage/provider.ts) ──► FinanceProvider contract
   │
   ▼
runSync() + Atomic Store (.data/store.json)
   ├──► Briefs Engine (src/lib/brief/answer.ts)
   ├──► Finance Figures (src/lib/finance/figures.ts)
   └──► Canonical Validator (src/lib/check/validate.ts)
```

### Sage v3.1 to Buki Canonical Mapping

| Sage v3.1 Endpoint | Canonical Record | Key Rules |
|---|---|---|
| `GET /ledger_accounts` | `LedgerAccount` | Maps `nominal_code` → `code` (omitted if null/blank) and `ledger_account_type` → `asset` / `liability` / `equity` / `income` / `expense`. |
| `GET /contacts` | `Party` | Maps `contact_types` (`CUSTOMER` / `VENDOR`) → `customer` / `supplier` / `both`; omits blank `email`. |
| `GET /sales_invoices` & `/purchase_invoices` | `Invoice` | Extracts `invoice_lines` with `net_amount` (ex-VAT), omits null `due_date`, forces `outstanding = 0` on `paid`/`void`. |
| `GET /bank_accounts` + `/bank_transactions` | `BankTransaction` | Resolves `bank_account.id` to its underlying bank `LedgerAccount` ID and applies signed cashflow direction. |

---

## Repository Structure

```text
├── server.ts                              # Express server, API routes, Vite middleware, & sync scheduler
├── src/
│   ├── App.tsx                            # Main Buki workspace shell & polling state
│   ├── components/
│   │   ├── BriefsView.tsx                 # Natural-language Briefs Q&A with cited sources
│   │   ├── FinanceView.tsx                # Multi-currency KPIs, spend ledger, & filterable invoices
│   │   ├── ConnectorView.tsx              # Live Sage OAuth, scheduler controls, sandbox & fault simulator
│   │   ├── ContractView.tsx               # Canonical validation findings, mapping table, & submission note
│   │   ├── Sidebar.tsx                    # Workspace navigation & connector freshness footer
│   │   └── TopBar.tsx                     # Active breadcrumb, countdown, & manual Sync trigger
│   ├── data/canonical/
│   │   ├── types.ts                       # Canonical HR & Finance interfaces
│   │   ├── providers/                     # FinanceProvider & HrProvider interfaces + registry
│   │   ├── bamboohr/seed.ts               # Deterministic HR roster provider
│   │   └── sage/
│   │       ├── raw/types.ts               # Sage Business Cloud Accounting v3.1 envelope & resource types
│   │       ├── client.ts                  # HTTP client, OAuth 2.0 exchange/refresh, $next pagination
│   │       ├── normalize.ts               # Pure Sage → Canonical mapping functions
│   │       ├── normalize.test.ts          # Normalization & absent-field unit tests
│   │       ├── provider.ts                # FinanceProvider implementation for Sage
│   │       └── sandbox.ts                 # UK VAT trial dataset, live invoice mutations, & fault modes
│   └── lib/
│       ├── brief/                         # Deterministic Brief Q&A engine & unit tests
│       ├── check/                         # Canonical schema/referential validator & unit tests
│       ├── finance/figures.ts             # Multi-currency balances, AR, revenue, & net spend calculators
│       ├── people/figures.ts              # HR headcount & payroll breakdown calculators
│       ├── store/store.ts                 # Atomic temp-file + rename JSON store (.data/store.json)
│       ├── sync/runSync.ts                # Full/incremental sync runner, diffing, & domain isolation
│       └── format.ts                      # UTC date, month, & native currency formatting
└── .env.example                           # Environment variable template
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- `npm` or `bun`

### Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables (optional for Sandbox mode; required for Live Sage UK OAuth):
   ```bash
   cp .env.example .env
   ```

3. Start the full-stack development server on port `3000`:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`. On startup, the server executes an initial sync and schedules automatic background syncs every `SYNC_INTERVAL_SECONDS` (default `30` seconds).

---

## Connecting a Live Sage UK Account (OAuth 2.0)

1. Register an app in the [Sage Developer Self Service Portal](https://developerselfservice.sageone.com/) and add your callback URL (e.g., `http://localhost:3000/api/sage/callback` or your hosted HTTPS `/api/sage/callback` URL).
2. Set `SAGE_CLIENT_ID` and `SAGE_CLIENT_SECRET` in your environment (or runtime secrets). Do not commit `.env` or `.data/`.
3. Open the **Sage Connector** tab in Buki and click **Authorize Live Sage UK**.
4. Sign in with your Sage Business Cloud Accounting UK account and approve read-only (`readonly`) access.
5. Buki exchanges the authorization code at `https://oauth.accounting.sage.com/token`, resolves your business via `GET /businesses?attributes=all`, clears sandbox records, runs a full live sync, and persists tokens locally to `.data/sage-token.json` (auto-refreshing before the 300s access token expires).

Click **Use Sandbox** in the **Sage Connector** tab at any time to disconnect the live session and return to the built-in UK trial sandbox.

---

## Verification & Scripts

| Command | Purpose |
|---|---|
| `npm test` | Runs all 12 unit tests (`normalize.test.ts`, `answer.test.ts`, `validate.test.ts`) via `tsx --test`. |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`). |
| `npm run build` | Builds the production frontend bundle into `dist/`. |
| `npm run dev` | Starts Express + Vite middleware + background sync scheduler on port `3000`. |

### Demonstrating Autonomous Sync & Fault Resilience (Sandbox Mode)

1. Navigate to **Sage Connector**, submit a new invoice under **Make a change in Sage** (which writes directly to Sage without triggering Buki sync), and wait for the countdown timer in the top bar—Buki picks up the invoice automatically and logs `+1` in the sync ledger.
2. Arm **HTTP 429**, **10s Timeout**, or **Bad Envelope** under **Resilience & fault simulation**, run a sync, and confirm the **Sync run ledger** logs the typed error while **Briefs** and **Finance** retain all prior verified data.
3. Arm **Expired Token** to observe `SageClient` proactively refreshing the access token and incrementing **Token refreshes** without dropping the sync cycle.

---

## API Reference

| Method & Endpoint | Description |
|---|---|
| `GET /api/state` | Returns canonical store, computed Finance/HR figures, validation findings, scheduler state, and Sage connection metadata. |
| `POST /api/brief` | Answers a founder question `{ question }` strictly from the synced store with citations. |
| `POST /api/sync` | Triggers a manual sync (`{ incremental?: boolean }`). |
| `POST /api/scheduler` | Updates background cadence or pause/resume state (`{ enabled?, intervalSec? }`). |
| `GET /api/sage/auth-url` | Builds the Sage Accounting v3.1 OAuth 2.0 authorization URL with CSRF state. |
| `GET /api/sage/callback` | Handles the Sage OAuth callback, exchanges the code, and triggers initial live sync. |
| `POST /api/sage/disconnect` | Removes `.data/sage-token.json` and resets cleanly to Sandbox mode. |
| `GET /api/sage/sandbox` | Inspects current Sandbox dataset counts and raw Sage resources. |
| `POST /api/sage/sandbox/invoice` | Creates a sales or purchase invoice directly in the Sage sandbox. |
| `POST /api/sage/sandbox/invoice/:id/pay` | Marks a sandbox sales invoice as `PAID`. |
| `POST /api/sage/sandbox/fault` | Arms or clears fault simulation (`none`, `expired_token`, `rate_limit`, `timeout`, `bad_shape`). |
| `POST /api/sage/sandbox/reset` | Resets the Sage sandbox and canonical store to baseline trial data. |
| `GET /api/submission-note` | Generates a live markdown architecture & sync summary reflecting current store counts. |

---

## Deliberate Scope Cuts & Known Limitations

- **Sales & Purchase Credit Notes**: Not yet ingested; future support for `sales_credit_notes` and `purchase_credit_notes` would offset open customer receivables cleanly.
- **Opening Bank Balances**: Cash balances sum synced `BankTransaction` records; businesses with transaction histories predating the sync window require an opening-balance anchor.
- **Single-Process Scheduling**: The background scheduler runs in-process without distributed locking, assuming a single active Buki backend instance.
