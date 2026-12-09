/**
 * Sage Accounting v3.1 Sandbox Engine (UK Standard VAT-registered trial pack).
 *
 * Serves authentic Sage Accounting v3.1 `$items` / `$next` paginated envelopes
 * so the connector exercises the exact same pagination, normalization, token
 * expiry/refresh, incremental `updated_or_created_since`, and error-handling
 * paths as a live Sage Business Cloud trial.
 */

import type {
  SageBankAccount,
  SageBankTransaction,
  SageContact,
  SageEnvelope,
  SageLedgerAccount,
  SagePurchaseInvoice,
  SageSalesInvoice,
  SageTokenResponse,
} from "./raw/types";

export type SageFaultMode = "none" | "expired_token" | "rate_limit" | "timeout" | "bad_shape";

export interface SageSandboxState {
  businessId: string;
  businessName: string;
  faultMode: SageFaultMode;
  tokenExpiresAtMs: number;
  refreshCount: number;
  ledgerAccounts: SageLedgerAccount[];
  contacts: SageContact[];
  salesInvoices: SageSalesInvoice[];
  purchaseInvoices: SagePurchaseInvoice[];
  bankAccounts: SageBankAccount[];
  bankTransactions: SageBankTransaction[];
}

function createInitialState(): SageSandboxState {
  return {
    businessId: "gb-trial-halden-ltd-001",
    businessName: "Halden Instruments Ltd (Sage UK Trial)",
    faultMode: "none",
    tokenExpiresAtMs: Date.now() + 240_000, // 4 minutes remaining (Sage tokens expire in 300s)
    refreshCount: 0,
    ledgerAccounts: [
      {
        id: "acc-1200",
        name: "Operating Current Account (GBP)",
        nominal_code: 1200,
        ledger_account_type: { id: "BANK", displayed_as: "Bank" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-1210",
        name: "Treasury Reserve Account (GBP)",
        nominal_code: 1210,
        ledger_account_type: { id: "BANK", displayed_as: "Bank" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-1220",
        name: "Euro Clearing Account (EUR)",
        nominal_code: 1220,
        ledger_account_type: { id: "BANK", displayed_as: "Bank" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-1100",
        name: "Debtors Control Account",
        nominal_code: 1100,
        ledger_account_type: { id: "CURRENT_ASSETS", displayed_as: "Current Assets" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-2100",
        name: "Creditors Control Account",
        nominal_code: 2100,
        ledger_account_type: { id: "CURRENT_LIABILITY", displayed_as: "Current Liability" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-4000",
        name: "Platform & Consulting Sales",
        nominal_code: 4000,
        ledger_account_type: { id: "SALES", displayed_as: "Sales" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-5000",
        name: "Direct Contractors",
        nominal_code: 5000,
        ledger_account_type: { id: "DIRECT_EXPENSES", displayed_as: "Direct Expenses" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-7100",
        name: "Rent & Studio Premises",
        nominal_code: 7100,
        ledger_account_type: { id: "OVERHEADS", displayed_as: "Overheads" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-7500",
        name: "Software Subscriptions & Cloud",
        nominal_code: 7500,
        ledger_account_type: { id: "OVERHEADS", displayed_as: "Overheads" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "acc-7600",
        name: "Legal & Accounting Fees",
        nominal_code: 7600,
        ledger_account_type: { id: "OVERHEADS", displayed_as: "Overheads" },
        updated_at: "2026-11-01T09:00:00Z",
      },
    ],
    contacts: [
      {
        id: "con-2001",
        name: "Northgate Analytics Ltd",
        contact_types: [{ id: "CUSTOMER", displayed_as: "Customer" }],
        email: "accounts@northgate.example.co.uk",
        updated_at: "2026-11-10T11:20:00Z",
      },
      {
        id: "con-2002",
        name: "Pinecrest Health Group",
        contact_types: [{ id: "CUSTOMER", displayed_as: "Customer" }],
        email: "payables@pinecrest.example.co.uk",
        updated_at: "2026-11-12T10:45:00Z",
      },
      {
        id: "con-2003",
        name: "Tolliver & Reed LLP",
        contact_types: [{ id: "CUSTOMER", displayed_as: "Customer" }],
        // Intentionally omit email to demonstrate absent-not-default rule
        updated_at: "2026-11-18T13:05:00Z",
      },
      {
        id: "con-2004",
        name: "Kestrel Mobility GmbH",
        contact_types: [{ id: "CUSTOMER", displayed_as: "Customer" }],
        email: "finance@kestrel.example.de",
        updated_at: "2026-11-22T09:15:00Z",
      },
      {
        id: "con-2005",
        name: "Ovelo Cloud Services",
        contact_types: [{ id: "VENDOR", displayed_as: "Supplier" }],
        email: "billing@ovelo.example.io",
        updated_at: "2026-11-02T08:30:00Z",
      },
      {
        id: "con-2006",
        name: "Bluestem Workspace UK",
        contact_types: [{ id: "VENDOR", displayed_as: "Supplier" }],
        email: "invoices@bluestem.example.co.uk",
        updated_at: "2026-11-01T11:00:00Z",
      },
      {
        id: "con-2007",
        name: "Linear & Figma EMEA",
        contact_types: [{ id: "VENDOR", displayed_as: "Supplier" }],
        email: "ar@workspace-tools.example",
        updated_at: "2026-11-14T14:20:00Z",
      },
      {
        id: "con-2008",
        name: "Alder & Co Chartered Accountants",
        contact_types: [{ id: "VENDOR", displayed_as: "Supplier" }],
        email: "billing@alderco.example.co.uk",
        updated_at: "2026-11-20T16:10:00Z",
      },
    ],
    salesInvoices: [
      {
        id: "si-3001",
        invoice_number: "SI-3001",
        contact: { id: "con-2001", displayed_as: "Northgate Analytics Ltd" },
        date: "2026-11-04",
        due_date: "2026-11-24",
        status: { id: "PAID", displayed_as: "Paid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 24000,
        tax_amount: 4800,
        total_amount: 28800,
        outstanding_amount: 0,
        invoice_lines: [
          {
            description: "Q4 Platform License — Northgate Enterprise",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 24000,
            tax_amount: 4800,
            total_amount: 28800,
          },
        ],
        updated_at: "2026-11-22T15:40:00Z",
      },
      {
        id: "si-3002",
        invoice_number: "SI-3002",
        contact: { id: "con-2002", displayed_as: "Pinecrest Health Group" },
        date: "2026-11-06",
        due_date: "2026-11-28",
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 12000,
        tax_amount: 2400,
        total_amount: 14400,
        outstanding_amount: 14400,
        invoice_lines: [
          {
            description: "Clinical Telemetry Rollout, November Sprint",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 12000,
            tax_amount: 2400,
            total_amount: 14400,
          },
        ],
        updated_at: "2026-11-06T09:12:00Z",
      },
      {
        id: "si-3003",
        invoice_number: "SI-3003",
        contact: { id: "con-2003", displayed_as: "Tolliver & Reed LLP" },
        date: "2026-11-10",
        due_date: "2026-12-02",
        status: { id: "PART_PAID", displayed_as: "Part Paid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 7500,
        tax_amount: 1500,
        total_amount: 9000,
        outstanding_amount: 4200,
        invoice_lines: [
          {
            description: "Compliance Audit Module, Annual Seat Pack",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 7500,
            tax_amount: 1500,
            total_amount: 9000,
          },
        ],
        updated_at: "2026-11-29T14:02:00Z",
      },
      {
        id: "si-3004",
        invoice_number: "SI-3004",
        contact: { id: "con-2004", displayed_as: "Kestrel Mobility GmbH" },
        date: "2026-11-14",
        due_date: "2026-12-04",
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "EUR", displayed_as: "Euro (EUR)" },
        net_amount: 8500,
        tax_amount: 0,
        total_amount: 8500,
        outstanding_amount: 8500,
        invoice_lines: [
          {
            description: "EU Fleet Connector Integration (Reverse Charge)",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 8500,
            tax_amount: 0,
            total_amount: 8500,
          },
        ],
        updated_at: "2026-11-14T11:30:00Z",
      },
      {
        id: "si-3005",
        invoice_number: "SI-3005",
        contact: { id: "con-2001", displayed_as: "Northgate Analytics Ltd" },
        date: "2026-12-02",
        due_date: "2027-01-02",
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 15000,
        tax_amount: 3000,
        total_amount: 18000,
        outstanding_amount: 18000,
        invoice_lines: [
          {
            description: "December Managed Infrastructure Retainer",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 15000,
            tax_amount: 3000,
            total_amount: 18000,
          },
        ],
        updated_at: "2026-12-02T10:15:00Z",
      },
      {
        id: "si-3006",
        invoice_number: "SI-3006",
        contact: { id: "con-2002", displayed_as: "Pinecrest Health Group" },
        date: "2026-12-04",
        // Intentionally omit due_date to prove absent-not-default honesty!
        due_date: null,
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 5000,
        tax_amount: 1000,
        total_amount: 6000,
        outstanding_amount: 6000,
        invoice_lines: [
          {
            description: "Ad-hoc Data Migration Workshop",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 5000,
            tax_amount: 1000,
            total_amount: 6000,
          },
        ],
        updated_at: "2026-12-04T09:00:00Z",
      },
      {
        id: "si-3007",
        invoice_number: "SI-3007",
        contact: { id: "con-2003", displayed_as: "Tolliver & Reed LLP" },
        date: "2026-12-05",
        due_date: "2027-01-04",
        status: { id: "DRAFT", displayed_as: "Draft" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 3500,
        tax_amount: 700,
        total_amount: 4200,
        outstanding_amount: 4200,
        invoice_lines: [
          {
            description: "Draft Add-on Seat Expansion",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 3500,
            tax_amount: 700,
            total_amount: 4200,
          },
        ],
        updated_at: "2026-12-05T16:40:00Z",
      },
      {
        id: "si-3008",
        invoice_number: "SI-3008",
        contact: { id: "con-2001", displayed_as: "Northgate Analytics Ltd" },
        date: "2026-11-19",
        due_date: "2026-12-19",
        status: { id: "VOID", displayed_as: "Void" },
        void_reason: "Duplicate invoice raised in error",
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 2500,
        tax_amount: 500,
        total_amount: 3000,
        outstanding_amount: 0,
        invoice_lines: [
          {
            description: "Cancelled training workshop",
            ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
            net_amount: 2500,
            tax_amount: 500,
            total_amount: 3000,
          },
        ],
        updated_at: "2026-11-20T08:15:00Z",
      },
    ],
    purchaseInvoices: [
      {
        id: "pi-4101",
        vendor_reference: "OV-88412",
        contact: { id: "con-2005", displayed_as: "Ovelo Cloud Services" },
        date: "2026-11-03",
        due_date: "2026-12-03",
        status: { id: "PAID", displayed_as: "Paid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 3250,
        tax_amount: 650,
        total_amount: 3900,
        outstanding_amount: 0,
        invoice_lines: [
          {
            description: "Production Kubernetes & Postgres Cluster (Nov)",
            ledger_account: { id: "acc-7500", displayed_as: "Software Subscriptions & Cloud" },
            net_amount: 2650,
            tax_amount: 530,
            total_amount: 3180,
          },
          {
            description: "APM Observability & Log Retention (Nov)",
            ledger_account: { id: "acc-7500", displayed_as: "Software Subscriptions & Cloud" },
            net_amount: 600,
            tax_amount: 120,
            total_amount: 720,
          },
        ],
        updated_at: "2026-11-05T10:30:00Z",
      },
      {
        id: "pi-4102",
        vendor_reference: "LF-2026-11",
        contact: { id: "con-2007", displayed_as: "Linear & Figma EMEA" },
        date: "2026-11-14",
        due_date: "2026-11-28",
        status: { id: "PAID", displayed_as: "Paid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 1180,
        tax_amount: 236,
        total_amount: 1416,
        outstanding_amount: 0,
        invoice_lines: [
          {
            description: "Design & Issue Tracking Workspace (22 seats)",
            ledger_account: { id: "acc-7500", displayed_as: "Software Subscriptions & Cloud" },
            net_amount: 1180,
            tax_amount: 236,
            total_amount: 1416,
          },
        ],
        updated_at: "2026-11-15T12:00:00Z",
      },
      {
        id: "pi-4103",
        vendor_reference: "BW-1126",
        contact: { id: "con-2006", displayed_as: "Bluestem Workspace UK" },
        date: "2026-11-01",
        due_date: "2026-11-30",
        status: { id: "PAID", displayed_as: "Paid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 6800,
        tax_amount: 1360,
        total_amount: 8160,
        outstanding_amount: 0,
        invoice_lines: [
          {
            description: "London Clerkenwell Office Lease — November",
            ledger_account: { id: "acc-7100", displayed_as: "Rent & Studio Premises" },
            net_amount: 6450,
            tax_amount: 1290,
            total_amount: 7740,
          },
          {
            description: "Room Booking & Access SaaS Add-on",
            ledger_account: { id: "acc-7500", displayed_as: "Software Subscriptions & Cloud" },
            net_amount: 350,
            tax_amount: 70,
            total_amount: 420,
          },
        ],
        updated_at: "2026-11-01T12:00:00Z",
      },
      {
        id: "pi-4104",
        vendor_reference: "ALD-991",
        contact: { id: "con-2008", displayed_as: "Alder & Co Chartered Accountants" },
        date: "2026-11-21",
        due_date: "2026-12-21",
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 2200,
        tax_amount: 440,
        total_amount: 2640,
        outstanding_amount: 2640,
        invoice_lines: [
          {
            description: "Monthly Statutory Close & VAT Filing",
            ledger_account: { id: "acc-7600", displayed_as: "Legal & Accounting Fees" },
            net_amount: 2200,
            tax_amount: 440,
            total_amount: 2640,
          },
        ],
        updated_at: "2026-11-21T16:15:00Z",
      },
      {
        id: "pi-4105",
        vendor_reference: "OV-89104",
        contact: { id: "con-2005", displayed_as: "Ovelo Cloud Services" },
        date: "2026-12-03",
        due_date: "2027-01-02",
        status: { id: "UNPAID", displayed_as: "Unpaid" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        net_amount: 2940,
        tax_amount: 588,
        total_amount: 3528,
        outstanding_amount: 3528,
        invoice_lines: [
          {
            description: "Cloud Hosting & AI Inference Usage (Dec Forecast)",
            ledger_account: { id: "acc-7500", displayed_as: "Software Subscriptions & Cloud" },
            net_amount: 2940,
            tax_amount: 588,
            total_amount: 3528,
          },
        ],
        updated_at: "2026-12-03T07:45:00Z",
      },
    ],
    bankAccounts: [
      {
        id: "ba-1",
        account_name: "Operating Current Account (GBP)",
        main_bank_account: true,
        ledger_account: { id: "acc-1200", displayed_as: "Operating Current Account (GBP)" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "ba-2",
        account_name: "Treasury Reserve Account (GBP)",
        main_bank_account: false,
        ledger_account: { id: "acc-1210", displayed_as: "Treasury Reserve Account (GBP)" },
        currency: { id: "GBP", displayed_as: "Pound Sterling (GBP)" },
        updated_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "ba-3",
        account_name: "Euro Clearing Account (EUR)",
        main_bank_account: false,
        ledger_account: { id: "acc-1220", displayed_as: "Euro Clearing Account (EUR)" },
        currency: { id: "EUR", displayed_as: "Euro (EUR)" },
        updated_at: "2026-11-01T09:00:00Z",
      },
    ],
    bankTransactions: [
      {
        id: "bt-5001",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "DEPOSIT", displayed_as: "Other Receipt" },
        date: "2026-11-01",
        total_amount: 84000,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Opening operating sweep from reserve",
        updated_at: "2026-11-01T09:05:00Z",
      },
      {
        id: "bt-5002",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "PAYMENT", displayed_as: "Vendor Payment" },
        date: "2026-11-01",
        total_amount: 8160,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Bluestem Workspace UK — BW-1126",
        contact: { id: "con-2006", displayed_as: "Bluestem Workspace UK" },
        updated_at: "2026-11-01T12:05:00Z",
      },
      {
        id: "bt-5003",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "PAYMENT", displayed_as: "Vendor Payment" },
        date: "2026-11-05",
        total_amount: 3900,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Ovelo Cloud Services — OV-88412",
        contact: { id: "con-2005", displayed_as: "Ovelo Cloud Services" },
        updated_at: "2026-11-05T10:35:00Z",
      },
      {
        id: "bt-5004",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "PAYMENT", displayed_as: "Other Payment" },
        date: "2026-11-12",
        total_amount: 5400,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Contractor — Systems Architecture Sprint",
        ledger_account: { id: "acc-5000", displayed_as: "Direct Contractors" },
        updated_at: "2026-11-12T16:10:00Z",
      },
      {
        id: "bt-5005",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "PAYMENT", displayed_as: "Vendor Payment" },
        date: "2026-11-15",
        total_amount: 1416,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Linear & Figma EMEA — LF-2026-11",
        contact: { id: "con-2007", displayed_as: "Linear & Figma EMEA" },
        updated_at: "2026-11-15T12:05:00Z",
      },
      {
        id: "bt-5006",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "RECEIPT", displayed_as: "Customer Receipt" },
        date: "2026-11-22",
        total_amount: 28800,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Northgate Analytics Ltd — SI-3001",
        contact: { id: "con-2001", displayed_as: "Northgate Analytics Ltd" },
        updated_at: "2026-11-22T15:40:00Z",
      },
      {
        id: "bt-5007",
        bank_account: { id: "ba-1", displayed_as: "Operating Current Account (GBP)" },
        transaction_type: { id: "RECEIPT", displayed_as: "Customer Receipt" },
        date: "2026-11-29",
        total_amount: 4800,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Tolliver & Reed LLP — Part Payment SI-3003",
        contact: { id: "con-2003", displayed_as: "Tolliver & Reed LLP" },
        updated_at: "2026-11-29T14:02:00Z",
      },
      {
        id: "bt-5008",
        bank_account: { id: "ba-2", displayed_as: "Treasury Reserve Account (GBP)" },
        transaction_type: { id: "DEPOSIT", displayed_as: "Other Receipt" },
        date: "2026-11-01",
        total_amount: 215000,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Treasury reserve balance brought forward",
        updated_at: "2026-11-01T08:30:00Z",
      },
      {
        id: "bt-5009",
        bank_account: { id: "ba-2", displayed_as: "Treasury Reserve Account (GBP)" },
        transaction_type: { id: "DEPOSIT", displayed_as: "Other Receipt" },
        date: "2026-11-30",
        total_amount: 420,
        currency: { id: "GBP", displayed_as: "GBP" },
        details: "Monthly treasury interest credit",
        updated_at: "2026-11-30T23:55:00Z",
      },
      {
        id: "bt-5010",
        bank_account: { id: "ba-3", displayed_as: "Euro Clearing Account (EUR)" },
        transaction_type: { id: "DEPOSIT", displayed_as: "Other Receipt" },
        date: "2026-11-03",
        total_amount: 32500,
        currency: { id: "EUR", displayed_as: "EUR" },
        details: "DACH enterprise settlement float",
        updated_at: "2026-11-03T11:00:00Z",
      },
    ],
  };
}

export class SageSandbox {
  private state: SageSandboxState = createInitialState();

  getState(): SageSandboxState {
    return this.state;
  }

  reset(): void {
    this.state = createInitialState();
  }

  setFaultMode(mode: SageFaultMode): void {
    this.state.faultMode = mode;
    if (mode === "expired_token") {
      this.state.tokenExpiresAtMs = Date.now() - 10_000;
    } else if (mode === "none" && this.state.tokenExpiresAtMs < Date.now()) {
      this.state.tokenExpiresAtMs = Date.now() + 240_000;
    }
  }

  refreshToken(): SageTokenResponse {
    this.state.refreshCount += 1;
    this.state.tokenExpiresAtMs = Date.now() + 300_000;
    if (this.state.faultMode === "expired_token") {
      // Auto-recover after refresh just like real OAuth refresh!
      this.state.faultMode = "none";
    }
    return {
      access_token: `sage_sandbox_access_${this.state.refreshCount}_${Date.now()}`,
      refresh_token: `sage_sandbox_refresh_${this.state.refreshCount}`,
      expires_in: 300,
      token_type: "bearer",
      scope: "readonly",
    };
  }

  /**
   * Simulates paginated Sage Accounting v3.1 list endpoints (`$items` + `$next`).
   * Uses `items_per_page=4` so multi-page `$next` traversal is exercised on every sync.
   */
  paginate<T extends { updated_at?: string }>(
    items: T[],
    page = 1,
    itemsPerPage = 4,
    updatedOrCreatedSince?: string,
  ): SageEnvelope<T> {
    const filtered = updatedOrCreatedSince
      ? items.filter((item) => !item.updated_at || item.updated_at >= updatedOrCreatedSince)
      : items;
    const total = filtered.length;
    const start = (page - 1) * itemsPerPage;
    const slice = filtered.slice(start, start + itemsPerPage);
    const hasNext = start + itemsPerPage < total;
    const hasBack = page > 1;
    return {
      $total: total,
      $page: page,
      $itemsPerPage: itemsPerPage,
      $next: hasNext ? `?page=${page + 1}&items_per_page=${itemsPerPage}` : null,
      $back: hasBack ? `?page=${page - 1}&items_per_page=${itemsPerPage}` : null,
      $items: slice,
    };
  }

  addSalesInvoice(input: {
    contactId: string;
    description: string;
    netAmount: number;
    currency: string;
    date: string;
    dueDate?: string;
    status: "UNPAID" | "PAID";
  }): SageSalesInvoice {
    const contact = this.state.contacts.find((c) => c.id === input.contactId) ?? this.state.contacts[0];
    const nextNum = 3009 + this.state.salesInvoices.length;
    const id = `si-${nextNum}`;
    const invoiceNumber = `SI-${nextNum}`;
    const taxAmount = input.currency === "GBP" ? Math.round(input.netAmount * 0.2) : 0;
    const totalAmount = input.netAmount + taxAmount;
    const nowIso = new Date().toISOString();

    const created: SageSalesInvoice = {
      id,
      invoice_number: invoiceNumber,
      contact: { id: contact.id, displayed_as: contact.name },
      date: input.date,
      due_date: input.dueDate ?? null,
      status: { id: input.status, displayed_as: input.status === "PAID" ? "Paid" : "Unpaid" },
      currency: { id: input.currency, displayed_as: input.currency },
      net_amount: input.netAmount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      outstanding_amount: input.status === "PAID" ? 0 : totalAmount,
      invoice_lines: [
        {
          description: input.description,
          ledger_account: { id: "acc-4000", displayed_as: "Platform & Consulting Sales" },
          net_amount: input.netAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
        },
      ],
      updated_at: nowIso,
    };
    this.state.salesInvoices.unshift(created);
    return created;
  }

  addPurchaseInvoice(input: {
    contactId: string;
    description: string;
    ledgerAccountId: string;
    netAmount: number;
    currency: string;
    date: string;
  }): SagePurchaseInvoice {
    const contact =
      this.state.contacts.find((c) => c.id === input.contactId) ??
      this.state.contacts.find((c) => c.id === "con-2005") ??
      this.state.contacts[0];
    const account =
      this.state.ledgerAccounts.find((a) => a.id === input.ledgerAccountId) ??
      this.state.ledgerAccounts.find((a) => a.id === "acc-7500")!;
    const nextNum = 4106 + this.state.purchaseInvoices.length;
    const id = `pi-${nextNum}`;
    const vendorRef = `SAGE-${nextNum}`;
    const taxAmount = input.currency === "GBP" ? Math.round(input.netAmount * 0.2) : 0;
    const totalAmount = input.netAmount + taxAmount;
    const nowIso = new Date().toISOString();

    const created: SagePurchaseInvoice = {
      id,
      vendor_reference: vendorRef,
      contact: { id: contact.id, displayed_as: contact.name },
      date: input.date,
      due_date: "2026-12-28",
      status: { id: "UNPAID", displayed_as: "Unpaid" },
      currency: { id: input.currency, displayed_as: input.currency },
      net_amount: input.netAmount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      outstanding_amount: totalAmount,
      invoice_lines: [
        {
          description: input.description,
          ledger_account: { id: account.id, displayed_as: account.name },
          net_amount: input.netAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
        },
      ],
      updated_at: nowIso,
    };
    this.state.purchaseInvoices.unshift(created);
    return created;
  }

  markInvoicePaid(id: string): SageSalesInvoice | SagePurchaseInvoice | null {
    const nowIso = new Date().toISOString();
    const sale = this.state.salesInvoices.find((i) => i.id === id);
    if (sale) {
      sale.status = { id: "PAID", displayed_as: "Paid" };
      sale.outstanding_amount = 0;
      sale.updated_at = nowIso;
      return sale;
    }
    const purchase = this.state.purchaseInvoices.find((i) => i.id === id);
    if (purchase) {
      purchase.status = { id: "PAID", displayed_as: "Paid" };
      purchase.outstanding_amount = 0;
      purchase.updated_at = nowIso;
      return purchase;
    }
    return null;
  }
}

export const sageSandbox = new SageSandbox();
