import { AppShell } from "@/components/app-shell";
import { GlobalFilterBar } from "@/components/dashboards/global-filter-bar";
import { SalesTrend } from "@/components/dashboards/sales-trend";
import { AttentionRow, CornerLink } from "@/components/dashboards/owner-overview";
import { BarRow, KpiStrip, Widget, WidgetState, change, pct } from "@/components/dashboards/widgets";
import { channelLabel } from "@/components/customers/channel-badge";
import { useAuth } from "@/contexts/auth-context";
import { useGlobalFilters } from "@/hooks/use-global-filters";
import { useSalesReport } from "@/hooks/use-giggles-reports";
import { useCustomers } from "@/hooks/use-customers";
import { useAllCustomerPayments } from "@/hooks/use-customer-payments";
import { usePayments } from "@/hooks/use-payments";
import { useSales } from "@/hooks/use-sales";
import { useUsers } from "@/hooks/use-users";
import { useTargets } from "@/hooks/use-targets";
import { useVisitsInRange } from "@/hooks/use-visits";
import { useCustomerOrders } from "@/hooks/use-orders";
import { usePendingApprovals } from "@/hooks/use-approvals";
import { customerBalances, receivables, repToRemit, visitConversion } from "@/lib/dashboard-metrics";
import { formatCompactNaira, formatNaira, formatNumber, formatPercent } from "@/lib/format";

/** Manager: the sales team at work — each rep against target, visits, cash still with reps, and what waits on the manager. */
export function ManagerCommand() {
  const { user } = useAuth();
  const tenantId = user?.tenantId ?? "";
  const { range, prev, args, prevArgs, filters } = useGlobalFilters();
  const sales = useSalesReport(args);
  const prevSales = useSalesReport(prevArgs);
  const customers = useCustomers();
  const payments = useAllCustomerPayments();
  const payIns = usePayments();
  const allSales = useSales();
  const users = useUsers();
  const month = range.to.slice(0, 7);
  const targets = useTargets(tenantId, { month });
  const visits = useVisitsInRange(range.from, range.to);
  const orders = useCustomerOrders();
  const approvals = usePendingApprovals(tenantId);

  const total = sales.data?.total ?? 0;
  const delta = change(total, prevSales.data?.total ?? 0);
  const channelOf = new Map((customers.data ?? []).map((c) => [c.id, c.channel]));
  const keep = (c: { channel: string }) => !filters.channel || c.channel === filters.channel;
  const balances = customerBalances(allSales.data ?? [], payments.data ?? []);
  const owed = receivables(balances, customers.data ?? [], keep);
  const visitRows = (visits.data ?? []).filter((v) => !filters.channel || channelOf.get(v.customerId) === filters.channel);
  const reps = (users.data ?? []).filter((u) => u.role === "sales_rep" && u.status === "active");
  const branchTarget = (targets.data ?? []).filter((t) => t.scope === "rep").reduce((s, t) => s + t.amount, 0);
  const toConfirm = (payIns.data ?? []).filter((p) => p.status === "submitted" || p.status === "acknowledged");
  const waitingOrders = (orders.data ?? []).filter((o) => o.status === "pending");
  const cashWithReps = reps.reduce((s, r) => s + repToRemit(r.id, payments.data ?? [], payIns.data ?? []), 0);

  const rows = reps.map((r) => {
    const value = sales.data?.byPerson.find((p) => p.userId === r.id)?.value ?? 0;
    const target = (targets.data ?? []).find((t) => t.userId === r.id)?.amount ?? 0;
    const v = visitRows.filter((x) => x.repId === r.id);
    return { r, value, target, visits: v.length, conv: visitConversion(v), remit: repToRemit(r.id, payments.data ?? [], payIns.data ?? []) };
  }).sort((a, b) => b.value - a.value);

  return (
    <AppShell title="Sales command" filterBar={<GlobalFilterBar />}>
      <div className="space-y-4">
        <KpiStrip loading={sales.isLoading} items={[
          { label: "Team sales", value: formatNaira(total), note: delta.text, ...(delta.tone ? { tone: delta.tone } : {}) },
          { label: "Month target", value: formatCompactNaira(branchTarget), note: branchTarget ? `${formatPercent(pct(total, branchTarget), 0)} reached in period` : "No targets set" },
          { label: "Owed by customers", value: formatNaira(owed), ...(owed > 0 ? { tone: "warn" as const, note: "Across all customers" } : { note: "Nothing owed" }) },
          { label: "Cash with reps", value: formatNaira(cashWithReps), note: `${toConfirm.length} pay-ins to confirm`, ...(toConfirm.length ? { tone: "warn" as const } : {}) },
          { label: "Visits", value: formatNumber(visitRows.length), note: `${formatPercent(visitConversion(visitRows), 0)} ended with an order` },
        ]} />

        <Widget label="Reps" meta="Sales in period against the month target" bodyClassName="overflow-x-auto px-0 pb-1">
          <WidgetState loading={users.isLoading || sales.isLoading} error={users.error ?? sales.error} empty={!rows.length} emptyText="No active sales reps.">
            <table className="w-full min-w-[640px] text-label">
              <thead><tr className="border-b border-border text-left text-caption text-muted-foreground">
                <th className="px-4 py-2 font-medium">Rep</th><th className="px-4 py-2 font-medium">Against target</th>
                <th className="px-4 py-2 text-right font-medium">Sales</th><th className="px-4 py-2 text-right font-medium">Visits</th>
                <th className="px-4 py-2 text-right font-medium">Conversion</th><th className="px-4 py-2 text-right font-medium">To remit</th>
              </tr></thead>
              <tbody>
                {rows.map((x) => {
                  const p = x.target ? pct(x.value, x.target) : 0;
                  return (
                    <tr key={x.r.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{x.r.name}</td>
                      <td className="w-[34%] px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${p >= 100 ? "bg-success" : p >= 60 ? "bg-primary" : "bg-destructive"}`} style={{ width: `${Math.min(100, p)}%` }} /></div>
                          <span className="w-11 text-right text-caption tabular-nums text-muted-foreground">{x.target ? formatPercent(p, 0) : "—"}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatNaira(x.value)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{x.visits}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatPercent(x.conv, 0)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${x.remit > 0 ? "text-warning" : ""}`}>{formatNaira(x.remit)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </WidgetState>
        </Widget>

        <div className="grid gap-4 xl:grid-cols-12">
          <Widget label="Sales by day" meta="Dashed line: previous period" className="xl:col-span-7">
            <WidgetState loading={sales.isLoading} error={sales.error} empty={!total} emptyText="No sales in this period.">
              <SalesTrend from={range.from} to={range.to} prevFrom={prev.from} cur={sales.data?.byDay ?? []} prev={prevSales.data?.byDay ?? []} height="h-56" />
            </WidgetState>
          </Widget>
          <Widget label="Channel" className="xl:col-span-2">
            {(sales.data?.byChannel ?? []).map((c) => <BarRow key={c.channel} label={channelLabel[c.channel]} value={formatCompactNaira(c.value)} share={pct(c.value, total)} accent={c.channel === "modern_trade"} />)}
          </Widget>
          <Widget label="Waiting on you" bodyClassName="px-2 pb-2" className="xl:col-span-3" action={<CornerLink to="/orders" />}>
            <ul className="divide-y divide-border text-label">
              <AttentionRow to="/payment" label="Pay-ins to confirm" value={String(toConfirm.length)} warn={!!toConfirm.length} />
              <AttentionRow to="/approvals" label="Approvals" value={String(approvals.data?.length ?? 0)} warn={!!approvals.data?.length} />
              <AttentionRow to="/orders" label="Orders not fulfilled" value={String(waitingOrders.length)} warn={!!waitingOrders.length} />
            </ul>
          </Widget>
        </div>
      </div>
    </AppShell>
  );
}
