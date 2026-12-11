// Sales = money the Accountant confirmed (brief 4.2). Goods supplied are not sales;
// money with the rep or waiting for the Accountant is not a sale yet.
import { describe, expect, mock, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Sale, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getAwaitingConfirmation, getConfirmedSales } = await import("../src/lib/confirmed-sales");
const { getSalesRevenue } = await import("../src/lib/calculations");

const T = "t1",
  BR = "br1",
  TODAY = "2026-12-11";
const RANGE = { from: "2026-12-01", to: TODAY };
const user = (id: string, role: User["role"]) =>
  ({ id, tenantId: T, role, status: "active", branchId: BR, name: id }) as unknown as User;
const ACC = user("acc", "accountant"),
  REP = user("rep", "sales_rep"),
  SK = user("sk", "storekeeper"),
  REP2 = user("rep2", "sales_rep");
const C1 = {
  id: "C1",
  tenantId: T,
  branchId: BR,
  name: "C1",
  assignedRepId: REP.id,
  status: "active",
} as Customer;

let n = 0;
const sale = (o: Partial<Sale>): Sale =>
  ({
    id: `s${++n}`,
    tenantId: T,
    branchId: BR,
    salesRepId: REP.id,
    productId: "p1",
    quantity: 1,
    unitPrice: 0,
    discountAmount: 0,
    isPromo: false,
    quantityReturned: 0,
    saleDate: TODAY,
    createdAt: `${TODAY}T09:00:00Z`,
    status: "completed",
    customerId: "C1",
    ...o,
  }) as Sale;
const pay = (o: Partial<CustomerPayment>): CustomerPayment =>
  ({
    id: `p${++n}`,
    tenantId: T,
    customerId: "C1",
    branchId: BR,
    amount: 0,
    method: "cash",
    receivedBy: REP.id,
    paymentDate: TODAY,
    status: "confirmed",
    confirmedBy: ACC.id,
    createdAt: `${TODAY}T15:00:00Z`,
    ...o,
  }) as CustomerPayment;

const db = {
  tenant: { id: T, referenceDate: TODAY },
  users: [ACC, REP, REP2, SK],
  customers: [C1],
  sales: [
    sale({ unitPrice: 100000, deliveredAt: `${TODAY}T10:00:00Z` }), // supplied ₦100,000
    sale({ customerId: undefined, salesRepId: SK.id, unitPrice: 8000, moneyStatus: "confirmed" }), // counter, confirmed
    sale({
      customerId: undefined,
      salesRepId: SK.id,
      unitPrice: 5000,
      moneyStatus: "pending",
      orderId: "W2",
    }), // counter, waiting
  ],
  customerPayments: [
    pay({ amount: 40000 }), // confirmed by the Accountant
    pay({ amount: 25000, status: "collected", confirmedBy: undefined }), // with the rep
    pay({ amount: 10000, status: "submitted", confirmedBy: undefined }), // remitted, waiting
    pay({ amount: 7000, confirmedBy: REP.id }), // old flow: the rep confirmed their own
    pay({ amount: 3000, receivedBy: ACC.id }), // received in the company account
  ],
} as unknown as Db;

describe("confirmed sales", () => {
  test("only money the Accountant confirmed counts for the rep", () => {
    expect(getConfirmedSales(db, { repId: REP.id, range: RANGE })).toBe(43000);
  });
  test("goods supplied are not sales", () => {
    expect(getSalesRevenue(db, { repId: REP.id, range: RANGE, saleType: "customer" })).toBe(100000);
    expect(getConfirmedSales(db, { repId: REP.id, range: RANGE })).toBeLessThan(100000);
  });
  test("confirmed counter takings count for whoever recorded them", () => {
    expect(getConfirmedSales(db, { repId: SK.id, range: RANGE })).toBe(8000);
  });
  test("business total", () => {
    expect(getConfirmedSales(db, { range: RANGE })).toBe(51000);
    expect(getConfirmedSales(db, { range: RANGE, saleType: "walk_in" })).toBe(8000);
    expect(getConfirmedSales(db, { range: RANGE, customerId: "C1" })).toBe(43000);
  });
  test("another rep has none", () => {
    expect(getConfirmedSales(db, { repId: REP2.id, range: RANGE })).toBe(0);
  });
  test("awaiting confirmation: with the rep, remitted, and counter takings", () => {
    expect(getAwaitingConfirmation(db)).toEqual({ total: 40000, count: 3 });
    expect(getAwaitingConfirmation(db, { repId: REP.id })).toEqual({ total: 35000, count: 2 });
  });
});
