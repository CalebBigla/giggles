import { describe, expect, test } from "bun:test";
import { customerBalances, grossMargin, receivables, repToRemit, saleValue, stockFlag, visitConversion } from "../src/lib/dashboard-metrics";
import { filterRange, parseGlobalFilters, previousRange } from "../src/lib/dashboard-filters";

const sale = (o: Partial<Record<string, unknown>>) => ({ quantity: 10, quantityReturned: 0, unitPrice: 1000, discountAmount: 0, isPromo: false, status: "completed", customerId: "c1", ...o }) as never;
const pay = (o: Partial<Record<string, unknown>>) => ({ customerId: "c1", amount: 0, status: "confirmed", receivedBy: "r1", ...o }) as never;

describe("dashboard rules", () => {
  test("sale value is kept units × price − discount; promo and pending lines earn nothing", () => {
    expect(saleValue(sale({ quantityReturned: 2, discountAmount: 500 }))).toBe(7500);
    expect(saleValue(sale({ isPromo: true }))).toBe(0);
    expect(saleValue(sale({ status: "pending" }))).toBe(0);
  });
  test("receivables: sales minus counted payments, declined payments ignored, credit does not offset", () => {
    const b = customerBalances([sale({}), sale({ customerId: "c2" })], [pay({ amount: 4000 }), pay({ amount: 6000, status: "declined" }), pay({ customerId: "c2", amount: 12000 })]);
    expect(b.get("c1")).toBe(6000);
    expect(receivables(b, [{ id: "c1" }, { id: "c2" }] as never)).toBe(6000);
  });
  test("rep to remit = old-flow collections − pay-ins not declined", () => {
    const payments = [
      pay({ amount: 50000, confirmedBy: "r1" }),
      pay({ amount: 10000, status: "declined" }),
      pay({ amount: 7000, status: "submitted" }), // Phase 3c: waits for the Accountant, not a hand-in
    ];
    const payIns = [{ salesRepId: "r1", cashAmount: 20000, transferAmount: 5000, status: "submitted" }, { salesRepId: "r1", cashAmount: 9000, transferAmount: 0, status: "declined" }] as never;
    expect(repToRemit("r1", payments, payIns)).toBe(25000);
  });
  test("gross margin uses unit cost × units sold", () => {
    expect(grossMargin([{ productId: "p", unitsSold: 10, valueSold: 10000 }], [{ id: "p", unitCost: 780 }] as never).percent).toBeCloseTo(22);
  });
  test("stock flags: zero is out, at or below threshold is low", () => {
    expect(stockFlag({ quantityOnHand: 0, lowStockThreshold: 5 })).toBe("out");
    expect(stockFlag({ quantityOnHand: 5, lowStockThreshold: 5 })).toBe("low");
    expect(stockFlag({ quantityOnHand: 6, lowStockThreshold: 5 })).toBe("ok");
  });
  test("conversion counts finished visits only", () => {
    expect(visitConversion([{ checkOutAt: "x", outcome: "order_taken" }, { checkOutAt: "x", outcome: "no_order" }, { checkOutAt: null, outcome: null }])).toBe(50);
  });
  test("periods end today; previous period is the same length just before", () => {
    expect(filterRange({ period: "7d" }, "2026-12-02")).toEqual({ from: "2026-11-26", to: "2026-12-02" });
    expect(filterRange({ period: "month" }, "2026-12-02")).toEqual({ from: "2026-12-01", to: "2026-12-02" });
    expect(previousRange({ from: "2026-11-26", to: "2026-12-02" })).toEqual({ from: "2026-11-19", to: "2026-11-25" });
    expect(parseGlobalFilters({ period: "bogus", channel: "walk_in" })).toEqual({ period: "month" });
  });
});
