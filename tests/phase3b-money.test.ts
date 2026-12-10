// Phase 3b (Payments module and Accountant dashboard): the money desk figures for one
// fixed story, worked out by hand below. Both screens read src/lib/money-desk.ts, so
// these numbers are what the cards, the chart, the ageing and the Excel file show.
import { describe, expect, mock, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Payment, Sale, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getScopeForUser } = await import("../src/lib/session");
const {
  getAgeing,
  getCashWithReps,
  getDailyMoneyIn,
  getDebtors,
  getMoneyRows,
  getMoneySummary,
  moneyStateOf,
} = await import("../src/lib/money-desk");
const { buildMoneyWorkbook } = await import("../src/lib/money-export");

const T = "t1",
  BR = "br1",
  BR2 = "br2";
const TODAY = "2026-12-07";
const RANGE = { from: "2026-12-01", to: TODAY };
const user = (id: string, role: User["role"], branchId: string | null = BR): User =>
  ({ id, tenantId: T, role, status: "active", branchId: role === "owner" ? null : branchId, managerId: null, name: `${id} Name`, email: `${id}@x.test` }) as unknown as User;
const OWNER = user("own", "owner"),
  ACC = user("acc", "accountant"),
  MGR = user("mgr", "manager"),
  REP = user("rep1", "sales_rep"),
  REP2 = user("rep2", "sales_rep", BR2),
  SK = user("sk", "storekeeper");
const customer = (id: string, repId: string, branchId = BR) =>
  ({ id, tenantId: T, branchId, name: `${id} Shop`, assignedRepId: repId, channel: "general_trade", status: "active" }) as Customer;

let n = 0;
const sale = (o: Partial<Sale>): Sale =>
  ({
    id: `s${++n}`, tenantId: T, code: `SAL-${n}`, branchId: BR, salesRepId: REP.id, productId: "p1", quantity: 1,
    unitPrice: 0, discountAmount: 0, isPromo: false, quantityFromRepStock: 0, quantityReturned: 0,
    saleDate: TODAY, createdAt: `${o.saleDate ?? TODAY}T09:00:00Z`, status: "completed", ...o,
  }) as Sale;
const cpay = (id: string, o: Partial<CustomerPayment>): CustomerPayment =>
  ({
    id, tenantId: T, customerId: "C1", branchId: BR, managerId: MGR.id, amount: 0, method: "cash", receivedBy: REP.id,
    paymentDate: TODAY, status: "confirmed", submittedAt: `${o.paymentDate ?? TODAY}T15:00:00Z`,
    createdAt: `${o.paymentDate ?? TODAY}T15:00:00Z`, updatedAt: `${o.paymentDate ?? TODAY}T15:00:00Z`, ...o,
  }) as CustomerPayment;

// Supplies: C1 ₦100,000 (20 Sep) and ₦40,000 (1 Dec); C2 ₦30,000 (1 Nov); C3 ₦25,000 (2 Dec, branch 2);
// a ₦10,000 walk-in (not a supply to a customer).
const sales: Sale[] = [
  sale({ customerId: "C1", orderId: "O1", unitPrice: 100000, saleDate: "2026-09-20" }),
  sale({ customerId: "C1", orderId: "O2", unitPrice: 40000, saleDate: "2026-12-01" }),
  sale({ customerId: "C2", orderId: "O3", unitPrice: 30000, saleDate: "2026-11-01" }),
  sale({ customerId: "C3", orderId: "O4", unitPrice: 25000, saleDate: "2026-12-02", branchId: BR2, salesRepId: REP2.id }),
  sale({ unitPrice: 10000, saleDate: "2026-12-03" }),
];
const customerPayments: CustomerPayment[] = [
  // Rep collected ₦60,000 cash from C1 (on the ledger, still with the rep).
  cpay("P1", { amount: 60000, paymentDate: "2026-12-02", confirmedBy: REP.id, confirmedAt: "2026-12-02T15:00:00Z" }),
  // ₦20,000 transfer from C1, confirmed by the Owner.
  cpay("P2", { amount: 20000, method: "transfer", reference: "TRF-777", paymentDate: "2026-12-05", confirmedBy: OWNER.id, confirmedAt: "2026-12-05T16:00:00Z" }),
  // ₦5,000 cash at the warehouse from C2, waiting.
  cpay("P3", { customerId: "C2", amount: 5000, receivedBy: SK.id, paymentDate: "2026-12-06", status: "submitted" }),
  // ₦10,000 transfer from C2, declined.
  cpay("P4", { customerId: "C2", amount: 10000, method: "transfer", reference: "TRF-BAD", paymentDate: "2026-12-05", status: "declined", declinedAt: "2026-12-05T17:00:00Z" }),
  // ₦25,000 cash from C3 (branch 2), confirmed by the Accountant.
  cpay("P5", { customerId: "C3", branchId: BR2, amount: 25000, receivedBy: REP2.id, paymentDate: "2026-12-04", confirmedBy: ACC.id, confirmedAt: "2026-12-04T16:00:00Z" }),
  // ₦1,000 from C1, confirmed then voided.
  cpay("P6", { amount: 1000, paymentDate: "2026-12-03", status: "declined", confirmedBy: ACC.id, confirmedAt: "2026-12-03T16:00:00Z", declinedAt: "2026-12-03T18:00:00Z" }),
];
// Rep 1 handed in ₦30,000 cash, waiting for the Accountant.
const payments: Payment[] = [
  { id: "PAY-1", tenantId: T, branchId: BR, salesRepId: REP.id, managerId: MGR.id, period: "2026-12", paymentDate: "2026-12-06",
    cashAmount: 30000, transferAmount: 0, status: "submitted", submittedAt: "2026-12-06T17:00:00Z", createdAt: "2026-12-06T17:00:00Z", updatedAt: "2026-12-06T17:00:00Z" } as Payment,
];
const db = {
  tenant: { id: T, referenceDate: TODAY },
  users: [OWNER, ACC, MGR, REP, REP2, SK],
  branches: [{ id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" }, { id: BR2, tenantId: T, managerId: null, status: "active", name: "Two" }],
  customers: [customer("C1", REP.id), customer("C2", REP.id), customer("C3", REP2.id, BR2)],
  sales,
  customerPayments,
  payments,
  remittances: [],
} as unknown as Db;
const scope = (u: User) => getScopeForUser(u);

describe("payment status as the Accountant sees it", () => {
  test("each payment's state", () => {
    expect(customerPayments.map((p) => moneyStateOf(p))).toEqual(["with_rep", "confirmed", "pending", "declined", "confirmed", "voided"]);
  });
});

describe("the four cards (Accountant, whole business)", () => {
  const s = getMoneySummary(db, scope(ACC), RANGE);
  test("total debt: supplied − paid, today", () => {
    // C1 140,000 − (60,000 + 20,000) = 60,000; C2 30,000 (the pending ₦5,000 is not paid yet); C3 settled.
    expect(s.debt).toEqual({ total: 90000, customers: 2 });
  });
  test("paid by customers in the period, by method", () =>
    expect(s.paid).toEqual({ total: 105000, cash: 85000, transfer: 20000, count: 3 }));
  test("confirmed by accounts in the period", () => expect(s.confirmed.total).toBe(45000));
  test("awaiting confirmation: warehouse payment + hand-in, any date", () => {
    expect([s.pending.total, s.pending.count, s.pending.cash, s.pending.transfer]).toEqual([35000, 2, 35000, 0]);
    expect([s.pending.payments.total, s.pending.handIns.total]).toEqual([5000, 30000]);
  });
  test("cash with reps: collected 60,000 − handed in 30,000", () => expect(s.withReps).toBe(30000));
  test("goods supplied to customers in the period (walk-ins left out)", () => expect(s.supplied).toBe(65000));
});

describe("debt by age (oldest supply paid first)", () => {
  const debtors = getDebtors(db, scope(ACC), TODAY);
  test("who owes, largest first", () => {
    expect(debtors.map((d) => [d.customerId, d.owed])).toEqual([["C1", 60000], ["C2", 30000]]);
    expect(debtors[0]!.oldestDays).toBe(78);
    expect(debtors[0]!.lastPaid).toBe("2026-12-05");
  });
  test("buckets: C1's September supply has 20,000 left (78 days); its December supply 40,000; C2 30,000 at 36 days", () => {
    expect(getAgeing(debtors).map((a) => [a.key, a.amount, a.customers])).toEqual([
      ["current", 40000, 1],
      ["d31", 30000, 1],
      ["d61", 20000, 1],
      ["d90", 0, 0],
    ]);
  });
  test("each debtor's buckets add up to what they owe", () => {
    for (const d of debtors) expect(Object.values(d.ages).reduce((a, b) => a + b, 0)).toBe(d.owed);
  });
});

describe("the list and its filters", () => {
  const acc = scope(ACC);
  test("newest first, every payment in the period", () =>
    expect(getMoneyRows(db, acc, { range: RANGE }).map((r) => r.id)).toEqual(["P3", "P2", "P4", "P5", "P6", "P1"]));
  test("status, method, who took it, customer and search", () => {
    expect(getMoneyRows(db, acc, { state: "pending" }).map((r) => r.id)).toEqual(["P3"]);
    expect(getMoneyRows(db, acc, { range: RANGE, method: "transfer" }).map((r) => r.id)).toEqual(["P2", "P4"]);
    expect(getMoneyRows(db, acc, { receivedBy: SK.id }).map((r) => r.id)).toEqual(["P3"]);
    expect(getMoneyRows(db, acc, { customerId: "C3" }).map((r) => r.id)).toEqual(["P5"]);
    expect(getMoneyRows(db, acc, { q: "trf-777" }).map((r) => r.id)).toEqual(["P2"]);
  });
  test("names are resolved for the table", () => {
    const p3 = getMoneyRows(db, acc, { state: "pending" })[0]!;
    expect([p3.customerName, p3.receivedByName, p3.receivedByRole]).toEqual(["C2 Shop", "sk Name", "storekeeper"]);
  });
  test("a manager sees their branch only; a rep their own", () => {
    expect(getMoneyRows(db, scope(MGR)).map((r) => r.id)).not.toContain("P5");
    expect(getMoneyRows(db, scope(REP2)).map((r) => r.id)).toEqual(["P5"]);
    expect(getMoneySummary(db, scope(MGR), RANGE).debt.total).toBe(90000);
  });
});

describe("chart, cash with reps and the Excel file", () => {
  test("paid by day: every day of the period, split by method", () => {
    const days = getDailyMoneyIn(getMoneyRows(db, scope(ACC), { range: RANGE }), RANGE);
    expect(days).toHaveLength(7);
    expect(days.filter((d) => d.cash || d.transfer)).toEqual([
      { date: "2026-12-02", cash: 60000, transfer: 0 },
      { date: "2026-12-04", cash: 25000, transfer: 0 },
      { date: "2026-12-05", cash: 0, transfer: 20000 },
    ]);
  });
  test("each rep: still holding and handed in", () =>
    expect(getCashWithReps(db, scope(ACC))).toEqual([{ repId: REP.id, name: "rep1 Name", holding: 30000, handedIn: 30000 }]));
  test("the workbook agrees with the cards", () => {
    const book = buildMoneyWorkbook(db, scope(ACC), RANGE, TODAY);
    // Phase 3c added "Confirmed sales by rep" and "Walk-in sales".
    expect(book.map((s) => s.name)).toEqual(["Summary", "Customer payments", "Hand-ins", "Debtors", "By rep", "Confirmed sales by rep", "Walk-in sales", "Daily", "Cash with reps"]);
    const summary = Object.fromEntries(book[0]!.rows.map((r) => [r["Measure"], r["Value"]]));
    expect(summary["Total debt (customers owe, today)"]).toBe(90000);
    expect(summary["Paid by customers"]).toBe(105000);
    expect(summary["Awaiting confirmation (any date)"]).toBe(35000);
    expect(book[1]!.rows).toHaveLength(6);
    expect(book[3]!.rows.map((r) => r["Owed (NGN)"])).toEqual([60000, 30000]);
    const daily = book[7]!.rows.reduce((s, r) => s + Number(r["Total (NGN)"]), 0);
    expect(daily).toBe(105000);
  });
});
