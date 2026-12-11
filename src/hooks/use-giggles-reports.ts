/** Sales and product reports (RPC get_sales_report / get_product_report). */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { FEATURES } from "@/lib/features";
import { callRpc, type ReportFilterArgs } from "@/lib/rpc";

type Channel = "modern_trade" | "general_trade" | "walk_in";
/** Top-level figures are goods SUPPLIED; "confirmed" is CONFIRMED SALES (0069). */
export type SalesReport = {
  total: number;
  units: number;
  byDay: { date: string; value: number }[];
  byChannel: { channel: Channel; value: number; units: number }[];
  byPerson: { userId: string; name: string; role: string; value: number; units: number }[];
  /** Null with a product or category filter (money is not split by product); absent before 0069. */
  confirmed?: {
    total: number;
    byDay: { date: string; value: number }[];
    byChannel: { channel: Channel; value: number }[];
    byPerson: { userId: string; name: string; role: string; value: number }[];
  } | null;
};
export type SalesView = {
  /** confirmed = money the Accountant confirmed; supplied = goods delivered. */
  basis: "confirmed" | "supplied";
  total: number;
  byDay: { date: string; value: number }[];
  byChannel: { channel: Channel; value: number }[];
  byPerson: { userId: string; name: string; role: string; value: number }[];
};

/**
 * The "Sales" figure a screen shows: confirmed sales (FEATURES.salesAreConfirmed), or
 * goods supplied when the flag is off, a product filter is on, or 0069 is not applied.
 */
export function salesView(r: SalesReport | undefined): SalesView | undefined {
  if (!r) return undefined;
  if (FEATURES.salesAreConfirmed && r.confirmed) return { basis: "confirmed", ...r.confirmed };
  return { basis: "supplied", total: r.total, byDay: r.byDay, byChannel: r.byChannel, byPerson: r.byPerson };
}
export type ProductReportRow = {
  productId: string; name: string; sku: string; category: string;
  unitsSold: number; valueSold: number; stockIn: number; stockOut: number; onHand: number;
};

export function useSalesReport(args: ReportFilterArgs, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["giggles-report", "sales", user?.tenantId ?? "", args],
    enabled: enabled && !!user?.tenantId,
    queryFn: async () => (await callRpc("get_sales_report", args)) as SalesReport,
  });
}

export function useProductReport(args: ReportFilterArgs, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["giggles-report", "products", user?.tenantId ?? "", args],
    enabled: enabled && !!user?.tenantId,
    queryFn: async () => (await callRpc("get_product_report", args)) as ProductReportRow[],
  });
}
