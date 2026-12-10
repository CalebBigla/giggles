// Phase 3c (confirmed sales): one fixed story, worked out by hand. A rep's collection
// and a walk-in sale wait for the Accountant; only confirmed money lowers a customer's
// debt and counts as the rep's sales. Old figures are shown next to the new ones.
import { describe, expect, mock, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Sale, Target, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getScopeForUser } = await import("../src/lib/session");
const { countsAsSale, getRepAchieved, getRepTargetProgress, getSalesRevenue, isUnconfirmedWalkIn } = await import("../src/lib/calculations");
const { customerBalances, saleValue } = await import("../src/lib/dashboard-metrics");
const { getConfirmedSalesForRep, getAwaitingForRep } = await import("../src/lib/confirmed-sales");
const { getCashWithReps, getMoneySummary, getRepCashHeld, getSalesByRep, getWalkIns, moneyStateOf } = await import("../src/lib/money-desk");

const T = "t1", BR = "br1";
const TODAY = "2026-12-10";
const MONTH = "2026-12";
const RANGE = { from: "2026-12-01", to: TODAY };
const user = (id: string, role: User["role"]): User =>
  ({ id, tenantId: T, role, status: "active", branchId: role === "owner" || role === "accountant" ? null : BR, managerId: null, name: `${id} Name`, email: `${id}@x.test` }) as unknown as User;
const OWNER = user("own", "owner"), ACC = user("acc", "accountant"), MGR = user("mgr", "manager"), REP = user("rep", "sales_rep"), SK = user("sk", "storekeeper");
const C1 = { id: "C1", tenantId: T, branchId: BR, name: "C1 Shop", assignedRepId: REP.id, channel: "general_trade", status: "active" } as Customer;

let n = 0;
const sale = (o: Partial<Sale>): Sale =>
  ({
    id: `s${++n}`, tenantId: T, code: `SAL-${n}`, branchId: BR, salesRepId: REP.id, productId: "p1", quantity: 1,
    unitPrice: 0, discountAmount: 0, isPromo: false, quantityFromRepStock: 0, quantityReturned: 0,
    saleDate: TODAY, createdAt: `${TODAY}T09:00:${String(n).padStart(2, "0")}Z`, status: "completed", ...o,
  }) as Sale;
const cpay = (id: string, o: Partial<CustomerPayment>): CustomerPayment =>
  ({
    id, tenantId: T, customerId: "C1", branchId: BR, managerId: MGR.id, amount: 0, method: "cash", receivedBy: REP.id,
    paymentDate: TODAY, status: "confirmed", submittedAt: `${TODAY}T15:00:00Z`, createdAt: `${TODAY}T15:00:00Z`, updatedAt: `${TODAY}T15:00:00Z`, ...o,
  }) as CustomerPayment;

const sales: Sale[] = [
  // ₦50,000 supplied to C1 on the rep's order: debt.
  sale({ customerId: "C1", orderId: "O1", unitPrice: 50000 }),
  // W1: the manager's walk-in, ₦8,000 in two lines, waiting for the Accountant.
  sale({ orderId: "W1", salesRepId: MGR.id, walkInName: "Ada", unitPrice: 5000, moneyStatus: "pending" }),
  sale({ orderId: "W1", salesRepId: MGR.id, walkInName: "Ada", unitPrice: 3000, moneyStatus: "pending" }),
  // W2: a counter sale at the warehouse, ₦4,000, confirmed.
  sale({ orderId: "W2", salesRepId: SK.id, walkInName: "Bola", unitPrice: 4000, moneyStatus: "confirmed", moneyConfirmedBy: ACC.id }),
  // W3: ₦2,000, declined (cash short).
  sale({ orderId: "W3", salesRepId: MGR.id, walkInName: "Chi", unitPrice: 2000, moneyStatus: "declined", moneyDeclineReason: "Cash short" }),
  // W4: ₦1,000 recorded before Phase 3c (no money status): counts as it always did.
  sale({ orderId: "W4", salesRepId: MGR.id, walkInName: "Dayo", unitPrice: 1000 }),
];
const customerPayments: CustomerPayment[] = [
  // P1: the rep collected ₦20,000 cash, waiting for the Accountant (new flow).
  cpay("P1", { amount: 20000, status: "submitted" }),
  // P2: the rep collected ₦10,000 cash, confirmed by the Accountant.
  cpay("P2", { amount: 10000, confirmedBy: ACC.id, confirmedAt: `${TODAY}T16:00:00Z` }),
  // P3: ₦5,000 transfer the Accountant recorded on the bank alert (confirmed as recorded).
  cpay("P3", { amount: 5000, method: "transfer", reference: "GTB-1", receivedBy: ACC.id, confirmedBy: ACC.id, confirmedAt: `${TODAY}T16:30:00Z` }),
  // P4: ₦3,000 from the old flow, credited at once (confirmed by the rep), not handed in.
  cpay("P4", { amount: 3000, paymentDate: "2026-12-02", confirmedBy: REP.id, confirmedAt: "2026-12-02T15:00:00Z" }),
];
const targets: Target[] = [{ id: "tg", tenantId: T, scope: "rep", branchId: BR, userId: REP.id, month: MONTH, amount: 100000 } as Target];
const db = {
  tenant: { id: T, referenceDate: TODAY },
  users: [OWNER, ACC, MGR, REP, SK],
  branches: [{ id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" }],
  customers: [C1],
  sales,
  customerPayments,
  payments: [],
  remittances: [],
  targets,
} as unknown as Db;
const accScope = getScopeForUser(ACC);

describe("walk-in sales count once confirmed", () => {
  test("which lines count as sales", () => {
    expect(sales.map((s) => countsAsSale(s))).toEqual([true, false, false, true, false, true]);
    expect(sales.map((s) => isUnconfirmedWalkIn(s))).toEqual([false, true, true, false, true, false]);
  });
  test("revenue: old 65,000 (every completed line); new 55,000 (50,000 + 4,000 + 1,000)", () => {
    expect(getSalesRevenue(db, { includeUnconfirmed: true })).toBe(65000);
    expect(getSalesRevenue(db)).toBe(55000);
  });
  test("a waiting walk-in earns nothing on the dashboards", () => {
    expect(saleValue(sales[1]!)).toBe(0);
    expect(saleValue(sales[3]!)).toBe(4000);
  });
  test("the walk-in list groups lines into one sale each", () => {
    const rows = getWalkIns(db, accScope);
    expect(rows.map((w) => [w.orderId, w.amount, w.state])).toEqual([
      ["W4", 1000, "counted"],
      ["W3", 2000, "declined"],
      ["W2", 4000, "confirmed"],
      ["W1", 8000, "pending"],
    ]);
    expect(rows.find((w) => w.orderId === "W3")!.reason).toBe("Cash short");
    expect(getWalkIns(db, accScope, { state: "pending" }).map((w) => w.buyer)).toEqual(["Ada"]);
  });
});

describe("customer payments count once confirmed", () => {
  test("states: money the Accountant recorded is confirmed, not 'with rep'", () => {
    const role = (p: CustomerPayment) => db.users.find((u) => u.id === p.receivedBy)?.role ?? null;
    expect(customerPayments.map((p) => moneyStateOf(p, role(p)))).toEqual(["pending", "confirmed", "confirmed", "with_rep"]);
    // Without the receiver's role (the 3b rule) P3 read as "with rep".
    expect(moneyStateOf(customerPayments[2]!)).toBe("with_rep");
  });
  test("debt: 50,000 − confirmed (10,000 + 5,000) − old-flow 3,000 = 32,000; the waiting 20,000 is not taken off", () => {
    expect(customerBalances(sales, customerPayments).get("C1")).toBe(32000);
    expect(getMoneySummary(db, accScope, RANGE).debt).toEqual({ total: 32000, customers: 1 });
  });
  test("awaiting confirmation: the rep's 20,000 + the 8,000 walk-in", () => {
    const s = getMoneySummary(db, accScope, RANGE);
    expect(s.pending.walkIns).toEqual({ total: 8000, count: 1 });
    expect([s.pending.total, s.pending.count, s.pending.cash]).toEqual([28000, 2, 28000]);
  });
  // Old (Phase 3c): the waiting 20,000 was still counted as with the rep. New (0066): a
  // submitted collection has been remitted to the Accountant; only the old-flow 3,000
  // (and any "collected" cash, none here) is still with the rep.
  test("cash the rep holds: the remitted 20,000 is with the Accountant; 3,000 old-flow stays", () => {
    expect(getRepCashHeld(db, REP.id)).toBe(3000);
    expect(getMoneySummary(db, accScope, RANGE).withReps).toBe(3000);
    expect(getCashWithReps(db, accScope).map((r) => [r.repId, r.holding])).toEqual([[REP.id, 3000]]);
  });
});

describe("confirmed sales for the rep", () => {
  test("15,000: their confirmed collection + the transfer on their customer", () => {
    expect(getConfirmedSalesForRep(db, REP.id, RANGE)).toBe(15000);
    expect(getAwaitingForRep(db, REP.id)).toBe(20000);
  });
  test("by rep: confirmed, split, waiting and goods supplied", () => {
    const [r] = getSalesByRep(db, accScope, RANGE);
    expect(r).toEqual({ repId: REP.id, name: "rep Name", confirmed: 15000, cash: 10000, transfer: 5000, payments: 2, pending: 20000, supplied: 50000 });
  });
  test("target: old 50,000 supplied (50%); new 15,000 confirmed (15%)", () => {
    expect(getRepAchieved(db, REP.id, RANGE, { confirmedSalesTargets: false })).toBe(50000);
    const p = getRepTargetProgress(db, REP.id, MONTH);
    expect([p.revenue, p.achievement]).toEqual([15000, 15]);
  });
  test("when the Accountant confirms the 20,000, the debt drops and the rep's sales rise", () => {
    const after = {
      ...db,
      customerPayments: customerPayments.map((p) => (p.id === "P1" ? { ...p, status: "confirmed" as const, confirmedBy: ACC.id } : p)),
    } as Db;
    expect(customerBalances(sales, after.customerPayments).get("C1")).toBe(12000);
    expect(getConfirmedSalesForRep(after, REP.id, RANGE)).toBe(35000);
    expect(getRepCashHeld(after, REP.id)).toBe(3000);
  });
});
