import { useState } from "react";
import { Banknote, Boxes, Package, ShoppingBag, Truck } from "lucide-react";
import { DataGate, EmptyState, FilterSelect, MetricCard, Panel } from "@/components/shared";
import { AppShell } from "@/components/app-shell";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGlobalFilters } from "@/hooks/use-global-filters";
import { GlobalFilterBar } from "@/components/dashboards/global-filter-bar";
import { salesView, useProductReport, useSalesReport } from "@/hooks/use-giggles-reports";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { channelLabel } from "@/components/customers/channel-badge";
import { formatNaira, roleLabel } from "@/lib/format";

const n = (v: number) => v.toLocaleString("en-NG");

/** Giggles' two reports: Sales (by day, channel, person) and Products (sold, stock in/out, on hand). */
export function GigglesReportsPage() {
  const [tab, setTab] = useState<"sales" | "products">("sales");
  // Same URL filters as the dashboards, so the same filter gives the same figures on both.
  const { args } = useGlobalFilters();
  const sales = useSalesReport(args, tab === "sales");
  const products = useProductReport(args, tab === "products");

  return (
    <AppShell title="Reports" filterBar={<GlobalFilterBar />}>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-4">
        <TabsList><TabsTrigger value="sales">Sales</TabsTrigger><TabsTrigger value="products">Products</TabsTrigger></TabsList>
      </Tabs>

      {tab === "sales" ? (
        <DataGate isLoading={sales.isLoading} error={sales.error}>
          {sales.data && <SalesView r={sales.data} />}
        </DataGate>
      ) : (
        <DataGate isLoading={products.isLoading} error={products.error}>
          {products.data && <ProductsView rows={products.data} />}
        </DataGate>
      )}
    </AppShell>
  );
}

function SalesView({ r }: { r: NonNullable<ReturnType<typeof useSalesReport>["data"]> }) {
  // Sales = money the Accountant confirmed; goods delivered are "supplied" (brief 4.2).
  const v = salesView(r)!;
  const confirmed = v.basis === "confirmed";
  const max = Math.max(1, ...v.byDay.map((d) => d.value));
  const chTotal = v.byChannel.reduce((t, c) => t + c.value, 0) || 1;
  const unitsOf = (channel: string) => r.byChannel.find((c) => c.channel === channel)?.units ?? 0;
  const personUnits = (id: string) => r.byPerson.find((p) => p.userId === id)?.units ?? 0;
  if (!v.total && !r.total) return <Panel title="Sales"><EmptyState icon={ShoppingBag} title="No sales for these filters." /></Panel>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard icon={Banknote} tone="brand" label={confirmed ? "Confirmed sales" : "Sales value"} value={formatNaira(v.total)}
          detail={confirmed ? "Money the accountant confirmed" : r.confirmed === null ? "Goods supplied · money is not split by product" : undefined} />
        {confirmed && <MetricCard icon={Truck} tone="violet" label="Goods supplied" value={formatNaira(r.total)} detail="Delivered to customers; a sale once paid and confirmed" />}
        <MetricCard icon={Package} tone="success" label="Units supplied" value={n(r.units)} />
      </div>
      <Panel title={confirmed ? "Confirmed sales by day" : "By day"}>
        <div className="flex h-48 items-end gap-1 overflow-x-auto p-5">
          {v.byDay.map((d) => (
            <div key={d.date} className="flex min-w-6 flex-1 flex-col items-center gap-1" title={`${d.date}: ${formatNaira(d.value)}`}>
              <div className="w-full rounded-t-lg bg-primary" style={{ height: `${(d.value / max) * 100}%`, minHeight: 4 }} />
              <span className="text-[10px] tabular-nums text-muted-foreground">{d.date.slice(8)}</span>
            </div>
          ))}
        </div>
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="By channel">
          <ul className="space-y-3 p-5">
            {v.byChannel.map((c) => (
              <li key={c.channel}>
                <div className="mb-1 flex justify-between text-sm"><span>{channelLabel[c.channel]}</span><span className="font-bold tabular-nums">{formatNaira(c.value)}</span></div>
                <div className="h-2.5 rounded-full bg-muted"><div className="h-full rounded-full bg-secondary" style={{ width: `${(c.value / chTotal) * 100}%` }} /></div>
                <p className="mt-1 text-caption text-muted-foreground">{n(unitsOf(c.channel))} units supplied · {Math.round((c.value / chTotal) * 100)}%</p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="By person">
          <ol className="divide-y divide-border">
            {v.byPerson.map((p, i) => (
              <li key={p.userId} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 px-5 py-3">
                <span className="text-sm font-bold text-muted-foreground">{i + 1}</span>
                <div className="min-w-0"><p className="truncate font-medium">{p.name}</p><p className="text-caption text-muted-foreground">{roleLabel[p.role as keyof typeof roleLabel] ?? p.role} · {n(personUnits(p.userId))} units supplied</p></div>
                <span className="font-bold tabular-nums">{formatNaira(p.value)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}

function ProductsView({ rows }: { rows: NonNullable<ReturnType<typeof useProductReport>["data"]> }) {
  if (!rows.length) return <Panel title="Products"><EmptyState icon={Boxes} title="No products for these filters." /></Panel>;
  const sum = (k: "unitsSold" | "valueSold" | "onHand") => rows.reduce((t, r) => t + r[k], 0);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard icon={Banknote} tone="brand" label="Value supplied" value={formatNaira(sum("valueSold"))} />
        <MetricCard icon={Package} tone="success" label="Units supplied" value={n(sum("unitsSold"))} />
        <MetricCard icon={Boxes} tone="violet" label="On hand now" value={n(sum("onHand"))} />
      </div>
      <Panel title="Products" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="text-caption uppercase text-muted-foreground">
              <th className="px-5 py-3">Product</th><th className="px-3 py-3 text-right">Units supplied</th><th className="px-3 py-3 text-right">Value supplied</th>
              <th className="px-3 py-3 text-right">Stock in</th><th className="px-3 py-3 text-right">Stock out</th><th className="px-5 py-3 text-right">On hand</th>
            </tr></thead>
            <tbody className="tabular-nums">
              {rows.map((r) => (
                <tr key={r.productId} className="border-t border-border">
                  <td className="px-5 py-3"><p className="font-medium">{r.name}</p><p className="text-caption text-muted-foreground">{r.category} · {r.sku}</p></td>
                  <td className="px-3 py-3 text-right">{n(r.unitsSold)}</td>
                  <td className="px-3 py-3 text-right font-semibold">{formatNaira(r.valueSold)}</td>
                  <td className="px-3 py-3 text-right text-success">+{n(r.stockIn)}</td>
                  <td className="px-3 py-3 text-right text-destructive">−{n(r.stockOut)}</td>
                  <td className="px-5 py-3 text-right font-bold">{n(r.onHand)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
