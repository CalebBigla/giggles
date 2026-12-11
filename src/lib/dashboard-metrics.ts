/**
 * Figures the role dashboards share. Pure functions over the live workspace rows,
 * so the same rule gives the same number on every screen.
 */
import type { Customer, CustomerPayment, InventoryRecord, Payment, Product, Sale } from "@/data/mock-db";
import { countsAsSale } from "@/lib/calculations";

/** What a sale line earns: units kept × price − discount (promo and voided lines earn nothing). Same rule as get_sales_report. */
export function saleValue(s: Pick<Sale, "quantity" | "quantityReturned" | "unitPrice" | "discountAmount" | "isPromo" | "status" | "customerId" | "moneyStatus">) {
  if (!countsAsSale(s) || s.isPromo) return 0;
  return (s.quantity - (s.quantityReturned ?? 0)) * s.unitPrice - (s.discountAmount ?? 0);
}
export const saleUnits = (s: Pick<Sale, "quantity" | "quantityReturned" | "isPromo" | "status">) =>
  s.status !== "completed" || s.isPromo ? 0 : s.quantity - (s.quantityReturned ?? 0);

/**
 * A payment counts toward a balance once confirmed (Phase 3c). Before, anything not
 * declined counted, so money still waiting for the Accountant lowered the debt on
 * dashboards but not on the customer page (finding F1). Now both agree.
 */
export const paymentCounts = (p: Pick<CustomerPayment, "status">) => p.status === "confirmed";

/** Each customer's balance: completed sales − payments that count. Positive = they owe. */
export function customerBalances(sales: Sale[], payments: CustomerPayment[]) {
  const owed = new Map<string, number>();
  for (const s of sales) if (s.customerId) owed.set(s.customerId, (owed.get(s.customerId) ?? 0) + saleValue(s));
  for (const p of payments) if (paymentCounts(p)) owed.set(p.customerId, (owed.get(p.customerId) ?? 0) - p.amount);
  return owed;
}

/** Outstanding receivables: only positive balances (credit on account does not offset other customers). */
export function receivables(balances: Map<string, number>, customers: Customer[], keep: (c: Customer) => boolean = () => true) {
  let total = 0;
  for (const c of customers) if (keep(c)) total += Math.max(0, balances.get(c.id) ?? 0);
  return total;
}

/**
 * Customer money a rep collected under the old flow (credited at once, confirmed by the
 * rep) and has not yet handed in; declined hand-ins give it back. Same rule as
 * app_private.rep_balance. Since Phase 3c a collection waits for the Accountant instead.
 */
export function repToRemit(repId: string, payments: CustomerPayment[], payIns: Payment[]) {
  const collected = payments.filter((p) => p.receivedBy === repId && p.status === "confirmed" && p.confirmedBy === p.receivedBy).reduce((s, p) => s + p.amount, 0);
  const paidIn = payIns.filter((p) => p.salesRepId === repId && p.status !== "declined").reduce((s, p) => s + p.cashAmount + p.transferAmount, 0);
  return Math.max(0, collected - paidIn);
}

/** Gross margin on sold value: (value − units × cost) / value. Lines without a cost are left out of both sides. */
export function grossMargin(rows: { productId: string; unitsSold: number; valueSold: number }[], products: Product[]) {
  let value = 0, cost = 0;
  for (const r of rows) {
    const unitCost = products.find((p) => p.id === r.productId)?.unitCost;
    if (unitCost == null) continue;
    value += r.valueSold;
    cost += r.unitsSold * unitCost;
  }
  return { profit: value - cost, percent: value > 0 ? ((value - cost) / value) * 100 : 0 };
}

export type StockFlag = "out" | "low" | "ok";
export const stockFlag = (r: Pick<InventoryRecord, "quantityOnHand" | "lowStockThreshold">): StockFlag =>
  r.quantityOnHand <= 0 ? "out" : r.quantityOnHand <= r.lowStockThreshold ? "low" : "ok";

/** Pack column for the warehouse grid, read from the product name. */
export function packOf(name: string): "Mini" | "Jumbo" | "Carton" | "Pack" {
  if (/carton/i.test(name)) return "Carton";
  if (/jumbo/i.test(name)) return "Jumbo";
  if (/mini/i.test(name)) return "Mini";
  return "Pack";
}

/** Visits that ended with an order ÷ visits that ended. */
export function visitConversion(visits: { checkOutAt: string | null; outcome: string | null }[]) {
  const done = visits.filter((v) => v.checkOutAt);
  return done.length ? (done.filter((v) => v.outcome === "order_taken").length / done.length) * 100 : 0;
}
