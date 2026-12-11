/**
 * Confirmed sales (Phase 3c), the one rule every screen uses.
 *
 * A sale counts for a rep only when the Accountant (or Owner) has confirmed the money:
 *   - a rep's collection, once confirmed: it counts for that rep;
 *   - money the Accountant, Owner or warehouse took from a customer, once confirmed:
 *     it counts for the customer's rep.
 * Old-flow collections (credited at once, confirmed by the rep themselves) were never
 * confirmed by the Accountant, so they do not count here.
 */
import type { CustomerPayment, Db } from "@/data/mock-db";
import type { DateRange } from "@/lib/dates";

/** Confirmed by the Accountant or Owner (not a rep confirming their own collection). */
export function isConfirmedMoney(db: Db, p: CustomerPayment) {
  if (p.status !== "confirmed") return false;
  if (!p.confirmedBy || p.confirmedBy !== p.receivedBy) return true;
  const role = db.users.find((u) => u.id === p.receivedBy)?.role;
  return role === "owner" || role === "accountant";
}

/** The rep a payment counts for: the rep who collected it, or else the customer's rep. */
export function paymentRepId(db: Db, p: CustomerPayment): string | null {
  const receiver = db.users.find((u) => u.id === p.receivedBy);
  if (receiver?.role === "sales_rep") return receiver.id;
  return db.customers.find((c) => c.id === p.customerId)?.assignedRepId ?? null;
}

/** A rep's confirmed sales in a range (by payment date). */
export function getConfirmedSalesForRep(db: Db, repId: string, range?: DateRange) {
  return db.customerPayments
    .filter(
      (p) =>
        p.tenantId === db.tenant.id &&
        (!range || (p.paymentDate >= range.from && p.paymentDate <= range.to)) &&
        isConfirmedMoney(db, p) &&
        paymentRepId(db, p) === repId,
    )
    .reduce((t, p) => t + p.amount, 0);
}

/** A rep's money still waiting for the Accountant (any date). */
export function getAwaitingForRep(db: Db, repId: string) {
  return db.customerPayments
    .filter(
      (p) =>
        p.tenantId === db.tenant.id &&
        (p.status === "submitted" || p.status === "acknowledged") &&
        paymentRepId(db, p) === repId,
    )
    .reduce((t, p) => t + p.amount, 0);
}

export type ConfirmedSalesFilters = {
  range?: DateRange | undefined;
  repId?: string | undefined;
  branchId?: string | undefined;
  branchIds?: string[] | null | undefined;
  customerId?: string | undefined;
  /** walk_in = counter and walk-in takings only; customer = customer accounts only. */
  saleType?: "walk_in" | "customer" | undefined;
};
export type ConfirmedEntry = { date: string; amount: number; repId: string | null; kind: "payment" | "walk_in" };

const inRange = (d: string, r?: DateRange) => !r || (d >= r.from && d <= r.to);

/**
 * Every confirmed sale (brief 4.2): customer money the Accountant confirmed (by payment
 * date, for the rep who collected it or else the customer's rep), and walk-in or counter
 * takings the Accountant confirmed (by sale date, for whoever recorded them). Same rule
 * as get_sales_report's "confirmed" (0069).
 */
export function getConfirmedEntries(db: Db, f: ConfirmedSalesFilters = {}): ConfirmedEntry[] {
  const out: ConfirmedEntry[] = [];
  const branchOk = (b: string | null) => (!f.branchId || b === f.branchId) && (!f.branchIds || (b !== null && f.branchIds.includes(b)));
  if (f.saleType !== "walk_in") {
    for (const p of db.customerPayments) {
      if (p.tenantId !== db.tenant.id || !inRange(p.paymentDate, f.range) || !isConfirmedMoney(db, p)) continue;
      if (!branchOk(p.branchId) || (f.customerId && p.customerId !== f.customerId)) continue;
      const repId = paymentRepId(db, p);
      if (f.repId && repId !== f.repId) continue;
      out.push({ date: p.paymentDate, amount: p.amount, repId, kind: "payment" });
    }
  }
  if (f.saleType !== "customer" && !f.customerId) {
    for (const s of db.sales) {
      if (s.tenantId !== db.tenant.id || s.customerId || s.status !== "completed" || s.isPromo) continue;
      if (s.moneyStatus !== "confirmed" || !inRange(s.saleDate, f.range) || !branchOk(s.branchId)) continue;
      if (f.repId && s.salesRepId !== f.repId) continue;
      const kept = s.quantity - (s.quantityReturned ?? 0);
      out.push({ date: s.saleDate, amount: kept * s.unitPrice - s.discountAmount, repId: s.salesRepId, kind: "walk_in" });
    }
  }
  return out;
}

export const getConfirmedSales = (db: Db, f: ConfirmedSalesFilters = {}) =>
  getConfirmedEntries(db, f).reduce((t, e) => t + e.amount, 0);

/**
 * Money not yet a sale: cash with reps or remitted, payments waiting for the Accountant,
 * and walk-in takings waiting for confirmation.
 */
export function getAwaitingConfirmation(db: Db, f: ConfirmedSalesFilters = {}) {
  let total = 0;
  let count = 0;
  const branchOk = (b: string | null) => (!f.branchId || b === f.branchId) && (!f.branchIds || (b !== null && f.branchIds.includes(b)));
  if (f.saleType !== "walk_in") {
    for (const p of db.customerPayments) {
      if (p.tenantId !== db.tenant.id || !["collected", "submitted", "acknowledged"].includes(p.status)) continue;
      if (!branchOk(p.branchId) || (f.customerId && p.customerId !== f.customerId)) continue;
      if (f.repId && paymentRepId(db, p) !== f.repId) continue;
      total += p.amount;
      count += 1;
    }
  }
  if (f.saleType !== "customer" && !f.customerId) {
    const orders = new Set<string>();
    for (const s of db.sales) {
      if (s.tenantId !== db.tenant.id || s.customerId || s.status !== "completed" || s.moneyStatus !== "pending") continue;
      if (!branchOk(s.branchId) || (f.repId && s.salesRepId !== f.repId)) continue;
      total += (s.quantity - (s.quantityReturned ?? 0)) * s.unitPrice - s.discountAmount;
      orders.add(s.orderId ?? s.id);
    }
    count += orders.size;
  }
  return { total, count };
}
