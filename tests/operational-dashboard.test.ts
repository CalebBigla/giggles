import { describe, expect, test } from "bun:test";
import type { CustomerPayment, Sale } from "../src/data/mock-db";
import type { Visit } from "../src/hooks/use-visits";
import { warehouseToday, visitsToday } from "../src/lib/operational-dashboard";

const day = "2026-12-05";
const sale = (overrides: Partial<Sale> = {}): Sale => ({
  id: "s1", tenantId: "tenant", code: "S1", branchId: "warehouse", salesRepId: "damaris", productId: "p1",
  quantity: 2, unitPrice: 12500, discountAmount: 0, isPromo: false, quantityFromRepStock: 0,
  quantityReturned: 0, saleDate: day, createdAt: `${day}T10:00:00Z`, status: "completed", ...overrides,
});
const payment = (overrides: Partial<CustomerPayment> = {}): CustomerPayment => ({
  id: "p1", tenantId: "tenant", customerId: "c1", branchId: "warehouse", managerId: "akin", amount: 12500,
  method: "cash", receivedBy: "damaris", paymentDate: day, status: "confirmed",
  submittedAt: `${day}T10:00:00Z`, createdAt: `${day}T10:00:00Z`, updatedAt: `${day}T10:00:00Z`, ...overrides,
});
const visit = (overrides: Partial<Visit> = {}): Visit => ({
  id: "v1", customerId: "c1", repId: "tunde", checkInAt: `${day}T10:00:00Z`, checkOutAt: `${day}T11:00:00Z`,
  lat: null, lng: null, accuracy: null, outcome: "no_order", note: null, ...overrides,
});

describe("operational dashboard additions", () => {
  test("warehouse sales today include only the storekeeper's own completed non-promo lines today", () => {
    const result = warehouseToday([sale(), sale({ salesRepId: "tunde" }), sale({ saleDate: "2026-12-04" }), sale({ status: "pending" }), sale({ isPromo: true })], [], "damaris", day);
    expect(result.sales).toHaveLength(1);
    expect(result.revenue).toBe(25000);
  });
  test("warehouse payments today exclude other users, other dates and declined payments", () => {
    const result = warehouseToday([], [payment(), payment({ receivedBy: "ngozi" }), payment({ paymentDate: "2026-12-04" }), payment({ status: "declined" })], "damaris", day);
    expect(result.payments).toHaveLength(1);
    expect(result.confirmed).toBe(12500);
  });
  test("unconfirmed warehouse payments are shown separately from confirmed money", () => {
    const result = warehouseToday([], [payment(), payment({ amount: 2000, status: "submitted" }), payment({ amount: 3500, status: "acknowledged" })], "damaris", day);
    expect(result.confirmed).toBe(12500);
    expect(result.awaiting).toBe(5500);
  });
  test("visits done counts this rep's check-outs, not open check-ins or another rep", () => {
    expect(visitsToday([visit(), visit({ checkOutAt: null }), visit({ repId: "ngozi" })], "tunde")).toEqual({ done: 1 });
  });
  test("no completed visits returns zero", () => {
    expect(visitsToday([visit({ checkOutAt: null })], "tunde")).toEqual({ done: 0 });
    expect(visitsToday([], "tunde")).toEqual({ done: 0 });
  });
  test("no warehouse activity produces an empty result, not fabricated demo figures", () => {
    expect(warehouseToday([], [], "damaris", day)).toEqual({ sales: [], payments: [], revenue: 0, confirmed: 0, awaiting: 0 });
  });
});