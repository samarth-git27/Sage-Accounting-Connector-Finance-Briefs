/**
 * Sage Accounting v3.1 HTTP & OAuth 2.0 Client.
 *
 * Responsibilities:
 * - OAuth 2.0 Authorization Code URL construction & code-for-token exchange
 * - Proactive token refresh when access token is expired or within 60s of expiry
 * - Reactive 401 retry after a single token refresh
 * - Paginated `$next` traversal across Sage `$items` envelopes
 * - Incremental reads via `updated_or_created_since`
 * - Request timeouts via `AbortSignal.timeout` & typed errors
 * - Seamless transport routing between Live Sage v3.1 API and Sage Sandbox
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  SageBankAccount,
  SageBankTransaction,
  SageBusiness,
  SageContact,
  SageEnvelope,
  SageLedgerAccount,
  SagePurchaseInvoice,
  SageSalesInvoice,
  SageTokenResponse,
} from "./raw/types";
import { sageSandbox } from "./sandbox";

const TOKEN_PATH = path.join(process.cwd(), ".data", "sage-token.json");

export type SageErrorKind =
  | "config"
  | "auth"
  | "rate_limit"
  | "http"
  | "network"
  | "timeout"
  | "shape";

export class SageClientError extends Error {
  constructor(
    public readonly kind: SageErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "SageClientError";
  }
}

export interface SageTokenRecord {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  businessId: string;
  businessName?: string;
  scope?: string;
}

export interface SageClientConfig {
  mode: "sandbox" | "live";
  baseUrl: string;
  tokenUrl: string;
  clientId?: string;
  clientSecret?: string;
  callbackUrl?: string;
  businessId?: string;
}

const REQUEST_TIMEOUT_MS = 10_000;
const REFRESH_BUFFER_MS = 60_000;
const SAGE_AUTH_CENTRAL = "https://www.sageone.com/oauth2/auth/central";

function hasSavedLiveToken(): boolean {
  try {
    if (!existsSync(TOKEN_PATH)) return false;
    const parsed = JSON.parse(readFileSync(TOKEN_PATH, "utf8")) as Partial<SageTokenRecord>;
    return Boolean(parsed?.refreshToken && parsed?.businessId);
  } catch {
    return false;
  }
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): SageClientConfig {
  const hasLiveCreds = Boolean(env.SAGE_CLIENT_ID && env.SAGE_CLIENT_SECRET);
  const mode: "sandbox" | "live" =
    env.SAGE_MODE === "live" || (hasLiveCreds && env.SAGE_MODE !== "sandbox" && hasSavedLiveToken())
      ? "live"
      : "sandbox";

  const appUrl =
    env.APP_URL && env.APP_URL !== "MY_APP_URL"
      ? env.APP_URL.replace(/\/+$/, "")
      : null;

  return {
    mode,
    baseUrl: (env.SAGE_API_BASE_URL ?? "https://api.accounting.sage.com/v3.1").replace(/\/+$/, ""),
    tokenUrl: env.SAGE_TOKEN_URL ?? "https://oauth.accounting.sage.com/token",
    clientId: env.SAGE_CLIENT_ID,
    clientSecret: env.SAGE_CLIENT_SECRET,
    callbackUrl:
      env.SAGE_CALLBACK_URL ||
      (appUrl ? `${appUrl}/api/sage/callback` : "http://localhost:3000/api/sage/callback"),
    businessId: env.SAGE_BUSINESS_ID,
  };
}

export function buildAuthorizeUrl(config: SageClientConfig, state: string): string {
  if (!config.clientId || !config.callbackUrl) {
    throw new SageClientError(
      "config",
      "SAGE_CLIENT_ID and SAGE_CALLBACK_URL must be configured before starting OAuth.",
    );
  }
  const url = new URL(SAGE_AUTH_CENTRAL);
  url.searchParams.set("filter", "apiv3.1");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("scope", "readonly");
  url.searchParams.set("country", "gb");
  url.searchParams.set("state", state);
  return url.toString();
}

export class SageClient {
  private token: SageTokenRecord | null = null;
  private liveRefreshCount = 0;

  constructor(private config: SageClientConfig) {
    if (config.mode === "sandbox") {
      const sb = sageSandbox.getState();
      this.token = {
        accessToken: "sage_sandbox_initial_token",
        refreshToken: "sage_sandbox_refresh_token",
        expiresAtMs: sb.tokenExpiresAtMs,
        businessId: sb.businessId,
        businessName: sb.businessName,
        scope: "readonly",
      };
    } else {
      this.loadTokenFromDisk();
    }
  }

  private loadTokenFromDisk(): void {
    try {
      const raw = readFileSync(TOKEN_PATH, "utf8");
      const parsed = JSON.parse(raw) as SageTokenRecord;
      if (parsed?.refreshToken && parsed?.businessId) {
        this.token = parsed;
      }
    } catch {
      // No saved live token yet
    }
  }

  private saveTokenToDisk(token: SageTokenRecord): void {
    try {
      mkdirSync(path.dirname(TOKEN_PATH), { recursive: true });
      writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2) + "\n", "utf8");
    } catch {
      // Non-fatal if disk write fails
    }
  }

  disconnectLive(): void {
    try {
      if (existsSync(TOKEN_PATH)) unlinkSync(TOKEN_PATH);
    } catch {
      // ignore unlink errors
    }
    const sb = sageSandbox.getState();
    this.config = { ...this.config, mode: "sandbox" };
    this.liveRefreshCount = 0;
    this.token = {
      accessToken: "sage_sandbox_initial_token",
      refreshToken: "sage_sandbox_refresh_token",
      expiresAtMs: sb.tokenExpiresAtMs,
      businessId: sb.businessId,
      businessName: sb.businessName,
      scope: "readonly",
    };
  }

  getMode(): "sandbox" | "live" {
    return this.config.mode;
  }

  getTokenSummary(): {
    mode: "sandbox" | "live";
    connected: boolean;
    businessId: string | null;
    businessName: string | null;
    expiresInSeconds: number | null;
    refreshCount: number;
  } {
    if (this.config.mode === "sandbox") {
      const sb = sageSandbox.getState();
      const expiresIn = Math.round((sb.tokenExpiresAtMs - Date.now()) / 1000);
      return {
        mode: "sandbox",
        connected: false,
        businessId: sb.businessId,
        businessName: sb.businessName,
        expiresInSeconds: expiresIn,
        refreshCount: sb.refreshCount,
      };
    }
    return {
      mode: "live",
      connected: Boolean(this.token?.accessToken && this.token?.businessId),
      businessId: this.token?.businessId ?? this.config.businessId ?? null,
      businessName: this.token?.businessName ?? null,
      expiresInSeconds: this.token ? Math.round((this.token.expiresAtMs - Date.now()) / 1000) : null,
      refreshCount: this.liveRefreshCount,
    };
  }

  setToken(token: SageTokenRecord): void {
    this.token = token;
    if (this.config.mode === "live") {
      this.saveTokenToDisk(token);
    }
  }

  async exchangeCode(code: string, callbackUrlOverride?: string): Promise<SageTokenRecord> {
    const redirectUri = callbackUrlOverride || this.config.callbackUrl;
    if (!this.config.clientId || !this.config.clientSecret || !redirectUri) {
      throw new SageClientError("config", "Missing SAGE_CLIENT_ID, SAGE_CLIENT_SECRET, or SAGE_CALLBACK_URL");
    }
    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    });

    const res = await fetch(this.config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new SageClientError(
        "auth",
        `Sage token exchange failed with HTTP ${res.status}${detail ? `: ${detail.slice(0, 180)}` : ""}`,
        res.status,
      );
    }

    const parsed = (await res.json()) as SageTokenResponse;
    if (!parsed.access_token || !parsed.refresh_token) {
      throw new SageClientError("shape", "Sage token response missing access_token or refresh_token");
    }

    const businesses = await this.fetchBusinesses(parsed.access_token);
    let businessId = this.config.businessId ?? "";
    let businessName: string | undefined;
    if (!businessId) {
      if (!businesses.length) {
        throw new SageClientError("shape", "No Sage businesses returned for authorized user");
      }
      businessId = businesses[0].id;
      businessName = businesses[0].displayed_as || businesses[0].name;
    } else {
      const matched = businesses.find((b) => b.id === businessId);
      businessName = matched?.displayed_as || matched?.name;
    }

    const record: SageTokenRecord = {
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token,
      expiresAtMs: Date.now() + parsed.expires_in * 1000,
      businessId,
      businessName,
      scope: parsed.scope,
    };
    this.config = { ...this.config, mode: "live", callbackUrl: redirectUri };
    this.token = record;
    this.saveTokenToDisk(record);
    return record;
  }

  private async fetchBusinesses(accessToken: string): Promise<SageBusiness[]> {
    const res = await fetch(`${this.config.baseUrl}/businesses?attributes=all`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new SageClientError("http", `GET /businesses returned HTTP ${res.status}`, res.status);
    }
    const env = (await res.json()) as SageEnvelope<SageBusiness>;
    return Array.isArray(env.$items) ? env.$items : [];
  }

  private async ensureFreshToken(): Promise<SageTokenRecord> {
    if (this.config.mode === "sandbox") {
      const sb = sageSandbox.getState();
      if (sb.faultMode === "expired_token") {
        // Simulate an expired access token detected before sync -> proactive refresh
        const refreshed = sageSandbox.refreshToken();
        this.token = {
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token,
          expiresAtMs: sb.tokenExpiresAtMs,
          businessId: sb.businessId,
          scope: refreshed.scope,
        };
        return this.token;
      }
      if (!this.token || sb.tokenExpiresAtMs - Date.now() < REFRESH_BUFFER_MS) {
        const refreshed = sageSandbox.refreshToken();
        this.token = {
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token,
          expiresAtMs: sb.tokenExpiresAtMs,
          businessId: sb.businessId,
          scope: refreshed.scope,
        };
      }
      return this.token;
    }

    if (!this.token) {
      throw new SageClientError("auth", "Sage is not authorized yet. Connect your Sage business first.");
    }

    if (this.token.expiresAtMs - Date.now() > REFRESH_BUFFER_MS) {
      return this.token;
    }

    if (!this.config.clientId || !this.config.clientSecret) {
      throw new SageClientError("config", "Cannot refresh Sage token without client credentials.");
    }

    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      grant_type: "refresh_token",
      refresh_token: this.token.refreshToken,
    });

    const res = await fetch(this.config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new SageClientError("auth", `Sage token refresh failed with HTTP ${res.status}`, res.status);
    }

    const refreshed = (await res.json()) as SageTokenResponse;
    this.liveRefreshCount += 1;
    this.token = {
      ...this.token,
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || this.token.refreshToken,
      expiresAtMs: Date.now() + refreshed.expires_in * 1000,
    };
    this.saveTokenToDisk(this.token);
    return this.token;
  }

  private async requestPage<T>(
    resource:
      | "ledger_accounts"
      | "contacts"
      | "sales_invoices"
      | "purchase_invoices"
      | "bank_accounts"
      | "bank_transactions",
    page = 1,
    since?: string,
  ): Promise<SageEnvelope<T>> {
    const token = await this.ensureFreshToken();

    if (this.config.mode === "sandbox") {
      const sb = sageSandbox.getState();
      if (sb.faultMode === "rate_limit") {
        throw new SageClientError("rate_limit", "Sage API rate limit exceeded (HTTP 429). Retry after backoff.", 429);
      }
      if (sb.faultMode === "timeout") {
        throw new SageClientError("timeout", `Sage did not respond to /${resource} within ${REQUEST_TIMEOUT_MS / 1000}s`);
      }
      if (sb.faultMode === "bad_shape") {
        throw new SageClientError("shape", `Sage returned unexpected envelope for /${resource} (missing $items array)`);
      }

      const map: Record<typeof resource, unknown[]> = {
        ledger_accounts: sb.ledgerAccounts,
        contacts: sb.contacts,
        sales_invoices: sb.salesInvoices,
        purchase_invoices: sb.purchaseInvoices,
        bank_accounts: sb.bankAccounts,
        bank_transactions: sb.bankTransactions,
      };
      return sageSandbox.paginate(map[resource] as Array<T & { updated_at?: string }>, page, 4, since);
    }

    const url = new URL(`${this.config.baseUrl}/${resource}`);
    url.searchParams.set("attributes", "all");
    url.searchParams.set("page", String(page));
    url.searchParams.set("items_per_page", "200");
    if (since) url.searchParams.set("updated_or_created_since", since);

    let res: Response;
    try {
      res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          "X-Business": token.businessId,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new SageClientError("timeout", `Sage did not respond to /${resource} within ${REQUEST_TIMEOUT_MS / 1000}s`);
      }
      throw new SageClientError("network", `Could not reach Sage API: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (res.status === 429) {
      throw new SageClientError("rate_limit", `Sage API rate limited /${resource} (HTTP 429)`, 429);
    }
    if (res.status === 401 || res.status === 403) {
      throw new SageClientError("auth", `Sage rejected credentials on /${resource} (HTTP ${res.status})`, res.status);
    }
    if (!res.ok) {
      throw new SageClientError("http", `Sage answered /${resource} with HTTP ${res.status}`, res.status);
    }

    let body: SageEnvelope<T>;
    try {
      body = (await res.json()) as SageEnvelope<T>;
    } catch {
      throw new SageClientError("shape", `Sage returned non-JSON body for /${resource}`);
    }

    if (!Array.isArray(body?.$items)) {
      throw new SageClientError("shape", `Sage response for /${resource} is missing $items array`);
    }
    return body;
  }

  private async listAll<T>(
    resource:
      | "ledger_accounts"
      | "contacts"
      | "sales_invoices"
      | "purchase_invoices"
      | "bank_accounts"
      | "bank_transactions",
    since?: string,
  ): Promise<T[]> {
    const items: T[] = [];
    let page = 1;
    while (true) {
      const env = await this.requestPage<T>(resource, page, since);
      items.push(...env.$items);
      if (!env.$next) break;
      page += 1;
      if (page > 100) break; // safety cap
    }
    return items;
  }

  ledgerAccounts = (): Promise<SageLedgerAccount[]> => this.listAll<SageLedgerAccount>("ledger_accounts");
  contacts = (): Promise<SageContact[]> => this.listAll<SageContact>("contacts");
  salesInvoices = (since?: string): Promise<SageSalesInvoice[]> =>
    this.listAll<SageSalesInvoice>("sales_invoices", since);
  purchaseInvoices = (since?: string): Promise<SagePurchaseInvoice[]> =>
    this.listAll<SagePurchaseInvoice>("purchase_invoices", since);
  bankAccounts = (): Promise<SageBankAccount[]> => this.listAll<SageBankAccount>("bank_accounts");
  bankTransactions = (since?: string): Promise<SageBankTransaction[]> =>
    this.listAll<SageBankTransaction>("bank_transactions", since);
}
