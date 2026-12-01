/** Sales and product reports (RPC get_sales_report / get_product_report). */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { callRpc, type ReportFilterArgs } from "@/lib/rpc";

export type SalesReport = {
  total: number;
  units: number;
  byDay: { date: string; value: number }[];
  byChannel: { channel: "modern_trade" | "general_trade" | "walk_in"; value: number; units: number }[];
  byPerson: { userId: string; name: string; role: string; value: number; units: number }[];
};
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
