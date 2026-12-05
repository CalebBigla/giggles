import { describe, expect, test } from "bun:test";
import { DEMO_SWITCH_LIMIT, maySwitchDemoAccount, isDemoSwitchTarget, type DemoIdentity, type DemoOwnerMarker } from "../src/lib/demo-switch-policy";
import { signDemoMarker, verifyDemoMarker } from "../src/lib/demo-switch-marker.server";

const now = 1796481600000;
const ownerId = "11111111-1111-4111-8111-111111111111";
const tenantId = "22222222-2222-4222-8222-222222222222";
const demoId = "33333333-3333-4333-8333-333333333333";
const sessionId = "44444444-4444-4444-8444-444444444444";
const owner: DemoIdentity = { id: ownerId, tenantId, email: "owner@example.test", role: "owner", active: true, sessionId };
const demo: DemoIdentity = { id: demoId, tenantId, email: "tunde.rep@giggles.demo", role: "sales_rep", active: true, sessionId };
const marker: DemoOwnerMarker = { ownerId, tenantId, currentUserId: demoId, sessionId, expiresAt: now + 60000 };
// Test fixture only, not a runtime signing secret.
const testKey = "unit-test-fixture-only-not-a-runtime-signing-key";

describe("demo account switching boundaries", () => {
  test("the approved limit is 10 switches per owner", () => { expect(DEMO_SWITCH_LIMIT).toBe(10); });
  test("a real active owner can start without a marker", () => { expect(maySwitchDemoAccount(true, owner, null, now)).toBe(true); });
  test("normally signed-in staff cannot switch", () => { expect(maySwitchDemoAccount(true, demo, null, now)).toBe(false); });
  test("flag false denies both owner and marked demo sessions", () => {
    expect(maySwitchDemoAccount(false, owner, null, now)).toBe(false);
    expect(maySwitchDemoAccount(false, demo, marker, now)).toBe(false);
  });
  test("only the marked current real account and auth session can continue", () => {
    expect(maySwitchDemoAccount(true, demo, marker, now)).toBe(true);
    expect(maySwitchDemoAccount(true, { ...demo, id: ownerId }, marker, now)).toBe(false);
    expect(maySwitchDemoAccount(true, { ...demo, sessionId: ownerId }, marker, now)).toBe(false);
  });
  test("expired markers grant nothing", () => { expect(maySwitchDemoAccount(true, demo, { ...marker, expiresAt: now }, now)).toBe(false); });
  test("markers cannot cross tenants", () => { expect(maySwitchDemoAccount(true, demo, { ...marker, tenantId: ownerId }, now)).toBe(false); });
  test("inactive accounts grant nothing", () => { expect(maySwitchDemoAccount(true, { ...owner, active: false }, null, now)).toBe(false); });
  test("only the original owner or same-tenant named demo targets are allowed", () => {
    expect(isDemoSwitchTarget(owner, owner)).toBe(true);
    expect(isDemoSwitchTarget(owner, demo)).toBe(true);
    expect(isDemoSwitchTarget(owner, { ...demo, tenantId: ownerId })).toBe(false);
    expect(isDemoSwitchTarget(owner, { ...demo, email: "unlisted@giggles.demo" })).toBe(false);
    expect(isDemoSwitchTarget(owner, { ...demo, role: "owner" })).toBe(false);
    expect(isDemoSwitchTarget(owner, { ...owner, id: demoId })).toBe(false);
  });
  test("signed markers verify; altered and unsigned markers do not", async () => {
    const signed = await signDemoMarker(marker, testKey);
    expect(await verifyDemoMarker(signed, testKey)).toEqual(marker);
    const payload = signed.split(".")[0];
    expect(await verifyDemoMarker(`${payload}.invalid`, testKey)).toBeNull();
    expect(await verifyDemoMarker(JSON.stringify(marker), testKey)).toBeNull();
    expect(await verifyDemoMarker(signed, testKey + "wrong")).toBeNull();
  });
});