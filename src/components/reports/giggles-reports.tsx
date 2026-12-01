import { useState } from "react";
import { Banknote, Boxes, Package, ShoppingBag } from "lucide-react";
import { DataGate, EmptyState, FilterSelect, MetricCard, Panel } from "@/components/shared";
import { PageHeader } from "@/components/kit/page-header";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useProductReport, useSalesReport } from "@/hooks/use-giggles-reports";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { channelLabel } from "@/components/customers/channel-badge";
import { formatNaira, roleLabel } from "@/lib/format";
import type { ReportFilterArgs } from "@/lib/rpc";

const iso = (d: Date) => d.toLocaleDateString("en-CA");
const n = (v: number) => v.toLocaleString("en-NG");

/** Giggles' two reports: Sales (by day, channel, person) and Products (sold, stock in/out, on hand). */
export function GigglesReportsPage() {
  const { db } = useLiveWorkspace();
  const now = new Date();
  const [tab, setTab] = useState<"sales" | "products">("sales");
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(iso(now));
  const [product, setProduct] = useState("all");
  const [category, setCategory] = useState("all");
  const [channel, setChannel] = useState("all");
  const args: ReportFilterArgs = {
    p_from: from, p_to: to,
    p_product_id: product === "all" ? null : product,
    p_category: category === "all" ? null : category,
    p_channel: channel === "all" ? null : (channel as ReportFilterArgs["p_channel"]),
  };
  const sales = useSalesReport(args, tab === "sales");
  const products = useProductReport(args, tab === "products");
  const productOptions = db.products.filter((p) => category === "all" || p.category === category);

  return (
    <div>
      <PageHeader title="Reports" />
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-4">
        <TabsList><TabsTrigger value="sales">Sales</TabsTrigger><TabsTrigger value="products">Products</TabsTrigger></TabsList>
      </Tabs>
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-3 lg:grid-cols-5">
        <Input type="date" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        <Input type="date" aria-label="To" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
        <FilterSelect label="Category" className="w-full" value={category} onChange={(v) => { setCategory(v); setProduct("all"); }}
          options={[{ value: "all", label: "All categories" }, ...PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <FilterSelect label="Product" className="w-full" value={product} onChange={setProduct}
          options={[{ value: "all", label: "All products" }, ...productOptions.map((p) => ({ value: p.id, label: p.name }))]} />
        <FilterSelect label="Channel" className="w-full" value={channel} onChange={setChannel}
          options={[{ value: "all", label: "All channels" }, ...(["modern_trade", "general_trade", "walk_in"] as const).map((c) => ({ value: c, label: channelLabel[c] }))]} />
      </div>

      {tab === "sales" ? (
        <DataGate isLoading={sales.isLoading} error={sales.error}>
          {sales.data && <SalesView r={sales.data} />}
        </DataGate>
      ) : (
        <DataGate isLoading={products.isLoading} error={products.error}>
          {products.data && <ProductsView rows={products.data} />}
        </DataGate>
      )}
    </div>
  );
}

function SalesView({ r }: { r: NonNullable<ReturnType<typeof useSalesReport>["data"]> }) {
  const max = Math.max(1, ...r.byDay.map((d) => d.value));
  const chTotal = r.byChannel.reduce((t, c) => t + c.value, 0) || 1;
  if (!r.total) return <Panel title="Sales"><EmptyState icon={ShoppingBag} title="No sales for these filters." /></Panel>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard icon={Banknote} tone="brand" label="Sales value" value={formatNaira(r.total)} />
        <MetricCard icon={Package} tone="success" label="Units sold" value={n(r.units)} />
      </div>
      <Panel title="By day">
        <div className="flex h-48 items-end gap-1 overflow-x-auto p-5">
          {r.byDay.map((d) => (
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
            {r.byChannel.map((c) => (
              <li key={c.channel}>
                <div className="mb-1 flex justify-between text-sm"><span>{channelLabel[c.channel]}</span><span className="font-bold tabular-nums">{formatNaira(c.value)}</span></div>
                <div className="h-2.5 rounded-full bg-muted"><div className="h-full rounded-full bg-secondary" style={{ width: `${(c.value / chTotal) * 100}%` }} /></div>
                <p className="mt-1 text-caption text-muted-foreground">{n(c.units)} units · {Math.round((c.value / chTotal) * 100)}%</p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="By person">
          <ol className="divide-y divide-border">
            {r.byPerson.map((p, i) => (
              <li key={p.userId} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 px-5 py-3">
                <span className="text-sm font-bold text-muted-foreground">{i + 1}</span>
                <div className="min-w-0"><p className="truncate font-medium">{p.name}</p><p className="text-caption text-muted-foreground">{roleLabel[p.role as keyof typeof roleLabel] ?? p.role} · {n(p.units)} units</p></div>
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
        <MetricCard icon={Banknote} tone="brand" label="Value sold" value={formatNaira(sum("valueSold"))} />
        <MetricCard icon={Package} tone="success" label="Units sold" value={n(sum("unitsSold"))} />
        <MetricCard icon={Boxes} tone="violet" label="On hand now" value={n(sum("onHand"))} />
      </div>
      <Panel title="Products" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="text-caption uppercase text-muted-foreground">
              <th className="px-5 py-3">Product</th><th className="px-3 py-3 text-right">Units sold</th><th className="px-3 py-3 text-right">Value sold</th>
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
