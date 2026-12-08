import { afterEach, describe, expect, test } from "bun:test";
import {
  RECOVERY_ALLOWED_PATHS,
  clearRecoveryPending,
  isRecoveryPending,
  isRecoveryUrl,
  markRecoveryPending,
  noticeRecoveryLink,
} from "../src/lib/password-recovery";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

const g = globalThis as unknown as { window?: unknown };
function fakeWindow(search: string, hash: string) {
  g.window = { localStorage: new MemoryStorage(), location: { search, hash } };
}
afterEach(() => {
  delete g.window;
});

describe("recognising a password-reset link", () => {
  test("implicit flow: the session comes back in the hash with type=recovery", () => {
    expect(isRecoveryUrl("", "#access_token=x&refresh_token=y&type=recovery")).toBe(true);
  });
  test("type=recovery in the query string", () => {
    expect(isRecoveryUrl("?type=recovery&code=abc", "")).toBe(true);
  });
  test("a normal magic-link or sign-up return is not a reset", () => {
    expect(isRecoveryUrl("", "#access_token=x&type=magiclink")).toBe(false);
    expect(isRecoveryUrl("", "#access_token=x&type=signup")).toBe(false);
    expect(isRecoveryUrl("", "")).toBe(false);
  });
  test("an expired link (error, no type) is not treated as an open reset", () => {
    expect(isRecoveryUrl("", "#error=access_denied&error_code=otp_expired")).toBe(false);
  });
});

describe("the reset flag", () => {
  test("a reset link opened on ANY page sets the flag", () => {
    fakeWindow("", "#access_token=x&type=recovery");
    expect(isRecoveryPending()).toBe(false);
    noticeRecoveryLink();
    expect(isRecoveryPending()).toBe(true);
  });
  test("an ordinary page load does not set it", () => {
    fakeWindow("", "");
    noticeRecoveryLink();
    expect(isRecoveryPending()).toBe(false);
  });
  test("saving a new password, signing in or signing out clears it", () => {
    fakeWindow("", "");
    markRecoveryPending();
    expect(isRecoveryPending()).toBe(true);
    clearRecoveryPending();
    expect(isRecoveryPending()).toBe(false);
  });
  test("on the server (no window) nothing breaks", () => {
    expect(isRecoveryPending()).toBe(false);
    noticeRecoveryLink();
    markRecoveryPending();
  });
  test("during a reset only the reset, forgot-password and sign-in pages are open", () => {
    expect(RECOVERY_ALLOWED_PATHS).toEqual(["/reset-password", "/forgot-password", "/login"]);
    expect(RECOVERY_ALLOWED_PATHS.includes("/")).toBe(false);
  });
});
