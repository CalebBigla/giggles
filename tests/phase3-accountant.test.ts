// Phase 3a (Accountant role and money chain): the screens follow the database rules of
// migration 0063. Only the Accountant or the Owner confirms, declines or voids money;
// there is no manager step; the Accountant reads the whole business and writes
// nothing else. Mirrors supabase/tests/pglite/phase3.test.cjs.
import { describe, expect, mock, test } from "bun:test";
import type { Db, Payment, User } from "../src/data/mock-db";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { getScopeForUser } = await import("../src/lib/session");
const { getPaymentActions, getPaymentEntriesForScope } = await import("../src/lib/payment-calculations");
const { validateAcknowledgePayment, validateConfirmPayment, validateDeclinePayment, validateVoidPayment } =
  await import("../src/lib/validation");
const { landingFor } = await import("../src/lib/landing");
const { assignableRoles } = await import("../src/lib/team");
const { DEMO_ACCOUNTS } = await import("../src/lib/demo-switch-policy");
const { roleLabel } = await import("../src/lib/format");

const T = "t1",
  BR = "br1",
  BR2 = "br2";
const user = (id: string, role: User["role"], branchId: string | null = BR): User =>
  ({
    id,
    tenantId: T,
    role,
    status: "active",
    branchId: role === "owner" ? null : branchId,
    managerId: null,
    name: `${id} Person`,
    email: `${id}@x.test`,
  }) as unknown as User;
const OWNER = user("own1", "owner"),
  ACC = user("acc1", "accountant"),
  MGR = user("mgr1", "manager"),
  SK = user("sk1", "storekeeper"),
  REP = user("rep1", "sales_rep"),
  REP2 = user("rep2", "sales_rep", BR2);

const payIn = (id: string, status: Payment["status"], extra: Partial<Payment> = {}): Payment =>
  ({
    id,
    tenantId: T,
    branchId: BR,
    salesRepId: REP.id,
    managerId: MGR.id,
    period: "2026-12",
    paymentDate: "2026-12-08",
    cashAmount: 20000,
    transferAmount: 0,
    status,
    submittedAt: "2026-12-08T10:00:00Z",
    ...(status === "confirmed" ? { confirmedAt: "2026-12-08T11:00:00Z", confirmedBy: OWNER.id } : {}),
    ...extra,
  }) as unknown as Payment;
const CASH = payIn("PAY-1", "submitted");
const TRANSFER = payIn("PAY-2", "submitted", { cashAmount: 0, transferAmount: 50000, transferReference: "TRF1" });
const DONE = payIn("PAY-3", "confirmed");
const OTHER = payIn("PAY-4", "submitted", { branchId: BR2, salesRepId: REP2.id });

const db = {
  tenant: { id: T, referenceDate: "2026-12-08" },
  users: [OWNER, ACC, MGR, SK, REP, REP2],
  branches: [
    { id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" },
    { id: BR2, tenantId: T, managerId: null, status: "active", name: "Second" },
  ],
  payments: [CASH, TRANSFER, DONE, OTHER],
  customerPayments: [],
} as unknown as Db;
const scope = (u: User) => getScopeForUser(u);
const entry = (id: string) => getPaymentEntriesForScope(db, scope(OWNER)).find((e) => e.id === id)!;

describe("who confirms money", () => {
  test("the Accountant and the Owner confirm and decline any pending money, cash or transfer", () => {
    for (const u of [ACC, OWNER]) {
      for (const p of [CASH, TRANSFER]) {
        expect(getPaymentActions(scope(u), entry(p.id))).toEqual({
          acknowledge: false,
          confirm: true,
          decline: true,
          void: false,
        });
        expect(validateConfirmPayment(db, scope(u), p)).toBeNull();
        expect(validateDeclinePayment(db, scope(u), p, "Not received")).toBeNull();
      }
    }
  });
  test("the Accountant and the Owner void confirmed money, with a reason", () => {
    for (const u of [ACC, OWNER]) {
      expect(getPaymentActions(scope(u), entry(DONE.id)).void).toBe(true);
      expect(validateVoidPayment(db, scope(u), DONE, "Counted twice")).toBeNull();
      expect(validateVoidPayment(db, scope(u), DONE, " ")?.reason).toBeDefined();
      expect(validateVoidPayment(db, scope(u), CASH, "x")?.form).toContain("confirmed");
    }
  });
  test("managers, storekeepers and reps see no money buttons and are refused", () => {
    for (const u of [MGR, SK, REP]) {
      expect(getPaymentActions(scope(u), entry(CASH.id))).toEqual({
        acknowledge: false,
        confirm: false,
        decline: false,
        void: false,
      });
      expect(validateConfirmPayment(db, scope(u), CASH)?.form).toBe(
        "Only the accountant or the owner can confirm money",
      );
      expect(validateDeclinePayment(db, scope(u), TRANSFER, "x")?.form).toBeDefined();
      expect(validateVoidPayment(db, scope(u), DONE, "x")?.form).toBeDefined();
    }
  });
  test("there is no acknowledge step any more", () => {
    expect(scope(MGR).canAcknowledgePayments).toBe(false);
    expect(validateAcknowledgePayment(db, scope(MGR), TRANSFER, "TRF1", {})?.form).toContain(
      "straight to the accountant",
    );
  });
  test("confirming twice and declining confirmed money are refused", () => {
    expect(validateConfirmPayment(db, scope(ACC), DONE)?.form).toContain("pending");
    expect(validateDeclinePayment(db, scope(ACC), DONE, "x")?.form).toContain("pending");
  });
});

describe("what the Accountant sees and may do", () => {
  const s = scope(ACC);
  test("reads the whole business", () => {
    expect(s.branchIds).toBeNull();
    expect(getPaymentEntriesForScope(db, s).map((e) => e.id).sort()).toEqual(["PAY-1", "PAY-2", "PAY-3", "PAY-4"]);
    expect([s.canViewSales, s.canViewOrders, s.canViewCustomers, s.canViewReports, s.canViewInventoryAdmin]).toEqual([
      true, true, true, true, true,
    ]);
  });
  test("writes nothing but money decisions", () => {
    expect(s.canConfirmPayments).toBe(true);
    expect([
      s.canRecordSales,
      s.canRaiseOrders,
      s.canFulfilOrders,
      s.canManageStock,
      s.canManageProducts,
      s.canManageCustomers,
      s.canManageTeam,
      s.canManageTargets,
      s.canManageSettings,
      s.canReviewApprovals,
      s.canChangeOrderPrices,
      s.canSetCreditLimit,
      s.canSeeCost,
    ]).toEqual(Array(13).fill(false));
  });
  test("a manager still sees only their branch's pay-ins", () =>
    expect(getPaymentEntriesForScope(db, scope(MGR)).map((e) => e.id)).not.toContain("PAY-4"));
  test("lands on the Accountant home and is labelled", () => {
    expect(landingFor("accountant")).toBe("AccountantDashboard");
    expect(roleLabel.accountant).toBe("Accountant");
  });
});

describe("who may make an Accountant", () => {
  test("only the Owner can assign the role", () => {
    expect(assignableRoles(scope(OWNER))).toContain("accountant");
    expect(assignableRoles(scope(MGR))).not.toContain("accountant");
    expect(assignableRoles(scope(ACC))).toEqual([]);
  });
  test("switched-off Supervisor is not offered", () => expect(assignableRoles(scope(OWNER))).not.toContain("supervisor"));
  test("the demo switcher includes Nnaemaka, the Accountant", () =>
    expect(DEMO_ACCOUNTS.some((a) => a.role === "accountant" && a.email === "nnaemaka.accounts@giggles.demo")).toBe(true));
});
