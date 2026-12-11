/**
 * Brief 4.6 on the Money desk (Phase 3d): money confirmed by day, and the exceptions
 * list. Pure, so the dashboard and the tests share them.
 */
import type { Db } from "@/data/mock-db";
import type { UnallocatedTransfer } from "@/hooks/use-tax";
import { countsAsSale, saleTotal } from "@/lib/calculations";
import { getCustomerSummary, getCustomersForScope } from "@/lib/customer-calculations";
import { addDays, daysBetween } from "@/lib/dates";
import { formatDate, formatNaira } from "@/lib/format";
import type { AccessScope } from "@/lib/session";

const nameOf = (db: Db, id?: string | null) =>
  id ? (db.users.find((u) => u.id === id)?.name ?? "—") : "—";

/** Money the Accountant (or Owner) confirmed, by the day it was confirmed. */
export function getConfirmedOn(db: Db, from: string, to: string) {
  const day = (at?: string) => (at ? at.slice(0, 10) : "");
  const payments = db.customerPayments.filter(
    (p) =>
      p.tenantId === db.tenant.id &&
      p.status === "confirmed" &&
      day(p.confirmedAt) >= from &&
      day(p.confirmedAt) <= to,
  );
  const walkIns = db.sales.filter(
    (s) =>
      s.tenantId === db.tenant.id &&
      !s.customerId &&
      s.moneyStatus === "confirmed" &&
      day(s.moneyConfirmedAt) >= from &&
      day(s.moneyConfirmedAt) <= to,
  );
  const total =
    payments.reduce((t, p) => t + p.amount, 0) + walkIns.reduce((t, s) => t + saleTotal(s), 0);
  return { total, count: payments.length + new Set(walkIns.map((s) => s.orderId ?? s.id)).size };
}

export type Exception = {
  key: string;
  kind: string;
  title: string;
  detail: string;
  amount?: number;
  to?: { path: string; search?: Record<string, string>; params?: Record<string, string> };
};

/** The exceptions list (brief 4.6), most urgent first. */
export function getExceptions(
  db: Db,
  scope: AccessScope,
  today: string,
  openUnallocated: UnallocatedTransfer[],
): Exception[] {
  const out: Exception[] = [];
  const yesterday = addDays(today, -1);
  // Cash with a rep for more than a day.
  const held = new Map<string, { amount: number; oldest: string }>();
  for (const p of db.customerPayments) {
    if (p.tenantId !== db.tenant.id || p.status !== "collected") continue;
    const day = (p.createdAt || p.submittedAt).slice(0, 10);
    if (day >= yesterday) continue;
    const h = held.get(p.receivedBy) ?? { amount: 0, oldest: day };
    h.amount += p.amount;
    if (day < h.oldest) h.oldest = day;
    held.set(p.receivedBy, h);
  }
  for (const [repId, h] of held)
    out.push({
      key: `held-${repId}`,
      kind: "Cash with rep over 1 day",
      title: nameOf(db, repId),
      detail: `Holding cash since ${formatDate(h.oldest)} (${daysBetween(h.oldest, today)} days). Ask them to remit it.`,
      amount: h.amount,
      to: { path: "/payment", search: { tab: "customers", state: "held" } },
    });
  // Remitted, waiting for you, for more than a day.
  const waiting = db.customerPayments.filter(
    (p) =>
      p.tenantId === db.tenant.id &&
      p.status === "submitted" &&
      (p.remittedAt ?? p.submittedAt).slice(0, 10) < yesterday,
  );
  if (waiting.length)
    out.push({
      key: "waiting",
      kind: "Waiting for you over 1 day",
      title: `${waiting.length} payment${waiting.length === 1 ? "" : "s"} not confirmed`,
      detail: `Oldest from ${formatDate(waiting.map((p) => (p.remittedAt ?? p.submittedAt).slice(0, 10)).sort()[0]!)}.`,
      amount: waiting.reduce((t, p) => t + p.amount, 0),
      to: { path: "/payment", search: { tab: "customers", state: "pending" } },
    });
  // Customers whose ledger does not balance: the balance disagrees with supplied −
  // confirmed, or they have paid more than they were supplied.
  for (const c of getCustomersForScope(db, scope)) {
    const summary = getCustomerSummary(db, c);
    const supplied = db.sales
      .filter((s) => s.customerId === c.id && countsAsSale(s))
      .reduce((t, s) => t + saleTotal(s), 0);
    const confirmed = db.customerPayments
      .filter((p) => p.customerId === c.id && p.status === "confirmed")
      .reduce((t, p) => t + p.amount, 0);
    const expected = confirmed - supplied;
    if (Math.abs(expected - summary.balance) > 0.01)
      out.push({
        key: `ledger-${c.id}`,
        kind: "Ledger doesn't balance",
        title: c.name,
        detail: `Balance ${formatNaira(summary.balance)}, but supplied − confirmed gives ${formatNaira(expected)}.`,
        to: { path: "/customers/$customerId", params: { customerId: c.id } },
      });
    else if (summary.balance > 0.01)
      out.push({
        key: `credit-${c.id}`,
        kind: "Paid more than supplied",
        title: c.name,
        detail: "The customer is in credit. Check for a wrong customer or a refund due.",
        amount: summary.balance,
        to: { path: "/customers/$customerId", params: { customerId: c.id } },
      });
  }
  // Transfers nobody has matched for more than a day.
  for (const t of openUnallocated.filter((u) => u.receivedDate < yesterday))
    out.push({
      key: `unalloc-${t.id}`,
      kind: "Unallocated over 1 day",
      title: t.payerName || t.reference,
      detail: `Received ${formatDate(t.receivedDate)}. Match it to a customer.`,
      amount: t.amount,
    });
  return out;
}
