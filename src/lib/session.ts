import { isEnabled } from "@/lib/features";
/**
 * Session + RBAC scope with Supabase Auth integration.
 * Use useAuth() from auth-context for real authentication state.
 * This file maintains backward compatibility for demo/development.
 */
import { useSyncExternalStore } from "react";
import type { Db, User } from "@/data/mock-db";
import { useAuth } from "@/contexts/auth-context";

// Legacy demo user switching (for development/testing only)
let currentUserId: string | null = null;
const listeners = new Set<() => void>();
export function setCurrentUserId(id: string | null) {
  currentUserId = id;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * @deprecated Use useAuth().user.id instead for production
 * This is kept for backward compatibility during migration
 */
export const useCurrentUserId = () => {
  const { user } = useAuth();
  const demoUserId = useSyncExternalStore(
    subscribe,
    () => currentUserId,
    () => currentUserId,
  );
  // A real Supabase profile always wins. The legacy ID exists only when the
  // explicitly selected demo auth flow sets it; there is no production default.
  return user?.id ?? demoUserId ?? "";
};

export type AccessScope = {
  user: User;
  /** null = every branch in the tenant */
  branchIds: string[] | null;
  /** set when the user may only see their own sales */
  repId?: string;
  canManageBranches: boolean;
  /** walk-in sales: the Owner (any branch) and a branch manager (own branch) */
  canRecordSales: boolean;
  canViewSales: boolean;
  /** add / adjust stock (storekeeper only) */
  canManageStock: boolean;
  /** raise customer orders from a customer's order book (sales reps) */
  canRaiseOrders: boolean;
  /** fulfil the branch's customer orders (storekeeper) */
  canFulfilOrders: boolean;
  /** branch module (owner + manager only) */
  canViewBranches: boolean;
  /** add products to the shared catalogue (storekeeper) */
  canManageProducts: boolean;
  /** full inventory interface: value, movements, thresholds (not sales reps) */
  canViewInventoryAdmin: boolean;
  /** open the full Targets module and set/edit rep targets (owner only) */
  canManageTargets: boolean;
  /** Team module: owner = whole org, manager = own branch staff */
  canManageTeam: boolean;
  /** Reports module (owner + manager, scoped by branchIds) */
  canViewReports: boolean;
  /** everyone; the audit selector limits rows (owner org, manager branch, others own) */
  canViewAuditLogs: boolean;
  /** owner: edit business + organization settings */
  canManageSettings: boolean;
  /** owner + manager: see business + organization details */
  canViewOrganizationSettings: boolean;
  /** review permission requests: manager = storekeeper stock additions + product deactivations in own branch; owner = everything incl. new team members */
  canReviewApprovals: boolean;
  /** deactivate products directly (owner + manager); storekeepers must request it */
  canDeactivateProducts: boolean;
  /** see customer orders: Owner all, manager and storekeeper their branch, rep their own */
  canViewOrders: boolean;
  /** retired in Phase 3 (no manager step); always false, kept so old callers compile */
  canAcknowledgePayments: boolean;
  /** confirm, decline or void money: the Accountant or the Owner (migration 0063) */
  canConfirmPayments: boolean;
  /** Customers module (sales rep, storekeeper, owner) */
  canViewCustomers: boolean;
  /** create/edit customers, raise customer orders, record customer payments (sales rep) */
  canManageCustomers: boolean;
  /** set a customer's credit limit (owner) */
  canSetCreditLimit: boolean;
  /** cost price and anything worked out from it, such as promo items at cost (owner only) */
  canSeeCost: boolean;
  /** set new prices on customer orders: Owner any branch, manager own branch */
  canChangeOrderPrices: boolean;
  /** move regular stock into promo stock: Owner any branch, manager own branch */
  canConvertToPromo: boolean;
};

const none = {
  canChangeOrderPrices: false,
  canConvertToPromo: false,
  canManageStock: false,
  canRaiseOrders: false,
  canFulfilOrders: false,
  canViewBranches: false,
  canManageProducts: false,
  canViewInventoryAdmin: true,
  canManageTargets: false,
  canManageTeam: false,
  canViewReports: false,
};
/** 
 * Singleton auth user reference - set by AuthProvider on login.
 * Allows getAccessScope() to work even when db.users is empty (post-migration).
 */
let _authUser: User | null = null;
export function setAuthUserRef(user: User | null) {
  _authUser = user;
}

export function getAccessScope(db: Db, userId: string): AccessScope {
  // Use the signed-in profile when db.users does not hold the user yet.
  const user = db.users.find((x) => x.id === userId)
    ?? (_authUser?.id === userId ? _authUser : null);
  return getScopeForUser(user, userId);
}

/** Access scope from a profile alone (the shell and role gates need nothing else). */
export function getScopeForUser(user: User | null, userId: string = user?.id ?? ""): AccessScope {
  const raw = baseScope(user, userId);
  // Switched-off modules (src/lib/features.ts) hide their actions everywhere.
  const s = {
    ...raw,
    canConvertToPromo: raw.canConvertToPromo && isEnabled("promo"),
    canViewBranches: raw.canViewBranches && isEnabled("multiBranch"),
  };

  // Do not let the convenience flags below restore permissions for a missing,
  // pending, or inactive profile. This includes flags derived from the
  // placeholder role used to satisfy the legacy AccessScope type.
  if (s.user.status !== "active") {
    return {
      ...s,
      canViewInventoryAdmin: false,
      canViewAuditLogs: false,
      canManageSettings: false,
      canViewOrganizationSettings: false,
      canReviewApprovals: false,
      canDeactivateProducts: false,
      canViewOrders: false,
      canAcknowledgePayments: false,
      canConfirmPayments: false,
      canViewCustomers: false,
      canManageCustomers: false,
      canSetCreditLimit: false,
      canSeeCost: false,
    };
  }

  const r = s.user.role;
  return {
    ...s,
    canViewAuditLogs: true,
    canManageSettings: r === "owner",
    canViewOrganizationSettings: r === "owner" || r === "manager" || r === "accountant",
    canReviewApprovals: r === "owner" || r === "manager",
    canDeactivateProducts: r === "owner" || r === "manager",
    canViewOrders: r !== "supervisor",
    canAcknowledgePayments: false,
    canConfirmPayments: r === "owner" || r === "accountant",
    // Managers read their branch's customers, the Accountant the whole business (read-only).
    canViewCustomers: r === "sales_rep" || r === "storekeeper" || r === "owner" || r === "manager" || r === "accountant",
    canManageCustomers: r === "sales_rep" || r === "storekeeper",
    canSetCreditLimit: r === "owner",
    canSeeCost: r === "owner",
  };
}
type Extra =
  | "canViewAuditLogs"
  | "canManageSettings"
  | "canViewOrganizationSettings"
  | "canReviewApprovals"
  | "canDeactivateProducts"
  | "canViewOrders"
  | "canAcknowledgePayments"
  | "canConfirmPayments"
  | "canViewCustomers"
  | "canManageCustomers"
  | "canSetCreditLimit"
  | "canSeeCost";
function baseScope(user: User | null, userId: string): Omit<AccessScope, Extra> {

  // If no user found through normal channels, return zero-permission scope to deny access
  // This should not happen in production with proper authentication
  if (!user) {
    return {
      user: {
        id: userId,
        role: "sales_rep",
        tenantId: "",
        branchId: null,
        name: "User",
        firstName: "User",
        lastName: "",
        email: "",
        status: "inactive",
        joinedAt: "",
        managerId: null,
        createdAt: ""
      },
      branchIds: [],
      canManageBranches: false,
      canRecordSales: false,
      canViewSales: false,
      ...none,
      canViewInventoryAdmin: false,
    };
  }

  // Non-active users (pending/rejected/suspended/inactive) get a zero-permission scope
  // so every RoleGate denies them before they ever reach data-fetching hooks.
  // The auth-context already signs them out on load; this is a second line of defense.
  if (user.status !== "active") {
    return {
      user,
      branchIds: [],
      canManageBranches: false,
      canRecordSales: false,
      canViewSales: false,
      ...none,
      canViewInventoryAdmin: false,
    };
  }
  const own = user.branchId ? [user.branchId] : [];
  switch (user.role) {
    case "owner":
      return {
        user,
        branchIds: null,
        canManageBranches: true,
        canRecordSales: true,
        canViewSales: true,
        ...none,
        // Owner and storekeeper both replenish and adjust the central stock.
        canManageStock: true,
        canViewBranches: true,
        canManageProducts: true,
        canManageTargets: true,
        canManageTeam: true,
        canViewReports: true,
        canChangeOrderPrices: true,
        canConvertToPromo: true,
      };
    // Managers supervise and record walk-in sales for their branch; no catalogue additions, no Branches module.
    case "manager":
      return {
        user,
        branchIds: own,
        canManageBranches: false,
        canRecordSales: true,
        canViewSales: true,
        ...none,
        canViewBranches: false,
        canManageProducts: false,
        canManageTargets: false,
        canManageTeam: true,
        canViewReports: true,
        canChangeOrderPrices: true,
        canConvertToPromo: true,
      };
    case "storekeeper":
      return {
        user,
        branchIds: own,
        canManageBranches: false,
        canRecordSales: false,
        canViewSales: false,
        canManageStock: true,
        canRaiseOrders: false,
        canFulfilOrders: true,
        canViewBranches: false,
        canManageProducts: true,
        canViewInventoryAdmin: true,
        canManageTargets: false,
        canManageTeam: false,
        canViewReports: false,
        canChangeOrderPrices: false,
        canConvertToPromo: false,
      };
    // Reads nothing directly; asks the Owner for each report (report_requests).
    case "supervisor":
      return {
        user,
        branchIds: own,
        canManageBranches: false,
        canRecordSales: false,
        canViewSales: false,
        ...none,
        canViewInventoryAdmin: false,
      };
    // Reads the whole business; writes only through the money RPCs (confirm, decline, void).
    case "accountant":
      return {
        user,
        branchIds: null,
        canManageBranches: false,
        canRecordSales: false,
        canViewSales: true,
        ...none,
        canViewInventoryAdmin: true,
        canViewReports: true,
      };
    case "sales_rep":
      return {
        user,
        branchIds: own,
        repId: user.id,
        canManageBranches: false,
        // Reps sell through customer orders; walk-ins are the Owner's and managers'.
        canRecordSales: false,
        canViewSales: true,
        ...none,
        canRaiseOrders: true,
        canViewInventoryAdmin: false,
      };
  }
}
export const canSeeBranch = (scope: AccessScope, branchId: string) =>
  !scope.branchIds || scope.branchIds.includes(branchId);
