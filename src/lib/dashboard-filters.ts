/**
 * The global filter bar (Overview and Reports): period, product, category, channel.
 * Lives in the URL so a filtered view can be shared and survives a refresh.
 */
import type { CustomerChannel, ReportFilterArgs } from "@/lib/rpc";

export type PeriodPreset = "today" | "7d" | "30d" | "month" | "custom";
export type GlobalFilters = {
  period: PeriodPreset;
  from?: string;
  to?: string;
  product?: string;
  category?: string;
  channel?: CustomerChannel;
};

const PRESETS: PeriodPreset[] = ["today", "7d", "30d", "month", "custom"];
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Raw search params → filters; anything unknown falls back to "this month", all products, all channels. */
export function parseGlobalFilters(search: Record<string, unknown>): GlobalFilters {
  const period = PRESETS.includes(search["period"] as PeriodPreset) ? (search["period"] as PeriodPreset) : "month";
  const out: GlobalFilters = { period };
  if (period === "custom" && isDate(search["from"]) && isDate(search["to"])) { out.from = search["from"]; out.to = search["to"]; }
  if (typeof search["product"] === "string" && search["product"]) out.product = search["product"];
  if (typeof search["category"] === "string" && search["category"]) out.category = search["category"];
  if (search["channel"] === "modern_trade" || search["channel"] === "general_trade") out.channel = search["channel"];
  return out;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;

/** Inclusive date range for the period, ending today (business date). */
export function filterRange(f: GlobalFilters, today: string): { from: string; to: string } {
  switch (f.period) {
    case "today": return { from: today, to: today };
    case "7d": return { from: addDays(today, -6), to: today };
    case "30d": return { from: addDays(today, -29), to: today };
    case "custom": if (f.from && f.to) return f.from <= f.to ? { from: f.from, to: f.to } : { from: f.to, to: f.from };
    // falls through to this month when the custom dates are missing
    case "month": default: return { from: `${today.slice(0, 7)}-01`, to: today };
  }
}

/** The same number of days immediately before the range, for "vs previous period". */
export function previousRange(r: { from: string; to: string }) {
  const len = daysBetween(r.from, r.to);
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

export function toReportArgs(f: GlobalFilters, r: { from: string; to: string }): ReportFilterArgs {
  return { p_from: r.from, p_to: r.to, p_product_id: f.product ?? null, p_category: f.category ?? null, p_channel: f.channel ?? null };
}

export const periodLabel: Record<PeriodPreset, string> = {
  today: "Today", "7d": "7 days", "30d": "30 days", month: "This month", custom: "Custom",
};

/** URL shape (every key optional so plain links to the page still work). */
export type GlobalSearch = Partial<GlobalFilters>;
export function validateGlobalSearch(search: Record<string, unknown>): GlobalSearch {
  const f = parseGlobalFilters(search);
  const out: GlobalSearch = {};
  if (f.period !== "month") out.period = f.period;
  if (f.from) out.from = f.from;
  if (f.to) out.to = f.to;
  if (f.product) out.product = f.product;
  if (f.category) out.category = f.category;
  if (f.channel) out.channel = f.channel;
  return out;
}
