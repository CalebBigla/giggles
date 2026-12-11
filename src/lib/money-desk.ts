/**
 * Money desk (Phase 3b): the figures behind the Payments module and the Accountant
 * dashboard. One place, so both screens always agree. Built only from rows the
 * caller can already read; nothing here changes how money is stored.
 *
 * Words used on screen:
 *   - Paid by customers: customer payments credited to the customer's ledger
 *     (confirmed by the Accountant or Owner, or collected by a rep).
 *   - Collected by rep: cash a rep took from a customer before Phase 3c. It is on
 *     the customer's ledger, but the rep held it until a hand-in was confirmed.
 *     Since Phase 3c a rep's collection is "Awaiting confirmation" until the
 *     Accountant confirms it.
 *   - Awaiting confirmation: money handed in or taken at the warehouse that the
 *     Accountant (or Owner) has not confirmed yet. Any date: it is a queue.
 *   - Total debt: what customers owe today: goods supplied − paid, all dates.
 *   - Confirmed sales (Phase 3c): money the Accountant (or Owner) confirmed. It counts
 *     for the rep who collected it, or else the customer's rep. Walk-in takings count
 *     once confirmed.
 */
import type { CustomerPayment, Db, Sale, User } from "@/data/mock-db";
import { saleTotal } from "@/lib/calculations";
import {
  getCustomerOrders,
  getCustomerSummary,
  getCustomersForScope,
} from "@/lib/customer-calculations";
import { addDays, daysBetween, type DateRange } from "@/lib/dates";
import { getPaymentEntriesForScope, getRepBalance } from "@/lib/payment-calculations";
import type { AccessScope } from "@/lib/session";

export type MoneyState = "held" | "pending" | "with_rep" | "confirmed" | "declined" | "voided";
export const moneyStateLabel: Record<MoneyState, string> = {
  held: "With rep",
  pending: "Awaiting confirmation",
  with_rep: "Collected by rep (old flow)",
  confirmed: "Confirmed",
  declined: "Declined",
  voided: "Voided",
};
export const moneyStateTone: Record<
  MoneyState,
  "warning" | "info" | "success" | "danger" | "neutral"
> = {
  held: "info",
  pending: "warning",
  with_rep: "info",
  confirmed: "success",
  declined: "danger",
  voided: "neutral",
};

/**
 * The state of a customer payment. "held" (0066): cash a rep collected and has not
 * remitted yet; "pending": remitted (or recorded by the storekeeper), waiting for the
 * Accountant. "with_rep" is the old flow only: credited at once
 * because the rep confirmed their own collection. Money the Accountant or Owner
 * recorded themselves (record_received_payment) is confirmed.
 */
export function moneyStateOf(
  p: Pick<CustomerPayment, "status" | "confirmedAt" | "confirmedBy" | "receivedBy">,
  receiverRole?: User["role"] | null,
): MoneyState {
  if (p.status === "declined") return p.confirmedAt ? "voided" : "declined";
  if (p.status === "collected") return "held";
  if (p.status === "submitted" || p.status === "acknowledged") return "pending";
  const selfConfirmed = !!p.confirmedBy && p.confirmedBy === p.receivedBy;
  return selfConfirmed && receiverRole !== "owner" && receiverRole !== "accountant"
    ? "with_rep"
    : "confirmed";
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
  /** The rep this money counts for: the rep who collected it, or else the customer's rep. */
  repId: string | null;
  repName: string;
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

const nameOf = (db: Db, id?: string | null) =>
  id ? (db.users.find((u) => u.id === id)?.name ?? "—") : "—";
const set = (v?: string) => !!v && v !== "all";

/** Every customer payment the caller may see, newest first, with names resolved. */
export function getMoneyRows(db: Db, scope: AccessScope, f: MoneyFilters = {}): MoneyRow[] {
  const visible = new Set(
    getPaymentEntriesForScope(db, scope, { kind: "customer" }).map((e) => e.id),
  );
  const customers = new Map(db.customers.map((c) => [c.id, c]));
  const needle = f.q?.trim().toLowerCase() ?? "";
  return db.customerPayments
    .filter((p) => visible.has(p.id))
    .map((p): MoneyRow => {
      const receiver = db.users.find((u) => u.id === p.receivedBy);
      const customer = customers.get(p.customerId);
      const repId =
        receiver?.role === "sales_rep" ? receiver.id : (customer?.assignedRepId ?? null);
      return {
        id: p.id,
        date: p.paymentDate,
        at: p.submittedAt,
        customerId: p.customerId,
        customerName: customer?.name ?? "Customer",
        receivedBy: p.receivedBy,
        receivedByName: receiver?.name ?? "—",
        receivedByRole: receiver?.role ?? null,
        branchId: p.branchId,
        method: p.method,
        reference: p.reference ?? "",
        amount: p.amount,
        state: moneyStateOf(p, receiver?.role ?? null),
        confirmedBy: p.confirmedBy ?? null,
        confirmedByName: nameOf(db, p.confirmedBy),
        note: p.note ?? "",
        repId,
        repName: nameOf(db, repId),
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
          [r.customerName, r.receivedByName, r.reference, r.note, r.id].some((s) =>
            s.toLowerCase().includes(needle),
          )),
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

/** Cash a rep collected and has not remitted to the Accountant yet (0066), any date. */
export const getRepCollected = (db: Db, repId: string) =>
  db.customerPayments.filter(
    (p) => p.tenantId === db.tenant.id && p.receivedBy === repId && p.status === "collected",
  );
/** Cash a rep holds: collections not remitted yet + old-flow collections not handed in. */
export const getRepCashHeld = (db: Db, repId: string) =>
  getRepCollected(db, repId).reduce((s, p) => s + p.amount, 0) +
  Math.max(getRepBalance(db, repId), 0);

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
  const withReps = repsInScope(db, scope).reduce((s, r) => s + getRepCashHeld(db, r.id), 0);
  const walkIns = walkInTotals(getWalkIns(db, scope).filter((w) => w.state === "pending"));
  const customerIds = new Set(customers.map((c) => c.id));
  const supplied = db.sales
    .filter(
      (s) =>
        s.tenantId === db.tenant.id &&
        !!s.customerId &&
        customerIds.has(s.customerId) &&
        s.status === "completed" &&
        !s.awaitingDelivery &&
        s.saleDate >= range.from &&
        s.saleDate <= range.to,
    )
    .reduce((sum, s) => sum + saleTotal(s), 0);
  return {
    debt: { total: debt, customers: owing },
    paid,
    confirmed,
    pending: {
      total: pendingPayments.total + pendingHandIns.total + walkIns.total,
      count: pendingPayments.count + pendingHandIns.count + walkIns.count,
      cash: pendingPayments.cash + pendingHandIns.cash + walkIns.total,
      transfer: pendingPayments.transfer + pendingHandIns.transfer,
      payments: pendingPayments,
      handIns: pendingHandIns,
      walkIns,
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

/**
 * Each rep: cash they hold (collections waiting for confirmation, plus old-flow
 * collections not handed in), and hand-ins waiting for the Accountant.
 */
export function getCashWithReps(db: Db, scope: AccessScope) {
  const waiting = getPendingHandIns(db, scope);
  return repsInScope(db, scope)
    .map((r) => ({
      repId: r.id,
      name: r.name,
      holding: getRepCashHeld(db, r.id),
      handedIn: waiting.filter((e) => e.repId === r.id).reduce((s, e) => s + e.amount, 0),
    }))
    .filter((r) => r.holding > 0.004 || r.handedIn > 0.004)
    .sort((a, b) => b.holding + b.handedIn - (a.holding + a.handedIn));
}

// ---------- walk-in takings (Phase 3c) ----------
export type WalkInState = "pending" | "confirmed" | "declined" | "counted";
export const walkInStateLabel: Record<WalkInState, string> = {
  pending: "Awaiting confirmation",
  confirmed: "Confirmed",
  declined: "Declined",
  counted: "Before confirmation",
};
export const walkInStateTone: Record<WalkInState, "warning" | "success" | "danger" | "neutral"> = {
  pending: "warning",
  confirmed: "success",
  declined: "danger",
  counted: "neutral",
};

export type WalkIn = {
  /** The order id that groups the lines of one walk-in sale. */
  orderId: string;
  date: string;
  at: string;
  buyer: string;
  phone: string;
  recordedBy: string;
  recordedByName: string;
  recordedByRole: User["role"] | null;
  branchId: string;
  amount: number;
  units: number;
  lines: Sale[];
  state: WalkInState;
  confirmedByName: string;
  reason: string;
};

const walkInStateOf = (s: Sale): WalkInState => s.moneyStatus ?? "counted";

/** Walk-in sales the caller may see, one row per sale (its lines grouped), newest first. */
export function getWalkIns(
  db: Db,
  scope: AccessScope,
  f: {
    range?: DateRange | undefined;
    state?: string | undefined;
    recordedBy?: string | undefined;
    q?: string | undefined;
  } = {},
): WalkIn[] {
  const groups = new Map<string, Sale[]>();
  for (const s of db.sales) {
    if (s.tenantId !== db.tenant.id || s.customerId || s.status !== "completed") continue;
    if (scope.branchIds !== null && !scope.branchIds.includes(s.branchId)) continue;
    const key = s.orderId ?? s.id;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const needle = f.q?.trim().toLowerCase() ?? "";
  return [...groups.entries()]
    .map(([orderId, lines]): WalkIn => {
      const first = lines[0]!;
      const recorder = db.users.find((u) => u.id === first.salesRepId);
      return {
        orderId,
        date: first.saleDate,
        at: first.createdAt,
        buyer: first.walkInName ?? "Walk-in customer",
        phone: first.walkInPhone ?? "",
        recordedBy: first.salesRepId,
        recordedByName: recorder?.name ?? "—",
        recordedByRole: recorder?.role ?? null,
        branchId: first.branchId,
        amount: lines.filter((l) => !l.isPromo).reduce((t, l) => t + saleTotal(l), 0),
        units: lines.reduce((t, l) => t + l.quantity - (l.quantityReturned ?? 0), 0),
        lines,
        state: walkInStateOf(first),
        confirmedByName: nameOf(db, first.moneyConfirmedBy),
        reason: first.moneyDeclineReason ?? "",
      };
    })
    .filter(
      (w) =>
        (!f.range || (w.date >= f.range.from && w.date <= f.range.to)) &&
        (!set(f.state) || w.state === f.state) &&
        (!set(f.recordedBy) || w.recordedBy === f.recordedBy) &&
        (!needle ||
          [w.buyer, w.phone, w.recordedByName].some((x) => x.toLowerCase().includes(needle))),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

export function walkInTotals(rows: Pick<WalkIn, "amount">[]) {
  return { total: rows.reduce((t, r) => t + r.amount, 0), count: rows.length };
}

// ---------- confirmed sales by rep (Phase 3c) ----------
export type RepSales = {
  repId: string;
  name: string;
  /** Money the Accountant or Owner confirmed in range. */
  confirmed: number;
  cash: number;
  transfer: number;
  /** Money collected and waiting for confirmation (any date). */
  pending: number;
  /** Goods supplied on the rep's orders in range (the old "sales" figure). */
  supplied: number;
  payments: number;
};

/** Confirmed sales for one rep in a range: money confirmed by the Accountant or Owner. */
export function getRepConfirmedSales(db: Db, scope: AccessScope, repId: string, range: DateRange) {
  return getMoneyRows(db, scope, { range, state: "confirmed" })
    .filter((r) => r.repId === repId)
    .reduce((t, r) => t + r.amount, 0);
}

/** Every rep in scope: confirmed sales, the cash/transfer split, money waiting, and goods supplied. */
export function getSalesByRep(db: Db, scope: AccessScope, range: DateRange): RepSales[] {
  const rows = getMoneyRows(db, scope);
  const reps = repsInScope(db, scope);
  return reps
    .map((r): RepSales => {
      const mine = rows.filter((x) => x.repId === r.id);
      const done = mine.filter(
        (x) => x.state === "confirmed" && x.date >= range.from && x.date <= range.to,
      );
      const t = totals(done);
      return {
        repId: r.id,
        name: r.name,
        confirmed: t.total,
        cash: t.cash,
        transfer: t.transfer,
        payments: t.count,
        pending: mine.filter((x) => x.state === "pending").reduce((s, x) => s + x.amount, 0),
        supplied: db.sales
          .filter(
            (s) =>
              s.tenantId === db.tenant.id &&
              !!s.customerId &&
              s.status === "completed" &&
              !s.awaitingDelivery &&
              s.saleDate >= range.from &&
              s.saleDate <= range.to &&
              s.salesRepId === r.id,
          )
          .reduce((t2, s) => t2 + saleTotal(s), 0),
      };
    })
    .sort(
      (a, b) => b.confirmed - a.confirmed || b.pending - a.pending || a.name.localeCompare(b.name),
    );
}

/**
 * Where a delivered order's money is: nothing yet, cash with the rep, or money waiting
 * for the Accountant to confirm (brief 4.1 step 5 and 4.4).
 */
export type DeliveredState = "awaiting_payment" | "with_rep" | "to_confirm";
export const deliveredStateLabel: Record<DeliveredState, string> = {
  awaiting_payment: "Awaiting payment",
  with_rep: "Cash with rep",
  to_confirm: "Payment to confirm",
};
export type DeliveredPending = {
  orderId: string;
  customerId: string;
  customerName: string;
  repId: string;
  repName: string;
  /** When the rep tapped Delivered (or the order date for older orders). */
  deliveredOn: string;
  days: number;
  total: number;
  /** Confirmed money allocated to it (oldest order first). */
  paid: number;
  left: number;
  /** Unconfirmed money that would cover it, oldest order first. */
  toConfirm: number;
  withRep: number;
  state: DeliveredState;
};

/**
 * Every delivered order not yet fully paid, oldest first: the Accountant's "Pending"
 * (brief 4.1 step 5). Confirmed money is allocated oldest order first (as on the
 * customer's page); money still with the rep or waiting for the Accountant is shown
 * against the same orders, in the same order, so each row says where its money is.
 */
export function getDeliveredPending(db: Db, scope: AccessScope, today: string): DeliveredPending[] {
  const out: DeliveredPending[] = [];
  for (const c of getCustomersForScope(db, scope)) {
    const open = getCustomerOrders(db, c.id)
      .filter((o) => o.total - o.paid > 0.004)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (!open.length) continue;
    let pending = 0;
    let held = 0;
    for (const p of db.customerPayments) {
      if (p.tenantId !== db.tenant.id || p.customerId !== c.id) continue;
      const s = moneyStateOf(p);
      if (s === "pending") pending += p.amount;
      else if (s === "held") held += p.amount;
    }
    for (const o of open) {
      const left = o.total - o.paid;
      const toConfirm = Math.min(pending, left);
      pending -= toConfirm;
      const withRep = Math.min(held, left - toConfirm);
      held -= withRep;
      const delivered =
        o.lines
          .map((l) => l.deliveredAt?.slice(0, 10))
          .filter(Boolean)
          .sort()
          .at(-1) ?? o.date;
      out.push({
        orderId: o.orderId,
        customerId: c.id,
        customerName: c.name,
        repId: o.salesRepId,
        repName: db.users.find((u) => u.id === o.salesRepId)?.name ?? "—",
        deliveredOn: delivered,
        days: Math.max(daysBetween(delivered, today), 0),
        total: o.total,
        paid: o.paid,
        left,
        toConfirm,
        withRep,
        state: toConfirm > 0.004 ? "to_confirm" : withRep > 0.004 ? "with_rep" : "awaiting_payment",
      });
    }
  }
  return out.sort((a, b) => a.deliveredOn.localeCompare(b.deliveredOn));
}
