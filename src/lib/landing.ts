import { FEATURES } from "@/lib/features";
import type { Role } from "@/data/mock-db";

export type LandingDashboard =
  | "OwnerDashboard"
  | "ManagerDashboard"
  | "StorekeeperDashboard"
  | "RepDashboard"
  | "SupervisorReports"
  | "AccountantDashboard";

/**
 * Which dashboard a role lands on. While `ownerDashboard` is off the Owner lands on the
 * Manager dashboard; only the landing changes, never the Owner's permissions.
 */
export function landingFor(
  role: Role,
  flags: { ownerDashboard: boolean } = FEATURES,
): LandingDashboard | null {
  switch (role) {
    case "owner":
      return flags.ownerDashboard ? "OwnerDashboard" : "ManagerDashboard";
    case "manager":
      return "ManagerDashboard";
    case "storekeeper":
      return "StorekeeperDashboard";
    case "sales_rep":
      return "RepDashboard";
    case "supervisor":
      return "SupervisorReports";
    case "accountant":
      return "AccountantDashboard";
    default:
      return null;
  }
}
