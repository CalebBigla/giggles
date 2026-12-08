// Phase 1 (owner confirms staff): the screens follow the database rules of migration
// 0061. A manager invites and onboards; the Owner confirms the account in Approvals;
// only the Owner switches an account on. Mirrors supabase/tests/pglite/phase1.test.cjs.
import { describe, expect, mock, test } from "bun:test";
import type { ApprovalRequest, Db, User } from "../src/data/mock-db";

// The rules are pure; stub the modules that would open a Supabase connection.
mock.module("@/lib/supabase", () => ({ supabase: {} }));
mock.module("@/contexts/auth-context", () => ({ useAuth: () => ({}) }));
const { canSwitchOn, userStatusLabel } = await import("../src/lib/team");
const { describeApproval, isStaffSignup } = await import("../src/lib/approvals");
const { getScopeForUser } = await import("../src/lib/session");
const { validateApproveRequests, validateMemberStatus, validateTeamMemberUpdate } =
  await import("../src/lib/validation");

const T = "t1",
  BR = "br1";
const user = (
  id: string,
  role: User["role"],
  status: User["status"] = "active",
  extra: Partial<User> = {},
): User =>
  ({
    id,
    tenantId: T,
    role,
    status,
    branchId: role === "owner" ? null : BR,
    managerId: role === "sales_rep" || role === "storekeeper" ? "mgr1" : null,
    name: `${id} Person`,
    email: `${id}@x.test`,
    ...extra,
  }) as unknown as User;
const OWNER = user("own1", "owner"),
  MGR = user("mgr1", "manager"),
  REP = user("rep1", "sales_rep"),
  OFF = user("rep2", "sales_rep", "inactive"),
  WAITING = user("rep3", "sales_rep", "pending");

const signup: ApprovalRequest = {
  id: "apr1",
  tenantId: T,
  type: "team_member",
  status: "pending",
  branchId: BR,
  requestedBy: MGR.id,
  requestedAt: "2026-12-08T09:00:00Z",
  member: {
    name: "rep3 Person",
    email: "rep3@x.test",
    role: "sales_rep",
    branchId: BR,
    userId: WAITING.id,
  },
} as unknown as ApprovalRequest;
const oldRequest = {
  ...signup,
  id: "apr2",
  member: { name: "New", email: "new@x.test", role: "sales_rep", branchId: BR },
} as ApprovalRequest;

const db = {
  tenant: { id: T, referenceDate: "2026-12-08" },
  users: [OWNER, MGR, REP, OFF, WAITING],
  branches: [{ id: BR, tenantId: T, managerId: MGR.id, status: "active", name: "Main" }],
  approvals: [signup, oldRequest],
  products: [],
} as unknown as Db;
const scope = (u: User) => getScopeForUser(u);
const edit = (m: User, status: User["status"]) => ({
  name: m.name,
  email: m.email,
  role: m.role,
  branchId: BR,
  status,
});

describe("switching accounts on and off", () => {
  test("only the Owner can switch an account on", () => {
    expect(canSwitchOn(scope(OWNER), OFF)).toBe(true);
    expect(canSwitchOn(scope(MGR), OFF)).toBe(false);
    expect(validateMemberStatus(scope(MGR), OFF)?.form).toBe(
      "Only the Owner can activate an account.",
    );
    expect(validateMemberStatus(scope(OWNER), OFF)).toBeNull();
  });
  test("a manager can still switch an account off", () =>
    expect(validateMemberStatus(scope(MGR), REP)).toBeNull());
  test("the edit form refuses a manager setting an account to Active", () => {
    expect(validateTeamMemberUpdate(db, scope(MGR), OFF, edit(OFF, "active"))?.status).toBe(
      "Only the Owner can activate an account.",
    );
    expect(validateTeamMemberUpdate(db, scope(MGR), REP, edit(REP, "active"))).toBeNull();
    expect(validateTeamMemberUpdate(db, scope(OWNER), OFF, edit(OFF, "active"))).toBeNull();
  });
  test("a waiting account is not switched from the team page", () => {
    expect(validateMemberStatus(scope(OWNER), WAITING)).not.toBeNull();
    expect(validateMemberStatus(scope(MGR), WAITING)).not.toBeNull();
  });
});

describe("confirming a manager's invitee in Approvals", () => {
  test("a sign-up is recognised and labelled", () => {
    expect(isStaffSignup(signup)).toBe(true);
    expect(isStaffSignup(oldRequest)).toBe(false);
    expect(describeApproval(db, signup).detail).toContain("waiting for you to confirm");
    expect(userStatusLabel.pending).toBe("Waiting for Owner");
  });
  test("the Owner can confirm while the account still waits", () =>
    expect(validateApproveRequests(db, OWNER.id, [signup])).toBeNull());
  test("the manager cannot confirm", () =>
    expect(validateApproveRequests(db, MGR.id, [signup])).not.toBeNull());
  test("refused once the account is no longer waiting", () => {
    const done = {
      ...db,
      users: [OWNER, MGR, REP, OFF, { ...WAITING, status: "active" }],
    } as unknown as Db;
    expect(validateApproveRequests(done, OWNER.id, [signup])?.form).toContain("no longer waiting");
  });
});
