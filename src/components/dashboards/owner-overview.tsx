import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { GlobalFilterBar } from "@/components/dashboards/global-filter-bar";
import { SalesTrend } from "@/components/dashboards/sales-trend";
import { BarRow, KpiStrip, Widget, WidgetState, change, pct } from "@/components/dashboards/widgets";
import { channelLabel } from "@/components/customers/channel-badge";
import { useAuth } from "@/contexts/auth-context";
import { useGlobalFilters } from "@/hooks/use-global-filters";
import { useProductReport, useSalesReport } from "@/hooks/use-giggles-reports";
import { useCustomers } from "@/hooks/use-customers";
import { useAllCustomerPayments } from "@/hooks/use-customer-payments";
import { useSales } from "@/hooks/use-sales";
import { useProducts } from "@/hooks/use-products";
import { useInventory } from "@/hooks/use-inventory";
import { useUsers } from "@/hooks/use-users";
import { useTargets } from "@/hooks/use-targets";
import { useVisitsInRange } from "@/hooks/use-visits";
import { usePendingApprovals } from "@/hooks/use-approvals";
import { customerBalances, grossMargin, receivables, stockFlag, visitConversion } from "@/lib/dashboard-metrics";
import { formatCompactNaira, formatNaira, formatNumber, formatPercent, roleLabel } from "@/lib/format";

/**
 * Owner: the whole business for the chosen period, filtered by product, category and channel.
 * PARKED while FEATURES.ownerDashboard is off: the Owner lands on ManagerCommand instead.
 * AttentionRow and CornerLink below are still used by live dashboards.
 */
export function OwnerOverview() {
  const { user } = useAuth();
  const tenantId = user?.tenantId ?? "";
  const { range, prev, args, prevArgs, filters } = useGlobalFilters();
  const sales = useSalesReport(args);
  const prevSales = useSalesReport(prevArgs);
  const products = useProductReport(args);
  const productList = useProducts();
  const customers = useCustomers();
  const payments = useAllCustomerPayments();
  const allSales = useSales();
  const inventory = useInventory();
  const users = useUsers();
  const month = range.to.slice(0, 7);
  const targets = useTargets(tenantId, { month });
  const visits = useVisitsInRange(range.from, range.to);
  const approvals = usePendingApprovals(tenantId);

  const total = sales.data?.total ?? 0;
  const margin = grossMargin(products.data ?? [], productList.data ?? []);
  const keepCustomer = (c: { channel: string }) => !filters.channel || c.channel === filters.channel;
  const balances = customerBalances(allSales.data ?? [], payments.data ?? []);
  const owed = receivables(balances, customers.data ?? [], keepCustomer);
  const channelOf = new Map((customers.data ?? []).map((c) => [c.id, c.channel]));
  const visitRows = (visits.data ?? []).filter((v) => !filters.channel || channelOf.get(v.customerId) === filters.channel);
  const conv = visitConversion(visitRows);
  const stockRows = (inventory.data ?? []).filter((r) => {
    const p = productList.data?.find((x) => x.id === r.productId);
    return p && p.productType !== "promo" && (!filters.category || p.category === filters.category) && (!filters.product || p.id === filters.product);
  });
  const stockValue = stockRows.reduce((s, r) => s + r.quantityOnHand * (productList.data?.find((p) => p.id === r.productId)?.unitCost ?? 0), 0);
  const alerts = stockRows.filter((r) => stockFlag(r) !== "ok").sort((a, b) => a.quantityOnHand - b.quantityOnHand);
  const delta = change(total, prevSales.data?.total ?? 0);

  const topProducts = [...(products.data ?? [])].filter((r) => r.valueSold > 0).sort((a, b) => b.valueSold - a.valueSold).slice(0, 6);
  const maxProduct = topProducts[0]?.valueSold ?? 0;
  const people = [...(sales.data?.byPerson ?? [])].sort((a, b) => b.value - a.value);
  const targetFor = (id: string) => (targets.data ?? []).find((t) => t.userId === id)?.amount;
  const debtors = (customers.data ?? []).filter(keepCustomer)
    .map((c) => ({ c, owed: balances.get(c.id) ?? 0 })).filter((x) => x.owed > 0).sort((a, b) => b.owed - a.owed).slice(0, 5);

  return (
    <AppShell title="Business overview" filterBar={<GlobalFilterBar />}>
      <div className="space-y-4">
        <KpiStrip
          loading={sales.isLoading}
          items={[
            { label: "Sales", value: formatNaira(total), note: delta.text, ...(delta.tone ? { tone: delta.tone } : {}) },
            { label: "Units sold", value: formatNumber(sales.data?.units ?? 0), note: `${formatNumber(prevSales.data?.units ?? 0)} previous period` },
            { label: "Gross margin", value: formatPercent(margin.percent), note: `${formatCompactNaira(margin.profit)} profit` },
            { label: "Owed by customers", value: formatNaira(owed), note: `${debtors.length ? `${formatNumber((customers.data ?? []).filter((c) => keepCustomer(c) && (balances.get(c.id) ?? 0) > 0).length)} accounts` : "Nothing owed"}`, ...(owed > 0 ? { tone: "warn" as const } : {}) },
            { label: "Visit → order", value: formatPercent(conv, 0), note: `${formatNumber(visitRows.length)} visits` },
          ]}
        />

        <div className="grid gap-4 xl:grid-cols-12">
          <Widget label="Sales by day" meta="Dashed line: previous period of the same length" className="xl:col-span-8">
            <WidgetState loading={sales.isLoading} error={sales.error} empty={!total} emptyText="No sales in this period.">
              <SalesTrend from={range.from} to={range.to} prevFrom={prev.from} cur={sales.data?.byDay ?? []} prev={prevSales.data?.byDay ?? []} />
            </WidgetState>
          </Widget>
          <Widget label="Channel split" className="xl:col-span-4">
            <WidgetState loading={sales.isLoading} error={sales.error} empty={!total} emptyText="No sales in this period.">
              {(sales.data?.byChannel ?? []).map((c) => (
                <BarRow key={c.channel} label={channelLabel[c.channel]} value={formatNaira(c.value)} share={pct(c.value, total)} accent={c.channel === "modern_trade"}
                  sub={`${formatPercent(pct(c.value, total), 0)} of sales · ${formatNumber(c.units)} units`} />
              ))}
              <div className="mt-4 border-t border-border pt-3 text-caption text-muted-foreground">
                Stock on hand at cost <span className="float-right font-semibold tabular-nums text-foreground">{formatNaira(stockValue)}</span>
              </div>
            </WidgetState>
          </Widget>
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Widget label="Team against target" meta={`Target month: ${month}`} action={<CornerLink to="/targets" />}>
            <WidgetState loading={sales.isLoading || users.isLoading} error={sales.error} empty={!people.length} emptyText="No sales by anyone yet.">
              {people.map((p) => {
                const t = targetFor(p.userId);
                return (
                  <BarRow key={p.userId} label={<>{p.name} <span className="text-caption text-muted-foreground">· {roleLabel[p.role as keyof typeof roleLabel] ?? p.role}</span></>}
                    value={formatCompactNaira(p.value)} share={t ? pct(p.value, t) : pct(p.value, people[0]?.value ?? 0)} accent={!!t && p.value >= t}
                    sub={t ? `${formatPercent(pct(p.value, t), 0)} of ${formatCompactNaira(t)} target` : "No target"} />
                );
              })}
            </WidgetState>
          </Widget>
          <Widget label="Top products" action={<CornerLink to="/reports" />}>
            <WidgetState loading={products.isLoading} error={products.error} empty={!topProducts.length} emptyText="No product sold in this period.">
              {topProducts.map((r) => <BarRow key={r.productId} label={r.name} value={formatCompactNaira(r.valueSold)} share={pct(r.valueSold, maxProduct)} sub={`${formatNumber(r.unitsSold)} sold · ${formatNumber(r.onHand)} on hand`} />)}
            </WidgetState>
          </Widget>
          <Widget label="Needs attention" bodyClassName="px-2 pb-2" className="lg:col-span-2 xl:col-span-1">
            <ul className="divide-y divide-border text-label">
              <AttentionRow to="/approvals" label="Approvals waiting" value={formatNumber(approvals.data?.length ?? 0)} warn={!!approvals.data?.length} />
              {alerts.slice(0, 5).map((r) => {
                const p = productList.data?.find((x) => x.id === r.productId);
                return <AttentionRow key={r.id} to="/inventory" label={p?.name ?? "Product"} value={stockFlag(r) === "out" ? "Out of stock" : `${formatNumber(r.quantityOnHand)} left`} warn />;
              })}
              {debtors.slice(0, 3).map((d) => <AttentionRow key={d.c.id} to="/customers" label={`${d.c.name} owes`} value={formatCompactNaira(d.owed)} />)}
            </ul>
          </Widget>
        </div>
      </div>
    </AppShell>
  );
}

function CornerLink({ to }: { to: "/targets" | "/reports" | "/orders" | "/approvals" | "/inventory" | "/customers" | "/visits" | "/payment" }) {
  return <Link to={to} className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Open"><ArrowUpRight className="size-4" /></Link>;
}
export { CornerLink };

export function AttentionRow({ to, label, value, warn = false }: { to: "/approvals" | "/inventory" | "/customers" | "/orders" | "/payment" | "/visits"; label: string; value: string; warn?: boolean }) {
  return (
    <li>
      <Link to={to} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
        <span className="truncate">{label}</span>
        <span className={`text-caption font-semibold tabular-nums ${warn ? "text-destructive" : "text-muted-foreground"}`}>{value}</span>
      </Link>
    </li>
  );
}
