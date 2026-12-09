// Phase 1 (invite opens the onboarding form, migration 0062): the screens' side.
// The form link's hash must equal the database's hash_token(), and a form read from
// the database must say it came from an invite (email locked, server submit) and
// carry the invited role and branch for the Owner's approve dialog.
// Mirrors supabase/tests/pglite/phase1.test.cjs ("form:" checks).
import { describe, expect, mock, test } from "bun:test";

mock.module("@/lib/supabase", () => ({ supabase: {} }));
const { newLinkToken, sha256Hex } = await import("../src/lib/link-token");
const { transformOnboarding } = await import("../src/lib/type-adapters");
const { FEATURES } = await import("../src/lib/features");

describe("invite form link", () => {
  test("hash matches the database's hash_token (SHA-256 hex)", async () => {
    // hash_token('abc') = encode(sha256('abc'), 'hex')
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  test("links are long, random and URL-safe", () => {
    const a = newLinkToken();
    const b = newLinkToken();
    expect(a).toMatch(/^[0-9a-f]{40}$/);
    expect(a).not.toBe(b);
  });
  test("the onboarding module is on, so invites carry the form", () => {
    expect(FEATURES.onboarding).toBe(true);
  });
  test("the test-account switcher stays on during testing", () => {
    expect(FEATURES.demoRoleSwitcher).toBe(true);
  });
});

describe("invite form as read by the Owner", () => {
  const row = {
    id: "o1",
    tenant_id: "t1",
    user_id: null,
    employee_id: "FT-123456",
    job_title: "Sales representative",
    department: "Sales",
    start_date: "2026-12-09",
    status: "invited" as const,
    token_expires_at: "2026-12-16T00:00:00Z",
    token_revoked: false,
    used_at: null,
    step: 0,
    data: { firstName: "Kemi", email: "kemi@x.test" },
    correction_note: null,
    guarantor_status: "not_sent" as const,
    guarantor_token: null,
    guarantor_response: null,
    guarantor_decision: null,
    guarantor_decision_reason: null,
    guarantor_decided_at: null,
    created_at: "2026-12-09T00:00:00Z",
    submitted_at: null,
    activated_at: null,
  };
  test("a form from an invite is marked and suggests the invited role and branch", () => {
    const o = transformOnboarding({
      ...row,
      team_invite_id: "inv1",
      assigned_role: "sales_rep",
      assigned_branch_id: "br1",
    });
    expect(o.fromInvite).toBe(true);
    expect(o.assignedRole).toBe("sales_rep");
    expect(o.assignedBranchId).toBe("br1");
    expect(o.passwordSet).toBe(false); // the password is still chosen on the form
  });
  test("a hand-copied form link is unchanged", () => {
    const o = transformOnboarding(row);
    expect(o.fromInvite).toBeUndefined();
    expect(o.assignedRole).toBeUndefined();
  });
});
