/**
 * Giggles ERP module switches. A module that is off is hidden from navigation,
 * dashboards, actions and role options, and its pages redirect or 404. Its code,
 * data and server functions stay in place: set the flag to true to bring it back.
 * Flags only hide UI; the database still decides who may do what.
 */
export const FEATURES = {
  supervisor: false,
  onboarding: true,
  exchanges: false,
  promo: false,
  multiBranch: false,
  /** The original reports screen (summary, targets, team). Off: Reports shows the Sales and Product reports. */
  legacyReports: false,
  /**
   * The Owner's own dashboard (owner-overview.tsx, PARKED). Off: the Owner lands on the
   * Manager dashboard with every owner permission, page and approval unchanged.
   */
  ownerDashboard: false,
  /**
   * Managers remitting to the Owner (Phase 3: switched off). Money now goes straight
   * from reps and storekeepers to the Accountant. Off: managers no longer see
   * Remittance; the Owner still sees Manager remittances while any are open, to
   * clear them.
   */
  managerRemittances: false,
  /**
   * Phase 3c: a rep's target counts confirmed sales (money the Accountant confirmed),
   * not goods supplied. Off: targets go back to goods supplied, the old calculation,
   * for comparison. Branch targets are unchanged either way.
   */
  confirmedSalesTargets: true,
  /**
   * Every "Sales" figure (Sales page, dashboards, reports, team pages) is confirmed
   * sales: money the Accountant confirmed. Goods delivered show as "Supplied". Off:
   * those screens go back to counting goods supplied as sales.
   */
  salesAreConfirmed: true,
  /**
   * Money desk panels (Phase 3d), switched off to keep the desk clean: the Exceptions
   * list and Unallocated transfers (record, match or void money with no clear customer).
   */
  deskExceptions: false,
  deskUnallocated: false,
  /**
   * Reps recording the cash they collect, then remitting it (0066). Off since 11 Dec 2026:
   * every delivered order is pending payment, the rep hands cash to the Accountant, and
   * she records it against the order (migration 0070). Reps see what they owe on their
   * deliveries instead of "Cash with you". On: the rep's record-cash and remit buttons return.
   */
  repRecordsCash: false,
  /** TEST PHASE ONLY: MUST be false before go-live. Also gates all switch server functions. */
  demoRoleSwitcher: true,
} as const;

export type Feature = keyof typeof FEATURES;

export function isEnabled(flag: Feature): boolean {
  return FEATURES[flag];
}

/**
 * Show branch names, labels and columns? Off while multi-branch is off: the business
 * then has one warehouse, and "branch" means nothing to the people using it.
 */
export function showBranches(): boolean {
  return FEATURES.multiBranch;
}

/**
 * Show a branch picker? With multi-branch off it is hidden when there is exactly one
 * branch (it is chosen for you); it still shows if there is a real choice to make.
 */
export function needsBranchPicker(branchCount: number): boolean {
  return FEATURES.multiBranch || branchCount > 1;
}
