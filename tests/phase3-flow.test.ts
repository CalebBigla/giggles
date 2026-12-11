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

// Phase 3d: the Money desk's exceptions and "confirmed today" (brief 4.6).
const { getConfirmedOn, getExceptions } = await import("../src/lib/money-exceptions");
describe("Money desk exceptions", () => {
  const scope = accScope;
  test("cash held by a rep for more than a day is flagged", () => {
    const old = {
      ...db,
      customerPayments: [
        ...db.customerPayments,
        cpay("P9", {
          amount: 4000,
          status: "collected",
          createdAt: "2026-12-07T09:00:00Z",
          submittedAt: "2026-12-07T09:00:00Z",
        }),
      ],
    } as Db;
    const ex = getExceptions(old, scope, TODAY, []);
    const held = ex.find((e) => e.kind === "Cash with rep over 1 day");
    expect(held?.amount).toBe(4000);
  });
  test("today's cash is not an exception yet", () => {
    expect(
      getExceptions(db, scope, TODAY, []).some((e) => e.kind === "Cash with rep over 1 day"),
    ).toBe(false);
  });
  test("a customer who paid more than supplied is flagged", () => {
    const over = {
      ...db,
      customerPayments: [
        ...db.customerPayments,
        cpay("P8", { amount: 50000, confirmedAt: `${TODAY}T18:00:00Z` }),
      ],
    } as Db;
    expect(
      getExceptions(over, scope, TODAY, []).some((e) => e.kind === "Paid more than supplied"),
    ).toBe(true);
  });
  test("an unallocated transfer older than a day is flagged", () => {
    const t = {
      id: "U1",
      amount: 900,
      receivedDate: "2026-12-01",
      payerName: "X",
      reference: "R",
      note: null,
      status: "open" as const,
      customerId: null,
      paymentId: null,
      recordedBy: null,
      recordedAt: "",
      resolvedAt: null,
      voidReason: null,
    };
    expect(
      getExceptions(db, scope, TODAY, [t]).some((e) => e.kind === "Unallocated over 1 day"),
    ).toBe(true);
  });
  test("confirmed today counts by the day it was confirmed", () => {
    expect(getConfirmedOn(db, TODAY, TODAY)).toEqual({ total: 10000, count: 1 });
    expect(getConfirmedOn(db, "2026-11-01", "2026-11-30").total).toBe(0);
  });
});

// Brief 4.1 step 5: the Accountant sees each delivered order as Pending until it is paid.
describe("delivered orders pending payment (Accountant)", async () => {
  const { getDeliveredPending } = await import("../src/lib/money-desk");
  test("O1 is listed with what is owed and where the money is; O2 (on the way) is not", () => {
    const rows = getDeliveredPending(db, accScope, TODAY);
    expect(rows.map((r) => r.orderId)).toEqual(["O1"]);
    expect(rows[0]).toMatchObject({ total: 30000, paid: 10000, left: 20000, toConfirm: 7000, withRep: 5000, state: "to_confirm", deliveredOn: TODAY });
  });
  test("nothing waiting: awaiting payment", () => {
    const plain = { ...db, customerPayments: [customerPayments[2]!] } as Db;
    expect(getDeliveredPending(plain, accScope, TODAY)[0]?.state).toBe("awaiting_payment");
  });
  test("only cash with the rep", () => {
    const held = { ...db, customerPayments: [customerPayments[0]!, customerPayments[2]!] } as Db;
    expect(getDeliveredPending(held, accScope, TODAY)[0]).toMatchObject({ state: "with_rep", withRep: 5000, toConfirm: 0 });
  });
});
