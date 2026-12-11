import { describe, expect, test } from "bun:test";
import {
  clockOffsetMinutes,
  formatDuration,
  formatTimer,
  ordersInVisit,
  suggestOutcome,
  visitFlags,
  visitMinutes,
  type VisitLike,
} from "@/lib/visits";

const visit = (over: Partial<VisitLike> = {}): VisitLike => ({
  customerId: "c1",
  repId: "r1",
  checkInAt: "2026-12-11T09:00:00Z",
  checkOutAt: "2026-12-11T09:25:30Z",
  autoClosed: false,
  checkInDeviceAt: "2026-12-11T09:00:00Z",
  checkInReceivedAt: "2026-12-11T09:00:02Z",
  ...over,
});

describe("visit durations", () => {
  test("minutes to check-out, or to now while open", () => {
    expect(visitMinutes(visit())).toBe(25);
    expect(visitMinutes(visit({ checkOutAt: null }), Date.parse("2026-12-11T10:10:00Z"))).toBe(70);
  });
  test("formats", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(12)).toBe("12m");
    expect(formatDuration(65)).toBe("1h 05m");
    expect(formatTimer(0)).toBe("0:00");
    expect(formatTimer(754)).toBe("12:34");
    expect(formatTimer(3909)).toBe("1:05:09");
  });
});

describe("visit flags (information, not penalties)", () => {
  test("under 3 minutes is short", () => {
    expect(visitFlags(visit({ checkOutAt: "2026-12-11T09:02:59Z" }))).toEqual(["short"]);
    expect(visitFlags(visit({ checkOutAt: "2026-12-11T09:03:00Z" }))).toEqual([]);
  });
  test("an open visit is not flagged yet", () => {
    expect(visitFlags(visit({ checkOutAt: null }))).toEqual([]);
  });
  test("left open and closed at end of day", () => {
    expect(visitFlags(visit({ autoClosed: true, checkOutAt: "2026-12-11T22:59:59Z" }))).toEqual([
      "auto_closed",
    ]);
  });
});

describe("device clock", () => {
  test("small gaps are ignored", () => {
    expect(clockOffsetMinutes(visit())).toBeNull();
  });
  test("a phone 12 minutes behind", () => {
    expect(clockOffsetMinutes(visit({ checkInDeviceAt: "2026-12-11T08:48:00Z" }))).toBe(-12);
  });
  test("no device time sent", () => {
    expect(clockOffsetMinutes(visit({ checkInDeviceAt: null }))).toBeNull();
  });
});

describe("orders raised inside a visit", () => {
  const orders = [
    { id: "in", customerId: "c1", repId: "r1", createdAt: "2026-12-11T09:10:00Z" },
    { id: "before", customerId: "c1", repId: "r1", createdAt: "2026-12-11T08:59:00Z" },
    { id: "after", customerId: "c1", repId: "r1", createdAt: "2026-12-11T09:30:00Z" },
    { id: "other-shop", customerId: "c2", repId: "r1", createdAt: "2026-12-11T09:10:00Z" },
    { id: "other-rep", customerId: "c1", repId: "r2", createdAt: "2026-12-11T09:10:00Z" },
  ];
  test("same rep, same shop, inside the time", () => {
    expect(ordersInVisit(orders, visit()).map((o) => o.id)).toEqual(["in"]);
  });
  test("an open visit runs to now", () => {
    const ids = ordersInVisit(
      orders,
      visit({ checkOutAt: null }),
      Date.parse("2026-12-11T10:00:00Z"),
    ).map((o) => o.id);
    expect(ids).toEqual(["in", "after"]);
  });
});

test("check-out starts on the likely outcome", () => {
  expect(suggestOutcome(1, false)).toBe("order_taken");
  expect(suggestOutcome(0, true)).toBe("cash_only");
  expect(suggestOutcome(0, false)).toBe("no_order");
});
