/**
 * Money desk (Phase 3b): the figures behind the Payments module and the Accountant
 * dashboard. One place, so both screens always agree. Built only from rows the
 * caller can already read; nothing here changes how money is stored.
 *
 * Words used on screen:
 *   - Paid by customers: customer payments credited to the customer's ledger
 *     (confirmed by the Accountant or Owner, or collected by a rep).
 *   - Collected by rep: cash a rep took from a customer. It is on the customer's
 *     ledger, but the rep still holds it until a hand-in is confirmed (Phase 3c
 *     moves this to "awaiting confirmation" until the Accountant confirms it).
 *   - Awaiting confirmation: money handed in or taken at the warehouse that the
 *     Accountant (or Owner) has not confirmed yet. Any date: it is a queue.
 *   - Total debt: what customers owe today: goods supplied − paid, all dates.
 */
import type { CustomerPayment, Db, User } from "@/data/mock-db";
import { saleTotal } from "@/lib/calculations";
import {
  getCustomerOrders,
  getCustomerSummary,
  getCustomersForScope,
} from "@/lib/customer-calculations";
import { addDays, daysBetween, type DateRange } from "@/lib/dates";
import { getPaymentEntriesForScope, getRepBalance } from "@/lib/payment-calculations";
import type { AccessScope } from "@/lib/session";

export type MoneyState = "pending" | "with_rep" | "confirmed" | "declined" | "voided";
export const moneyStateLabel: Record<MoneyState, string> = {
  pending: "Awaiting confirmation",
  with_rep: "Collected by rep",
  confirmed: "Confirmed",
  declined: "Declined",
  voided: "Voided",
};
export const moneyStateTone: Record<MoneyState, "warning" | "info" | "success" | "danger" | "neutral"> = {
  pending: "warning",
  with_rep: "info",
  confirmed: "success",
  declined: "danger",
  voided: "neutral",
};

export function moneyStateOf(p: Pick<CustomerPayment, "status" | "confirmedAt" | "confirmedBy" | "receivedBy">): MoneyState {
  if (p.status === "declined") return p.confirmedAt ? "voided" : "declined";
  if (p.status === "submitted" || p.status === "acknowledged") return "pending";
  return p.confirmedBy && p.confirmedBy === p.receivedBy ? "with_rep" : "confirmed";
}
/** On the customer's ledger (their debt is lower by this amount). */
export const isCredited = (state: MoneyState) => state === "confirmed" || state === "with_rep";

export type MoneyRow = {
  id: string;
  date: string;
  /** When it was recorded (sorting and the time shown). */
  at: string;
  customerId: string;
  customerName: string;
  receivedBy: string;
  receivedByName: string;
  receivedByRole: User["role"] | null;
  branchId: string;
  method: "cash" | "transfer";
  reference: string;
  amount: number;
  state: MoneyState;
  confirmedBy: string | null;
  confirmedByName: string;
  note: string;
};

export type MoneyFilters = {
  range?: DateRange | undefined;
  method?: string | undefined;
  /** a MoneyState, or "all" */
  state?: string | undefined;
  receivedBy?: string | undefined;
  customerId?: string | undefined;
  branchId?: string | undefined;
  q?: string | undefined;
};

const nameOf = (db: Db, id?: string | null) => (id ? (db.users.find((u) => u.id === id)?.name ?? "—") : "—");
const set = (v?: string) => !!v && v !== "all";

/** Every customer payment the caller may see, newest first, with names resolved. */
export function getMoneyRows(db: Db, scope: AccessScope, f: MoneyFilters = {}): MoneyRow[] {
  const visible = new Set(getPaymentEntriesForScope(db, scope, { kind: "customer" }).map((e) => e.id));
  const customers = new Map(db.customers.map((c) => [c.id, c.name]));
  const needle = f.q?.trim().toLowerCase() ?? "";
  return db.customerPayments
    .filter((p) => visible.has(p.id))
    .map((p): MoneyRow => {
      const receiver = db.users.find((u) => u.id === p.receivedBy);
      return {
        id: p.id,
        date: p.paymentDate,
        at: p.submittedAt,
        customerId: p.customerId,
        customerName: customers.get(p.customerId) ?? "Customer",
        receivedBy: p.receivedBy,
        receivedByName: receiver?.name ?? "—",
        receivedByRole: receiver?.role ?? null,
        branchId: p.branchId,
        method: p.method,
        reference: p.reference ?? "",
        amount: p.amount,
        state: moneyStateOf(p),
        confirmedBy: p.confirmedBy ?? null,
        confirmedByName: nameOf(db, p.confirmedBy),
        note: p.note ?? "",
      };
    })
    .filter(
      (r) =>
        (!f.range || (r.date >= f.range.from && r.date <= f.range.to)) &&
        (!set(f.method) || r.method === f.method) &&
        (!set(f.state) || r.state === f.state) &&
        (!set(f.receivedBy) || r.receivedBy === f.receivedBy) &&
        (!set(f.customerId) || r.customerId === f.customerId) &&
        (!set(f.branchId) || r.branchId === f.branchId) &&
        (!needle ||
          [r.customerName, r.receivedByName, r.reference, r.note, r.id].some((s) => s.toLowerCase().includes(needle))),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

/** Sum of amounts, split by method. */
export function totals(rows: Pick<MoneyRow, "amount" | "method">[]) {
  const cash = rows.filter((r) => r.method === "cash").reduce((s, r) => s + r.amount, 0);
  const transfer = rows.filter((r) => r.method === "transfer").reduce((s, r) => s + r.amount, 0);
  return { total: cash + transfer, cash, transfer, count: rows.length };
}

const repsInScope = (db: Db, scope: AccessScope) =>
  db.users.filter(
    (u) =>
      u.tenantId === db.tenant.id &&
      u.role === "sales_rep" &&
      (scope.user.role !== "sales_rep" || u.id === scope.user.id) &&
      (scope.branchIds === null || (!!u.branchId && scope.branchIds.includes(u.branchId))),
  );

/** Hand-ins (rep pay-ins) waiting for the Accountant, any date. */
export function getPendingHandIns(db: Db, scope: AccessScope) {
  return getPaymentEntriesForScope(db, scope, { kind: "rep" }).filter(
    (e) => e.status === "submitted" || e.status === "acknowledged",
  );
}

/**
 * The cards: total debt (today), paid by customers (in range), awaiting confirmation
 * (any date: customer payments + hand-ins), cash still with reps (today) and goods
 * supplied to customers (in range).
 */
export function getMoneySummary(db: Db, scope: AccessScope, range: DateRange) {
  const customers = getCustomersForScope(db, scope);
  let debt = 0;
  let owing = 0;
  for (const c of customers) {
    const owed = getCustomerSummary(db, c).owed;
    if (owed > 0.004) {
      debt += owed;
      owing++;
    }
  }
  const all = getMoneyRows(db, scope);
  const inRange = all.filter((r) => r.date >= range.from && r.date <= range.to);
  const paid = totals(inRange.filter((r) => isCredited(r.state)));
  const confirmed = totals(inRange.filter((r) => r.state === "confirmed"));
  const pendingPayments = totals(all.filter((r) => r.state === "pending"));
  const handIns = getPendingHandIns(db, scope);
  const pendingHandIns = {
    total: handIns.reduce((s, e) => s + e.amount, 0),
    cash: handIns.reduce((s, e) => s + e.cash, 0),
    transfer: handIns.reduce((s, e) => s + e.transfer, 0),
    count: handIns.length,
  };
  const withReps = repsInScope(db, scope).reduce((s, r) => s + Math.max(getRepBalance(db, r.id), 0), 0);
  const customerIds = new Set(customers.map((c) => c.id));
  const supplied = db.sales
    .filter(
      (s) =>
        s.tenantId === db.tenant.id &&
        !!s.customerId &&
        customerIds.has(s.customerId) &&
        s.status === "completed" &&
        s.saleDate >= range.from &&
        s.saleDate <= range.to,
    )
    .reduce((sum, s) => sum + saleTotal(s), 0);
  return {
    debt: { total: debt, customers: owing },
    paid,
    confirmed,
    pending: {
      total: pendingPayments.total + pendingHandIns.total,
      count: pendingPayments.count + pendingHandIns.count,
      cash: pendingPayments.cash + pendingHandIns.cash,
      transfer: pendingPayments.transfer + pendingHandIns.transfer,
      payments: pendingPayments,
      handIns: pendingHandIns,
    },
    withReps,
    supplied,
  };
}

/** Paid by customers per day in range (every day present, zeros included), split by method. */
export function getDailyMoneyIn(rows: MoneyRow[], range: DateRange) {
  const days: { date: string; cash: number; transfer: number }[] = [];
  const index = new Map<string, number>();
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    index.set(d, days.length);
    days.push({ date: d, cash: 0, transfer: 0 });
    if (days.length > 400) break;
  }
  for (const r of rows) {
    if (!isCredited(r.state)) continue;
    const i = index.get(r.date);
    if (i === undefined) continue;
    days[i]![r.method] += r.amount;
  }
  return days;
}

export const AGE_BUCKETS = [
  { key: "current", label: "0–30 days", max: 30 },
  { key: "d31", label: "31–60 days", max: 60 },
  { key: "d61", label: "61–90 days", max: 90 },
  { key: "d90", label: "Over 90 days", max: Infinity },
] as const;
export type AgeKey = (typeof AGE_BUCKETS)[number]["key"];
const bucketOf = (days: number): AgeKey => AGE_BUCKETS.find((b) => days <= b.max)!.key;

export type Debtor = {
  customerId: string;
  name: string;
  repId: string | null;
  repName: string;
  owed: number;
  ages: Record<AgeKey, number>;
  oldestDays: number;
  lastPaid: string | null;
};

/**
 * What each customer owes, by how old the unpaid supplies are. Payments are allocated
 * to the oldest supply first (the same rule as the customer ledger), so each unpaid
 * remainder keeps its supply date.
 */
export function getDebtors(db: Db, scope: AccessScope, today: string): Debtor[] {
  const out: Debtor[] = [];
  for (const c of getCustomersForScope(db, scope)) {
    const ages: Record<AgeKey, number> = { current: 0, d31: 0, d61: 0, d90: 0 };
    let owed = 0;
    let oldestDays = 0;
    for (const o of getCustomerOrders(db, c.id)) {
      const left = o.total - o.paid;
      if (left <= 0.004) continue;
      const days = Math.max(daysBetween(o.date, today), 0);
      ages[bucketOf(days)] += left;
      owed += left;
      oldestDays = Math.max(oldestDays, days);
    }
    if (owed <= 0.004) continue;
    const paidDates = db.customerPayments
      .filter((p) => p.customerId === c.id && isCredited(moneyStateOf(p)))
      .map((p) => p.paymentDate)
      .sort();
    out.push({
      customerId: c.id,
      name: c.name,
      repId: c.assignedRepId,
      repName: nameOf(db, c.assignedRepId),
      owed,
      ages,
      oldestDays,
      lastPaid: paidDates.at(-1) ?? null,
    });
  }
  return out.sort((a, b) => b.owed - a.owed);
}

/** Debt by age across all debtors. */
export function getAgeing(debtors: Debtor[]) {
  return AGE_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    amount: debtors.reduce((s, d) => s + d.ages[b.key], 0),
    customers: debtors.filter((d) => d.ages[b.key] > 0.004).length,
  }));
}

/** Each rep: cash collected and not yet handed in, and hand-ins waiting for the Accountant. */
export function getCashWithReps(db: Db, scope: AccessScope) {
  const waiting = getPendingHandIns(db, scope);
  return repsInScope(db, scope)
    .map((r) => ({
      repId: r.id,
      name: r.name,
      holding: Math.max(getRepBalance(db, r.id), 0),
      handedIn: waiting.filter((e) => e.repId === r.id).reduce((s, e) => s + e.amount, 0),
    }))
    .filter((r) => r.holding > 0.004 || r.handedIn > 0.004)
    .sort((a, b) => b.holding + b.handedIn - (a.holding + a.handedIn));
}
