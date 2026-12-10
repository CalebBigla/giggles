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
