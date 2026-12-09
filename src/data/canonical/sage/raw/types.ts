/**
 * Raw Sage Business Cloud Accounting API v3.1 response shapes.
 * Mirrors Sage's `$items` envelope pagination and exact resource schemas.
 */

export interface SageEnvelope<T> {
  $total: number;
  $page: number;
  $next: string | null;
  $back: string | null;
  $itemsPerPage: number;
  $items: T[];
}

export interface SageRef {
  id: string;
  displayed_as?: string;
  $path?: string;
}

export interface SageLedgerAccount {
  id: string;
  displayed_as?: string;
  name?: string;
  nominal_code?: number | string | null;
  ledger_account_type?: SageRef | null;
  included_in_chart?: boolean;
  updated_at?: string;
  created_at?: string;
}

export interface SageContact {
  id: string;
  displayed_as?: string;
  name?: string;
  contact_types?: SageRef[];
  email?: string | null;
  reference?: string | null;
  updated_at?: string;
  created_at?: string;
}

export interface SageInvoiceLine {
  id?: string;
  description?: string | null;
  ledger_account?: SageRef | null;
  net_amount?: number | string | null;
  tax_amount?: number | string | null;
  total_amount?: number | string | null;
}

export interface SageSalesInvoice {
  id: string;
  displayed_as?: string;
  invoice_number?: string | null;
  contact?: SageRef | null;
  date?: string | null;
  due_date?: string | null;
  status?: SageRef | null;
  currency?: SageRef | null;
  net_amount?: number | string | null;
  tax_amount?: number | string | null;
  total_amount?: number | string | null;
  outstanding_amount?: number | string | null;
  void_reason?: string | null;
  invoice_lines?: SageInvoiceLine[];
  updated_at?: string;
  created_at?: string;
}

export interface SagePurchaseInvoice {
  id: string;
  displayed_as?: string;
  vendor_reference?: string | null;
  invoice_number?: string | null;
  contact?: SageRef | null;
  date?: string | null;
  due_date?: string | null;
  status?: SageRef | null;
  currency?: SageRef | null;
  net_amount?: number | string | null;
  tax_amount?: number | string | null;
  total_amount?: number | string | null;
  outstanding_amount?: number | string | null;
  void_reason?: string | null;
  invoice_lines?: SageInvoiceLine[];
  updated_at?: string;
  created_at?: string;
}

export interface SageBankAccount {
  id: string;
  displayed_as?: string;
  account_name?: string;
  main_bank_account?: boolean;
  ledger_account?: SageRef | null;
  currency?: SageRef | null;
  updated_at?: string;
}

export interface SageBankTransaction {
  id: string;
  displayed_as?: string;
  bank_account?: SageRef | null;
  transaction_type?: SageRef | null;
  date?: string | null;
  total_amount?: number | string | null;
  currency?: SageRef | null;
  reference?: string | null;
  details?: string | null;
  ledger_account?: SageRef | null;
  contact?: SageRef | null;
  updated_at?: string;
  created_at?: string;
}

export interface SageTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
  requested_by_id?: string;
}

export interface SageBusiness {
  id: string;
  displayed_as: string;
  name?: string;
  country_code?: string;
}
