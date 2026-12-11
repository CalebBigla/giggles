/**
 * Visit rules shared by the rep's visit screen, the open-visit bar and the manager's
 * Visits page (brief Phase 4.1 / 7): durations, the two flags (very short, left open
 * and closed at the end of the day), the device clock offset, and the orders raised
 * inside a visit. Flags are information, not penalties.
 */
import type { VisitOutcome } from "@/lib/rpc";

export type VisitLike = {
  customerId: string;
  repId: string;
  checkInAt: string;
  checkOutAt: string | null;
  autoClosed: boolean;
  checkInDeviceAt: string | null;
  checkInReceivedAt: string | null;
};

export const SHORT_VISIT_MINUTES = 3;
/** A device clock more than this far from the server's is worth showing. */
export const CLOCK_DRIFT_MINUTES = 5;

export const outcomeLabel: Record<VisitOutcome, string> = {
  order_taken: "Order taken",
  no_order: "No order",
  cash_only: "Cash only",
  follow_up: "Follow-up",
};
export const outcomeTone: Record<VisitOutcome, string> = {
  order_taken: "status-success",
  no_order: "status-muted",
  cash_only: "status-brand",
  follow_up: "status-warning",
};
/** The order the rep picks from at check-out. Follow-up stays for older visits. */
export const CHECKOUT_OUTCOMES: VisitOutcome[] = [
  "order_taken",
  "no_order",
  "cash_only",
  "follow_up",
];

/** Whole seconds between two times, never negative. */
export function secondsBetween(from: string, to: string | number): number {
  const end = typeof to === "number" ? to : Date.parse(to);
  return Math.max(0, Math.floor((end - Date.parse(from)) / 1000));
}

/** Minutes in the visit: to check-out, or to now while it is open. */
export function visitMinutes(
  v: Pick<VisitLike, "checkInAt" | "checkOutAt">,
  now: number = Date.now(),
): number {
  return Math.floor(secondsBetween(v.checkInAt, v.checkOutAt ?? now) / 60);
}

/** 1h 05m, 12m, or 0m. */
export function formatDuration(minutes: number): string {
  if (minutes >= 60)
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${minutes}m`;
}

/** The live timer: 1:05:09 or 12:04. */
export function formatTimer(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export type VisitFlag = "short" | "auto_closed";

export function visitFlags(v: VisitLike): VisitFlag[] {
  const flags: VisitFlag[] = [];
  if (v.autoClosed) flags.push("auto_closed");
  else if (v.checkOutAt && secondsBetween(v.checkInAt, v.checkOutAt) < SHORT_VISIT_MINUTES * 60)
    flags.push("short");
  return flags;
}
export const flagLabel: Record<VisitFlag, string> = {
  short: `Under ${SHORT_VISIT_MINUTES} min`,
  auto_closed: "Left open · closed at end of day",
};

/**
 * Device clock minus server clock at check-in, in whole minutes (negative = behind).
 * Null when the device time was not sent or the gap is too small to matter.
 */
export function clockOffsetMinutes(
  v: Pick<VisitLike, "checkInDeviceAt" | "checkInReceivedAt">,
): number | null {
  if (!v.checkInDeviceAt || !v.checkInReceivedAt) return null;
  const m = Math.round((Date.parse(v.checkInDeviceAt) - Date.parse(v.checkInReceivedAt)) / 60000);
  return Math.abs(m) >= CLOCK_DRIFT_MINUTES ? m : null;
}

type OrderLike = { customerId: string; repId: string; createdAt: string };
/**
 * Orders raised inside a visit: the database only accepts an order inside the rep's
 * open visit at that customer, so the rep, the customer and the time window place it.
 */
export function ordersInVisit<O extends OrderLike>(
  orders: O[],
  v: VisitLike,
  now: number = Date.now(),
): O[] {
  const from = Date.parse(v.checkInAt);
  const to = v.checkOutAt ? Date.parse(v.checkOutAt) : now;
  return orders.filter((o) => {
    const at = Date.parse(o.createdAt);
    return (
      o.repId === v.repId && o.customerId === v.customerId && at >= from - 1000 && at <= to + 1000
    );
  });
}

/** The outcome to start the check-out form on. */
export function suggestOutcome(ordersRaised: number, cashCollected: boolean): VisitOutcome {
  if (ordersRaised > 0) return "order_taken";
  return cashCollected ? "cash_only" : "no_order";
}
