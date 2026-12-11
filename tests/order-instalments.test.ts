// Migration 0070 (agreed 11 Dec 2026): every delivered order is pending payment; the
// Accountant records the money against it in instalments, cash or transfer. What a rep
// owes on their deliveries drops as she records it.
import { describe, expect, mock, test } from "bun:test";
import type { Customer, CustomerPayment, Db, Sale, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getScopeForUser } = await import("../src/lib/session");
const { getOwedOnDeliveries, getCustomerOrders } = await import("../src/lib/customer-calculations");
const { getDeliveredPending } = await import("../src/lib/money-desk");
const { validateReceivedPayment } = await import("../src/lib/validation");

const T = "t1",
  BR = "br1",
  TODAY = "2026-12-11";
const user = (id: string, role: User["role"]): User =>
  ({
    id,
    tenantId: T,
    role,
    status: "active",
    branchId: role === "accountant" ? null : BR,
    managerId: null,
    name: id,
    email: `${id}@x.test`,
  }) as unknown as User;
const ACC = user("acc", "accountant"),
  MGR = user("mgr", "manager"),
  R1 = user("r1", "sales_rep"),
  R2 = user("r2", "sales_rep");
const cust = (id: string, rep: string) =>
  ({ id, tenantId: T, branchId: BR, name: id, assignedRepId: rep, status: "active" }) as Customer;
let n = 0;
const sale = (o: Partial<Sale>): Sale =>
  ({
    id: `s${++n}`,
    tenantId: T,
    branchId: BR,
    productId: "p1",
    quantity: 1,
    discountAmount: 0,
    isPromo: false,
    quantityFromRepStock: 0,
    quantityReturned: 0,
    saleDate: TODAY,
    createdAt: `${TODAY}T09:0${n}:00Z`,
    status: "completed",
    deliveredAt: `${TODAY}T11:00:00Z`,
    ...o,
  }) as Sale;
const paid = (id: string, o: Partial<CustomerPayment>): CustomerPayment =>
  ({
    id,
    tenantId: T,
    branchId: BR,
    managerId: MGR.id,
    method: "cash",
    receivedBy: ACC.id,
    paymentDate: TODAY,
    status: "confirmed",
    confirmedBy: ACC.id,
    confirmedAt: `${TODAY}T15:00:00Z`,
    submittedAt: `${TODAY}T15:00:00Z`,
    createdAt: `${TODAY}T15:00:00Z`,
    updatedAt: `${TODAY}T15:00:00Z`,
    ...o,
  }) as CustomerPayment;

const build = (payments: CustomerPayment[]) =>
  ({
    tenant: { id: T, referenceDate: TODAY },
    users: [ACC, MGR, R1, R2],
    branches: [{ id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" }],
    customers: [cust("C1", R1.id), cust("C2", R2.id)],
    sales: [
      sale({ orderId: "O1", customerId: "C1", salesRepId: R1.id, unitPrice: 50000 }),
      sale({ orderId: "O2", customerId: "C1", salesRepId: R1.id, unitPrice: 20000 }),
      sale({ orderId: "O3", customerId: "C2", salesRepId: R2.id, unitPrice: 30000 }),
      // On the way: not owed yet.
      sale({
        orderId: "O4",
        customerId: "C2",
        salesRepId: R2.id,
        unitPrice: 9000,
        awaitingDelivery: true,
        deliveredAt: undefined,
      }),
    ],
    customerPayments: payments,
    payments: [],
    remittances: [],
    targets: [],
  }) as unknown as Db;

describe("owed on delivered orders", () => {
  test("before any payment: every delivered order, by its rep", () => {
    const db = build([]);
    expect(getOwedOnDeliveries(db)).toEqual({ total: 100000, count: 3 });
    expect(getOwedOnDeliveries(db, { repId: R1.id })).toEqual({ total: 70000, count: 2 });
    expect(getOwedOnDeliveries(db, { repId: R2.id })).toEqual({ total: 30000, count: 1 });
    expect(getDeliveredPending(db, getScopeForUser(ACC), TODAY).map((r) => r.state)).toEqual([
      "awaiting_payment",
      "awaiting_payment",
      "awaiting_payment",
    ]);
  });
  test("an instalment on the newer order comes off that order, not the oldest", () => {
    const db = build([paid("P1", { customerId: "C1", amount: 15000, orderId: "O2" })]);
    const orders = getCustomerOrders(db, "C1");
    expect(orders.find((o) => o.orderId === "O2")?.paid).toBe(15000);
    expect(orders.find((o) => o.orderId === "O1")?.paid).toBe(0);
    expect(getOwedOnDeliveries(db, { repId: R1.id })).toEqual({ total: 55000, count: 2 });
  });
  test("cash then transfer pays the order off; the rep owes nothing on it", () => {
    const db = build([
      paid("P1", { customerId: "C2", amount: 10000, orderId: "O3" }),
      paid("P2", {
        customerId: "C2",
        amount: 20000,
        orderId: "O3",
        method: "transfer",
        reference: "GTB-1",
      }),
    ]);
    expect(getOwedOnDeliveries(db, { repId: R2.id })).toEqual({ total: 0, count: 0 });
    expect(
      getDeliveredPending(db, getScopeForUser(ACC), TODAY).some((r) => r.orderId === "O3"),
    ).toBe(false);
  });
});

describe("recording an instalment", () => {
  const db = build([paid("P1", { customerId: "C1", amount: 15000, orderId: "O2" })]);
  const scope = getScopeForUser(ACC);
  const input = { customerId: "C1", method: "cash" as const, paymentDate: TODAY, note: "" };
  test("up to what is left on the order", () => {
    expect(
      validateReceivedPayment(db, scope, { ...input, amount: 5000, orderId: "O2" }),
    ).toBeNull();
    expect(
      validateReceivedPayment(db, scope, { ...input, amount: 5001, orderId: "O2" })?.amount,
    ).toContain("More than is left");
  });
  test("only this customer's delivered orders", () => {
    expect(
      validateReceivedPayment(db, scope, { ...input, amount: 100, orderId: "O3" })?.orderId,
    ).toBeTruthy();
    expect(
      validateReceivedPayment(db, scope, { ...input, customerId: "C2", amount: 100, orderId: "O4" })
        ?.orderId,
    ).toBeTruthy();
  });
  test("a rep cannot record it", () => {
    expect(
      validateReceivedPayment(db, getScopeForUser(R1), { ...input, amount: 100, orderId: "O1" })
        ?.form,
    ).toBeTruthy();
  });
});
