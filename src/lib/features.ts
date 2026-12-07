/**
 * Giggles ERP module switches. A module that is off is hidden from navigation,
 * dashboards, actions and role options, and its pages redirect or 404. Its code,
 * data and server functions stay in place: set the flag to true to bring it back.
 * Flags only hide UI; the database still decides who may do what.
 */
export const FEATURES = {
  supervisor: false,
  onboarding: false,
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
  /** TEST PHASE ONLY: MUST be false before go-live. Also gates all switch server functions. */
  demoRoleSwitcher: true,
} as const;

export type Feature = keyof typeof FEATURES;

export function isEnabled(flag: Feature): boolean {
  return FEATURES[flag];
}
