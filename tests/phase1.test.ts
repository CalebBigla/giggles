import { describe, expect, test } from "bun:test";
import { landingFor } from "../src/lib/landing";
import { FEATURES } from "../src/lib/features";
import {
  LEGACY_STORAGE_KEYS,
  MIGRATE_STORAGE_SNIPPET,
  STORAGE_KEYS,
  migrateLegacyStorage,
} from "../src/lib/storage-keys";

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

describe("owner landing", () => {
  test("owner dashboard is switched off", () => {
    expect(FEATURES.ownerDashboard).toBe(false);
  });
  test("flag off: owner lands on the manager dashboard", () => {
    expect(landingFor("owner", { ownerDashboard: false })).toBe("ManagerDashboard");
  });
  test("flag on: owner lands on the owner dashboard", () => {
    expect(landingFor("owner", { ownerDashboard: true })).toBe("OwnerDashboard");
  });
  test("other roles are unchanged by the flag", () => {
    for (const ownerDashboard of [true, false]) {
      expect(landingFor("manager", { ownerDashboard })).toBe("ManagerDashboard");
      expect(landingFor("storekeeper", { ownerDashboard })).toBe("StorekeeperDashboard");
      expect(landingFor("sales_rep", { ownerDashboard })).toBe("RepDashboard");
      expect(landingFor("supervisor", { ownerDashboard })).toBe("SupervisorReports");
    }
  });
});

describe("browser storage keys renamed to giggles-*", () => {
  test("no new key keeps the template name", () => {
    for (const k of Object.values(STORAGE_KEYS)) expect(k.startsWith("giggles-")).toBe(true);
  });

  test("old values move to the new keys and the old keys are removed", () => {
    const s = new MemoryStorage();
    s.setItem("friscontech-theme", "dark");
    s.setItem("friscontech-sidebar-collapsed", "true");
    s.setItem("friscontech-invoice-account", '{"accountNumber":"0123456789"}');
    migrateLegacyStorage(s);
    expect(s.getItem(STORAGE_KEYS.theme)).toBe("dark");
    expect(s.getItem(STORAGE_KEYS.sidebarCollapsed)).toBe("true");
    expect(s.getItem(STORAGE_KEYS.invoiceAccount)).toBe('{"accountNumber":"0123456789"}');
    for (const old of Object.keys(LEGACY_STORAGE_KEYS)) expect(s.getItem(old)).toBeNull();
  });

  test("a value already under the new key is kept", () => {
    const s = new MemoryStorage();
    s.setItem("friscontech-theme", "dark");
    s.setItem(STORAGE_KEYS.theme, "light");
    migrateLegacyStorage(s);
    expect(s.getItem(STORAGE_KEYS.theme)).toBe("light");
  });

  test("running it again changes nothing", () => {
    const s = new MemoryStorage();
    s.setItem("friscontech-theme", "dark");
    migrateLegacyStorage(s);
    migrateLegacyStorage(s);
    expect([...s.data.entries()]).toEqual([[STORAGE_KEYS.theme, "dark"]]);
  });

  test("other keys, such as the sign-in session, are untouched", () => {
    const s = new MemoryStorage();
    s.setItem("sb-project-auth-token", "session");
    migrateLegacyStorage(s);
    expect(s.getItem("sb-project-auth-token")).toBe("session");
  });

  test("the inline boot-script version does the same", () => {
    const localStorage = new MemoryStorage();
    localStorage.setItem("friscontech-theme", "dark");
    localStorage.setItem("friscontech-sidebar-collapsed", "true");
    new Function("localStorage", MIGRATE_STORAGE_SNIPPET)(localStorage);
    expect(localStorage.getItem(STORAGE_KEYS.theme)).toBe("dark");
    expect(localStorage.getItem(STORAGE_KEYS.sidebarCollapsed)).toBe("true");
    expect(localStorage.getItem("friscontech-theme")).toBeNull();
  });
});
