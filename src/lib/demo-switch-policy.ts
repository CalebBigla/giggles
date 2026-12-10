export const DEMO_ACCOUNTS = [
  { email: "akin.manager@giggles.demo", label: "Manager · Akin", role: "manager" },
  { email: "damaris.store@giggles.demo", label: "Storekeeper · Damaris", role: "storekeeper" },
  { email: "tunde.rep@giggles.demo", label: "Rep · Tunde", role: "sales_rep" },
  { email: "ngozi.rep@giggles.demo", label: "Rep · Ngozi", role: "sales_rep" },
  { email: "ibrahim.rep@giggles.demo", label: "Rep · Ibrahim", role: "sales_rep" },
  { email: "nnaemaka.accounts@giggles.demo", label: "Accountant · Nnaemaka", role: "accountant" },
] as const;

export const DEMO_MARKER_LIFETIME_SECONDS = 4 * 60 * 60;
export const DEMO_SWITCH_LIMIT = 10;

export type DemoIdentity = { id: string; tenantId: string; email: string; role: string; active: boolean; sessionId: string };
export type DemoOwnerMarker = { ownerId: string; tenantId: string; currentUserId: string; sessionId: string; expiresAt: number };

/** Inputs here are verified server identities, never browser role preferences. */
export function maySwitchDemoAccount(enabled: boolean, caller: DemoIdentity, marker: DemoOwnerMarker | null, now: number): boolean {
  if (!enabled || !caller.active || !caller.sessionId) return false;
  if (caller.role === "owner") return true;
  return DEMO_ACCOUNTS.some((account) => account.email === caller.email.toLowerCase() && account.role === caller.role)
    && marker !== null && marker.expiresAt > now
    && marker.expiresAt <= now + DEMO_MARKER_LIFETIME_SECONDS * 1000
    && marker.currentUserId === caller.id && marker.sessionId === caller.sessionId
    && marker.tenantId === caller.tenantId && marker.ownerId !== caller.id;
}

export function isDemoSwitchTarget(owner: Pick<DemoIdentity, "id" | "tenantId">, target: DemoIdentity): boolean {
  return target.active && target.tenantId === owner.tenantId
    && (target.id === owner.id || DEMO_ACCOUNTS.some((account) => account.email === target.email.toLowerCase() && account.role === target.role));
}