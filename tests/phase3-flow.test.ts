// Phase 3 flow (migration 0066), agreed with Caleb on 10 Dec 2026: fulfilled order
// lines are on the way until the rep taps Delivered (only then owed), and a rep's cash
// stays "with the rep" until they remit it to the Accountant.
import { describe, expect, mock, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Sale, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getScopeForUser } = await import("../src/lib/session");
const { countsAsSale, filterSales, getSalesRevenue, isAwaitingDelivery } = await import("../src/lib/calculations");
const { customerBalances } = await import("../src/lib/dashboard-metrics");
const { getCustomerSummary } = await import("../src/lib/customer-calculations");
const { getMoneySummary, getRepCashHeld, getRepCollected, moneyStateOf } = await import("../src/lib/money-desk");
const { validateCustomerPayment } = await import("../src/lib/validation");

const T = "t1", BR = "br1";
const TODAY = "2026-12-10";
const RANGE = { from: "2026-12-01", to: TODAY };
const user = (id: string, role: User["role"]): User =>
  ({ id, tenantId: T, role, status: "active", branchId: role === "owner" || role === "accountant" ? null : BR, managerId: null, name: `${id} Name`, email: `${id}@x.test` }) as unknown as User;
const ACC = user("acc", "accountant"), MGR = user("mgr", "manager"), REP = user("rep", "sales_rep");
const C1 = { id: "C1", tenantId: T, branchId: BR, name: "C1 Shop", assignedRepId: REP.id, channel: "general_trade", status: "active" } as Customer;

let n = 0;
const sale = (o: Partial<Sale>): Sale =>
  ({
    id: `s${++n}`, tenantId: T, code: `SAL-${n}`, branchId: BR, salesRepId: REP.id, productId: "p1", quantity: 1,
    unitPrice: 0, discountAmount: 0, isPromo: false, quantityFromRepStock: 0, quantityReturned: 0,
    saleDate: TODAY, createdAt: `${TODAY}T09:00:00Z`, status: "completed", customerId: "C1", ...o,
  }) as Sale;
const cpay = (id: string, o: Partial<CustomerPayment>): CustomerPayment =>
  ({
    id, tenantId: T, customerId: "C1", branchId: BR, managerId: MGR.id, amount: 0, method: "cash", receivedBy: REP.id,
    paymentDate: TODAY, status: "confirmed", submittedAt: `${TODAY}T15:00:00Z`, createdAt: `${TODAY}T15:00:00Z`, updatedAt: `${TODAY}T15:00:00Z`, ...o,
  }) as CustomerPayment;

const sales: Sale[] = [
  // O1: ₦30,000, delivered (supplied, owed).
  sale({ orderId: "O1", unitPrice: 30000, deliveredAt: `${TODAY}T11:00:00Z` }),
  // O2: ₦12,000, fulfilled but not delivered yet: on the way.
  sale({ orderId: "O2", unitPrice: 12000, awaitingDelivery: true }),
];
const customerPayments: CustomerPayment[] = [
  // P1: ₦5,000 cash with the rep (not remitted).
  cpay("P1", { amount: 5000, status: "collected" }),
  // P2: ₦7,000 cash remitted, waiting for the Accountant.
  cpay("P2", { amount: 7000, status: "submitted", remittedAt: `${TODAY}T16:00:00Z` }),
  // P3: ₦10,000 confirmed.
  cpay("P3", { amount: 10000, confirmedBy: ACC.id, confirmedAt: `${TODAY}T17:00:00Z` }),
];
const db = {
  tenant: { id: T, referenceDate: TODAY },
  users: [ACC, MGR, REP],
  branches: [{ id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" }],
  customers: [C1],
  sales,
  customerPayments,
  payments: [],
  remittances: [],
  targets: [],
} as unknown as Db;
const accScope = getScopeForUser(ACC);

describe("debt starts at delivery", () => {
  test("goods on the way are not supplied", () => {
    expect(sales.map((s) => isAwaitingDelivery(s))).toEqual([false, true]);
    expect(sales.map((s) => countsAsSale(s))).toEqual([true, false]);
    expect(getSalesRevenue(db, { range: RANGE })).toBe(30000);
  });
  test("the customer owes 30,000 − confirmed 10,000 = 20,000 (not the 12,000 on the way)", () => {
    expect(customerBalances(sales, customerPayments).get("C1")).toBe(20000);
    expect(getCustomerSummary(db, C1).owed).toBe(20000);
    expect(getMoneySummary(db, accScope, RANGE).debt).toEqual({ total: 20000, customers: 1 });
  });
  test("the sales list can still show goods on the way when asked", () => {
    expect(filterSales(db).length).toBe(1);
    expect(filterSales(db, { includeUnconfirmed: true }).length).toBe(2);
  });
});

describe("cash: with the rep → remitted → confirmed", () => {
  test("states", () => {
    expect(customerPayments.map((p) => moneyStateOf(p, "sales_rep"))).toEqual(["held", "pending", "confirmed"]);
  });
  test("only the cash not yet remitted is with the rep", () => {
    expect(getRepCollected(db, REP.id).map((p) => p.id)).toEqual(["P1"]);
    expect(getRepCashHeld(db, REP.id)).toBe(5000);
  });
  test("awaiting the Accountant: the remitted 7,000 only", () => {
    const s = getMoneySummary(db, accScope, RANGE);
    expect([s.pending.total, s.withReps]).toEqual([7000, 5000]);
  });
  test("a rep cannot record a transfer", () => {
    const errors = validateCustomerPayment(db, getScopeForUser(REP), {
      customerId: "C1", amount: 100, method: "transfer", reference: "TRX-1", paymentDate: TODAY, note: "",
    });
    expect(errors?.method).toContain("company account");
  });
});
