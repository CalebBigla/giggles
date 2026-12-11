// Characterisation tests (Phase 0 safety net): lock in TODAY's screen figures for one
// fixed story, the same one as supabase/tests/pglite/characterisation.test.cjs. When a
// phase changes a figure on purpose, update the expected value in the same PR and say
// why. Findings F1–F5 are described in docs/LEDGER_FINDINGS.md.
import { describe, expect, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Payment, Sale, Target } from "../src/data/mock-db";
import {
  filterSales,
  getRepAchieved,
  getRepTargetProgress,
  getSalesRevenue,
  saleTotal,
} from "../src/lib/calculations";
import {
  getCustomerBalance,
  getCustomerLedger,
  getCustomerOrders,
  getCustomerSummary,
} from "../src/lib/customer-calculations";
import { customerBalances, receivables, repToRemit, saleValue } from "../src/lib/dashboard-metrics";
import {
  getRepBalance,
  getRepPaymentSummary,
  getRepTotalSales,
} from "../src/lib/payment-calculations";

const T = "t1",
  BR = "br1",
  REP = "rep1",
  SK = "sk1",
  MGR = "mgr1",
  C = "c1",
  P1 = "p1",
  P2 = "p2";
const DAY = "2026-12-07",
  MONTH = "2026-12";
const at = (h: number) => `${DAY}T${String(h).padStart(2, "0")}:00:00Z`;

let n = 0;
function sale(o: Partial<Sale>): Sale {
  n++;
  return {
    id: `s${n}`,
    tenantId: T,
    code: `SAL-${n}`,
    branchId: BR,
    salesRepId: REP,
    productId: P1,
    quantity: 1,
    unitPrice: 0,
    discountAmount: 0,
    isPromo: false,
    quantityFromRepStock: 0,
    quantityReturned: 0,
    saleDate: DAY,
    createdAt: at(9 + n),
    status: "completed",
    customerId: C,
    ...o,
  };
}
function cpay(o: Partial<CustomerPayment>): CustomerPayment {
  return {
    id: `cp${++n}`,
    tenantId: T,
    customerId: C,
    branchId: BR,
    managerId: MGR,
    amount: 0,
    method: "cash",
    receivedBy: REP,
    paymentDate: DAY,
    status: "confirmed",
    submittedAt: at(15),
    createdAt: at(15),
    updatedAt: at(15),
    ...o,
  };
}

// The story: O1 (5 × P1 @10,000 + 10 × P2 @2,500) and O2 (3 × P1, price lowered to 9,000)
// fulfilled; O3 (4 × P2) cancelled; a counter sale of 2 × P2 to the rep's customer by the
// storekeeper; ₦50,000 cash from the rep (confirmed at once); ₦5,000 warehouse transfer
// waiting; a ₦20,000 cash pay-in confirmed by the manager; a ₦200,000 target.
const sales: Sale[] = [
  sale({ orderId: "O1", productId: P1, quantity: 5, unitPrice: 10000 }),
  sale({ orderId: "O1", productId: P2, quantity: 10, unitPrice: 2500 }),
  sale({ orderId: "O2", productId: P1, quantity: 3, unitPrice: 9000 }),
  sale({ orderId: "O3", productId: P2, quantity: 4, unitPrice: 2500, status: "voided" }),
  sale({ orderId: "W1", productId: P2, quantity: 2, unitPrice: 2500, salesRepId: SK }),
];
const customerPayments: CustomerPayment[] = [
  cpay({ amount: 50000, orderId: "O1", confirmedBy: REP, confirmedAt: at(15) }),
  cpay({
    amount: 5000,
    method: "transfer",
    reference: "TRF1",
    receivedBy: SK,
    status: "submitted",
  }),
];
const payments: Payment[] = [
  {
    id: "PAY-1",
    tenantId: T,
    branchId: BR,
    salesRepId: REP,
    managerId: MGR,
    period: MONTH,
    paymentDate: DAY,
    cashAmount: 20000,
    transferAmount: 0,
    status: "confirmed",
    submittedAt: at(17),
    confirmedAt: at(18),
    confirmedBy: MGR,
    createdAt: at(17),
    updatedAt: at(18),
  },
];
const customer = {
  id: C,
  tenantId: T,
  branchId: BR,
  name: "Char Baby Shop",
  assignedRepId: REP,
  channel: "general_trade",
  status: "active",
} as Customer;
const targets: Target[] = [
  {
    id: "tg1",
    tenantId: T,
    scope: "rep",
    branchId: BR,
    userId: REP,
    month: MONTH,
    amount: 200000,
    createdAt: at(8),
    updatedAt: at(8),
  },
];
const db = {
  tenant: { id: T, referenceDate: DAY },
  sales,
  customerPayments,
  payments,
  targets,
  customers: [customer],
  users: [],
  branches: [],
  products: [],
} as unknown as Db;

describe("sales figures", () => {
  test("line values", () => {
    expect(sales.map(saleTotal)).toEqual([50000, 25000, 27000, 10000, 5000]);
    expect(sales.map(saleValue)).toEqual([50000, 25000, 27000, 0, 5000]);
  });
  test("all completed sales (voided O3 left out)", () => expect(getSalesRevenue(db)).toBe(107000));
  test("rep's supplied sales count orders, not the counter sale (F2)", () => {
    expect(getSalesRevenue(db, { repId: REP })).toBe(102000);
    expect(getSalesRevenue(db, { repId: SK })).toBe(5000);
  });
  test("target progress, old rule (flag off): goods supplied on the rep's orders", () => {
    const month = { from: `${MONTH}-01`, to: DAY };
    expect(getRepAchieved(db, REP, month, { confirmedSalesTargets: false })).toBe(102000);
  });
  test("target progress, new rule (Phase 3c): only money the Accountant confirmed", () => {
    // The ₦50,000 was credited at once under the old flow (confirmed by the rep), so
    // the Accountant never confirmed it: it does not count yet.
    const p = getRepTargetProgress(db, REP, MONTH);
    expect(p.revenue).toBe(0);
    expect(p.target).toBe(200000);
    expect(p.band).toBe("behind");
    // Once the Accountant confirms it, it counts for the rep: 50,000 of 200,000.
    const confirmed = {
      ...db,
      customerPayments: customerPayments.map((p) => (p.confirmedBy === REP ? { ...p, confirmedBy: "acc1" } : p)),
    } as Db;
    const q = getRepTargetProgress(confirmed, REP, MONTH);
    expect(q.revenue).toBe(50000);
    expect(q.achievement).toBe(25);
    // A warehouse transfer still waiting does not count.
    expect(getRepAchieved(confirmed, REP, { from: `${MONTH}-01`, to: DAY })).toBe(50000);
  });
  test("customer-sale filter", () =>
    expect(filterSales(db, { saleType: "customer" }).length).toBe(4));
  test("rep 'total sales' for pay-ins counts walk-ins only, so 0 here (F5)", () =>
    expect(getRepTotalSales(db, REP, MONTH)).toBe(0));
});

describe("customer ledger (one rule since Phase 3c, F1 fixed)", () => {
  test("customer page: debits − confirmed payments", () => {
    const s = getCustomerSummary(db, customer);
    expect(s.debits).toBe(107000);
    expect(s.credits).toBe(50000);
    expect(s.owed).toBe(57000);
    expect(s.pending).toBe(5000);
    expect(s.orders).toBe(3);
    expect(getCustomerBalance(db, C)).toBe(-57000);
  });
  test("dashboards: debits − confirmed payments (old: − payments not declined = 52,000)", () => {
    const b = customerBalances(sales, customerPayments);
    expect(b.get(C)).toBe(57000);
    expect(receivables(b, [customer])).toBe(57000);
  });
  test("orders and FIFO payment status", () => {
    const o = getCustomerOrders(db, C);
    expect(o.map((x) => [x.orderId, x.total, x.paid, x.paymentStatus])).toEqual([
      ["W1", 5000, 0, "unpaid"],
      ["O2", 27000, 0, "unpaid"],
      ["O1", 75000, 50000, "partly_paid"],
    ]);
  });
  test("ledger rows, newest first, running balance", () => {
    expect(getCustomerLedger(db, C).map((r) => [r.kind, r.debit, r.credit, r.balance])).toEqual([
      ["payment", 0, 50000, -57000],
      ["order", 5000, 0, -107000],
      ["order", 27000, 0, -102000],
      ["order", 75000, 0, -75000],
    ]);
  });
});

describe("rep cash", () => {
  test("rep screens: collected (self-confirmed) − paid in", () => {
    expect(getRepBalance(db, REP)).toBe(30000);
    const s = getRepPaymentSummary(db, REP, MONTH);
    expect([s.cash, s.transfer, s.confirmed, s.outstanding]).toEqual([20000, 0, 20000, 30000]);
  });
  test("manager dashboard: old-flow collections − paid in (same rule as rep screens)", () => {
    expect(repToRemit(REP, customerPayments, payments)).toBe(30000);
    // Old: 5,000 (the storekeeper's transfer waiting for confirmation). New: it waits
    // for the Accountant, so nothing is owed as a hand-in.
    expect(repToRemit(SK, customerPayments, payments)).toBe(0);
  });
});
