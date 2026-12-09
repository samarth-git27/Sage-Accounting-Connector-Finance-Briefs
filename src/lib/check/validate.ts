import type {
  BankTransaction,
  Invoice,
  LedgerAccount,
  Party,
} from "../../data/canonical/types";

export interface Finding {
  level: "error" | "warning";
  collection: string;
  id: string;
  field: string;
  message: string;
}

export interface FinanceSet {
  accounts: LedgerAccount[];
  parties: Party[];
  invoices: Invoice[];
  bankTransactions: BankTransaction[];
}

export interface CheckResult {
  errors: Finding[];
  warnings: Finding[];
  set: FinanceSet | null;
}

const COLLECTIONS = ["accounts", "parties", "invoices", "bankTransactions"] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_CURRENCY = /^[A-Z]{3}$/;

interface FieldSpec {
  required: boolean;
  check: (v: unknown) => string | null;
}

const isNonEmptyString = (v: unknown) =>
  typeof v === "string" && v.trim().length > 0 ? null : "must be a non-empty string";

const isFiniteNum = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? null : "must be a finite number";

const isIsoDate = (v: unknown) =>
  typeof v === "string" && ISO_DATE.test(v) ? null : "must be YYYY-MM-DD";

const isCurrency = (v: unknown) =>
  typeof v === "string" && ISO_CURRENCY.test(v) ? null : "must be a 3-letter ISO 4217 code";

const oneOf = (allowed: readonly string[]) => (v: unknown) =>
  typeof v === "string" && allowed.includes(v) ? null : `must be one of ${allowed.join(", ")}`;

const SPECS: Record<(typeof COLLECTIONS)[number], Record<string, FieldSpec>> = {
  accounts: {
    id: { required: true, check: isNonEmptyString },
    source: { required: true, check: oneOf(["sage"]) },
    sourceId: { required: true, check: isNonEmptyString },
    code: { required: false, check: isNonEmptyString },
    name: { required: true, check: isNonEmptyString },
    type: { required: true, check: oneOf(["asset", "liability", "equity", "income", "expense"]) },
    sourceUpdatedAt: { required: false, check: isNonEmptyString },
  },
  parties: {
    id: { required: true, check: isNonEmptyString },
    source: { required: true, check: oneOf(["sage"]) },
    sourceId: { required: true, check: isNonEmptyString },
    name: { required: true, check: isNonEmptyString },
    kind: { required: true, check: oneOf(["customer", "supplier", "both"]) },
    email: { required: false, check: isNonEmptyString },
    sourceUpdatedAt: { required: false, check: isNonEmptyString },
  },
  invoices: {
    id: { required: true, check: isNonEmptyString },
    source: { required: true, check: oneOf(["sage"]) },
    sourceId: { required: true, check: isNonEmptyString },
    kind: { required: true, check: oneOf(["sales", "purchase"]) },
    partyId: { required: true, check: isNonEmptyString },
    number: { required: false, check: isNonEmptyString },
    date: { required: true, check: isIsoDate },
    dueDate: { required: false, check: isIsoDate },
    status: { required: true, check: oneOf(["draft", "unpaid", "part_paid", "paid", "void"]) },
    currency: { required: true, check: isCurrency },
    total: { required: true, check: isFiniteNum },
    outstanding: { required: true, check: isFiniteNum },
    lines: { required: true, check: (v) => (Array.isArray(v) ? null : "must be an array") },
    sourceUpdatedAt: { required: false, check: isNonEmptyString },
  },
  bankTransactions: {
    id: { required: true, check: isNonEmptyString },
    source: { required: true, check: oneOf(["sage"]) },
    sourceId: { required: true, check: isNonEmptyString },
    bankAccountId: { required: true, check: isNonEmptyString },
    date: { required: true, check: isIsoDate },
    amount: { required: true, check: isFiniteNum },
    currency: { required: true, check: isCurrency },
    description: { required: true, check: isNonEmptyString },
    accountId: { required: false, check: isNonEmptyString },
    partyId: { required: false, check: isNonEmptyString },
    sourceUpdatedAt: { required: false, check: isNonEmptyString },
  },
};

const LINE_SPEC: Record<string, FieldSpec> = {
  description: { required: true, check: isNonEmptyString },
  accountId: { required: true, check: isNonEmptyString },
  net: { required: true, check: isFiniteNum },
};

const looksDefaulted = (v: unknown): boolean => v === null || v === "";
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const show = (v: unknown) => JSON.stringify(v);

export function validateFinanceSet(input: unknown): CheckResult {
  const errors: Finding[] = [];
  const warnings: Finding[] = [];

  const error = (collection: string, id: string, field: string, message: string) =>
    errors.push({ level: "error", collection, id, field, message });
  const warn = (collection: string, id: string, field: string, message: string) =>
    warnings.push({ level: "warning", collection, id, field, message });

  if (!isObject(input)) {
    error("(file)", "", "", `must be an object with ${COLLECTIONS.join(", ")}`);
    return { errors, warnings, set: null };
  }

  const ids = new Map<string, Set<string>>();
  for (const collection of COLLECTIONS) {
    const records = input[collection];
    const seen = new Set<string>();
    ids.set(collection, seen);

    if (!Array.isArray(records)) {
      error(collection, "", "", `must be an array`);
      continue;
    }

    records.forEach((record: unknown, index: number) => {
      if (!isObject(record)) {
        error(collection, `#${index}`, "", `record is not an object`);
        return;
      }
      const id = typeof record.id === "string" && record.id ? record.id : `#${index}`;
      const spec = SPECS[collection];

      for (const [field, rule] of Object.entries(spec)) {
        if (!(field in record) || record[field] === undefined) {
          if (rule.required) error(collection, id, field, "required field is missing");
          continue;
        }
        const value = record[field];
        if (looksDefaulted(value)) {
          error(
            collection,
            id,
            field,
            `optional/missing field was defaulted to ${show(value)}; absent fields must be omitted`,
          );
          continue;
        }
        const problem = rule.check(value);
        if (problem) error(collection, id, field, problem);
      }

      if (typeof record.source === "string" && typeof record.sourceId === "string" && typeof record.id === "string") {
        const expected = `${record.source}:${record.sourceId}`;
        if (record.id !== expected) {
          error(collection, id, "id", `must be "${expected}", found ${show(record.id)}`);
        }
      }

      if (typeof record.id === "string" && record.id) {
        if (seen.has(record.id)) error(collection, id, "id", "duplicate id in collection");
        seen.add(record.id);
      }

      if (collection === "invoices") {
        if (Array.isArray(record.lines)) {
          record.lines.forEach((line: unknown, i: number) => {
            if (!isObject(line)) {
              error("invoices", id, `lines[${i}]`, "must be an object");
              return;
            }
            for (const [field, rule] of Object.entries(LINE_SPEC)) {
              const key = `lines[${i}].${field}`;
              if (!(field in line) || line[field] === undefined) {
                error("invoices", id, key, "required field is missing");
                continue;
              }
              if (looksDefaulted(line[field])) {
                error("invoices", id, key, `required field cannot be ${show(line[field])}`);
                continue;
              }
              const prob = rule.check(line[field]);
              if (prob) error("invoices", id, key, prob);
            }
          });
        }
        if (typeof record.total === "number" && typeof record.outstanding === "number") {
          if (record.outstanding > record.total) {
            error("invoices", id, "outstanding", `outstanding (${record.outstanding}) exceeds total (${record.total})`);
          }
          if (record.status === "paid" && record.outstanding !== 0) {
            error("invoices", id, "outstanding", `paid invoice must have outstanding === 0`);
          }
        }
      }
    });
  }

  const accountIds = ids.get("accounts")!;
  const partyIds = ids.get("parties")!;

  if (Array.isArray(input.invoices)) {
    (input.invoices as unknown[]).forEach((inv, idx) => {
      if (!isObject(inv)) return;
      const id = typeof inv.id === "string" && inv.id ? inv.id : `#${idx}`;
      if (typeof inv.partyId === "string" && inv.partyId && !partyIds.has(inv.partyId)) {
        warn("invoices", id, "partyId", `${show(inv.partyId)} is not in parties`);
      }
      if (Array.isArray(inv.lines)) {
        inv.lines.forEach((line: unknown, i: number) => {
          if (isObject(line) && typeof line.accountId === "string" && !accountIds.has(line.accountId)) {
            warn("invoices", id, `lines[${i}].accountId`, `${show(line.accountId)} is not in accounts`);
          }
        });
      }
    });
  }

  if (Array.isArray(input.bankTransactions)) {
    (input.bankTransactions as unknown[]).forEach((t, idx) => {
      if (!isObject(t)) return;
      const id = typeof t.id === "string" && t.id ? t.id : `#${idx}`;
      if (typeof t.bankAccountId === "string" && !accountIds.has(t.bankAccountId)) {
        warn("bankTransactions", id, "bankAccountId", `${show(t.bankAccountId)} is not in accounts`);
      }
    });
  }

  if (errors.length) return { errors, warnings, set: null };
  return {
    errors,
    warnings,
    set: {
      accounts: input.accounts as LedgerAccount[],
      parties: input.parties as Party[],
      invoices: input.invoices as Invoice[],
      bankTransactions: input.bankTransactions as BankTransaction[],
    },
  };
}
