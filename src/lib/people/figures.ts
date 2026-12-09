import type { Employee } from "../../data/canonical/types";
import { isoDate, monthBefore, yearMonth } from "../format";
import type { Money } from "../finance/figures";

export interface PayTotal {
  totals: Map<string, { sum: number; count: number }>;
  missing: number;
}

export function periodsOf(now: Date) {
  const today = isoDate(now);
  const thisMonth = yearMonth(now);
  const lastMonth = monthBefore(thisMonth);
  return { today, thisMonth, lastMonth };
}

export const isOnPayroll = (e: Employee, today: string): boolean =>
  e.status === "active" && e.hireDate <= today;

export function headcount(people: Employee[], today: string) {
  const onPayroll = people.filter((e) => isOnPayroll(e, today));
  const notStarted = people.filter((e) => e.status === "active" && e.hireDate > today);
  return { onPayroll, notStarted };
}

export function joinedIn(people: Employee[], ym: string): Employee[] {
  return people.filter((e) => e.hireDate.startsWith(ym)).sort(byName);
}

export function leftIn(people: Employee[], ym: string): Employee[] {
  return people
    .filter((e) => e.status === "terminated" && Boolean(e.terminationDate?.startsWith(ym)))
    .sort(byName);
}

export function payTotals(members: Employee[]): PayTotal {
  const totals = new Map<string, { sum: number; count: number }>();
  let missing = 0;
  for (const e of members) {
    if (typeof e.annualSalary !== "number" || !e.currency) {
      missing += 1;
      continue;
    }
    const prev = totals.get(e.currency) ?? { sum: 0, count: 0 };
    totals.set(e.currency, { sum: prev.sum + e.annualSalary, count: prev.count + 1 });
  }
  return { totals, missing };
}

export function costByDepartment(people: Employee[], today: string) {
  const map = new Map<string, { department: string; headcount: number; total: Money; missing: number }>();
  for (const e of people) {
    if (!isOnPayroll(e, today)) continue;
    const row = map.get(e.department) ?? {
      department: e.department,
      headcount: 0,
      total: new Map(),
      missing: 0,
    };
    row.headcount += 1;
    if (typeof e.annualSalary === "number" && e.currency) {
      row.total.set(e.currency, (row.total.get(e.currency) ?? 0) + e.annualSalary);
    } else {
      row.missing += 1;
    }
    map.set(e.department, row);
  }
  return [...map.values()].sort((a, b) => a.department.localeCompare(b.department));
}

export function findDepartment(people: Employee[], raw: string): string | null {
  const q = raw.trim().toLowerCase();
  const names = [...new Set(people.map((e) => e.department))];
  return names.find((d) => d.toLowerCase() === q) ?? null;
}

export function findPerson(people: Employee[], raw: string): Employee[] {
  const q = raw.trim().toLowerCase();
  return people.filter((e) => e.displayName.toLowerCase().includes(q));
}

export const byName = (a: Employee, b: Employee): number => a.displayName.localeCompare(b.displayName);
