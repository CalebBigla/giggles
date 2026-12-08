import { ExpiringSoonPanel } from "@/components/expiry/expiry-widgets";
import { needsBranchPicker, showBranches } from "@/lib/features";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, ClipboardList, Layers, Package, PackageX, ShoppingBag } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Panel, StockStatusBadge } from "@/components/shared";
import { OperationalMetric, OperationalSkeleton } from "./operational-dashboard-ui";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useCustomerOrders } from "@/hooks/use-orders";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { getInventoryRows, getInventorySummary } from "@/lib/inventory-calculations";
import { formatDayTime, formatNaira, formatNumber } from "@/lib/format";
import { warehouseToday } from "@/lib/operational-dashboard";
import { saleTotal } from "@/lib/calculations";

/** Original stock-control template; calculations and operational actions unchanged. */
export function StorekeeperDashboard() {
  const { db, isLoading, error } = useLiveWorkspace({ batches: true });
  const { data: orders = [], isLoading: loadingOrders, error: ordersError } = useCustomerOrders();
  const scope = getAccessScope(db, useCurrentUserId());
  const today = db.tenant.referenceDate;
  const summary = getInventorySummary(db, { branchIds: scope.branchIds });
  const pending = orders.filter((o) => o.status === "pending" && (!scope.branchIds || scope.branchIds.includes(o.branchId)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const attention = getInventoryRows(db, { branchIds: scope.branchIds }).filter((r) => r.status !== "in_stock").sort((a, b) => a.available - b.available).slice(0, 8);
  const available = getInventoryRows(db, { branchIds: scope.branchIds }).reduce((s, r) => s + r.available, 0);
  const name = (id: string) => db.users.find((u) => u.id === id)?.name ?? "—";
  const product = (id: string) => db.products.find((p) => p.id === id)?.name ?? "—";
  const customer = (id: string | undefined) => db.customers.find((c) => c.id === id)?.name ?? "Walk-in";
  const warehouse = warehouseToday(db.sales, db.customerPayments, scope.user.id, today);
  const branchName = db.branches.find((b) => b.id === scope.user.branchId)?.name;
  const failure = error ?? ordersError;

  return <AppShell title="Stock control" subtitle={branchName && showBranches() ? `Operational branch: ${branchName}` : undefined}>
    <div className="operational-dashboard space-y-6">
      {failure ? <ErrorState error={failure} /> : isLoading || loadingOrders ? <OperationalSkeleton /> : <>
        <section aria-label="Stock summary" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
          <OperationalMetric icon={Package} label="Total products" value={formatNumber(summary.products)} detail={showBranches() ? "Managed at this branch" : "Managed in the warehouse"} />
          <OperationalMetric icon={Layers} label="Total stock units" value={formatNumber(available)} detail="Available, excluding held orders" tone="success" />
          <OperationalMetric icon={AlertTriangle} label="Low stock" value={formatNumber(summary.low)} detail="At or below threshold" tone="warning" />
          <OperationalMetric icon={PackageX} label="Out of stock" value={formatNumber(summary.out)} detail="Zero available units" tone="danger" />
          <OperationalMetric icon={ClipboardList} label="Orders to fulfil" value={formatNumber(pending.length)} detail="Raised by sales reps" tone="success" />
        </section>

        <Panel className="overflow-hidden" title="Orders to fulfil" subtitle="Oldest first · Stock already held"
          action={<Button variant="ghost" className="min-h-12" asChild><Link to="/orders" search={{ status: "pending" }}>Open orders<ArrowRight className="size-4" /></Link></Button>}>
          {pending.length ? <>
            <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[720px] text-left">
              <thead><tr><th className="px-5 py-4">Order</th><th className="px-5 py-4">Customer</th><th className="px-5 py-4">Sales rep</th><th className="px-5 py-4">Items</th><th className="px-5 py-4">Raised</th><th className="px-5 py-4 text-right">Action</th></tr></thead>
              <tbody>{pending.slice(0, 8).map((o) => <tr key={o.id} className="border-t border-border text-sm">
                <td className="px-5 py-4 font-semibold">{o.code}</td><td className="px-5 py-4 font-semibold">{o.customerName}</td><td className="px-5 py-4">{name(o.repId)}</td>
                <td className="max-w-64 px-5 py-4">{o.lines.map((l) => `${product(l.productId)} × ${formatNumber(l.quantity)}`).join(", ")}</td>
                <td className="px-5 py-4 text-muted-foreground">{formatDayTime(o.createdAt, today)}</td>
                <td className="px-5 py-3 text-right"><Button className="min-h-12" asChild><Link to="/orders" search={{ status: "pending" }}>Fulfil</Link></Button></td>
              </tr>)}</tbody>
            </table></div>
            <div className="divide-y divide-border md:hidden">{pending.slice(0, 8).map((o) => <article key={o.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-sm font-bold">{o.customerName}</p><span className="text-xs text-muted-foreground">{o.code}</span></div>
              <p className="text-sm">{o.lines.map((l) => `${product(l.productId)} × ${formatNumber(l.quantity)}`).join(", ")}</p>
              <p className="text-xs text-muted-foreground">{name(o.repId)} · {formatDayTime(o.createdAt, today)}</p>
              <Button className="min-h-12 w-full" asChild><Link to="/orders" search={{ status: "pending" }}>Fulfil<ArrowRight /></Link></Button>
            </article>)}</div>
          </> : <EmptyState icon={ClipboardList} title="You're all caught up" detail="No orders waiting to be fulfilled." />}
        </Panel>

        <Panel title="Warehouse sales today" className="overflow-hidden" action={<ShoppingBag aria-hidden className="size-5 text-muted-foreground" />}>
          {warehouse.sales.length || warehouse.payments.length ? <>
            <dl className="grid gap-5 border-b border-border p-5 sm:grid-cols-3">
              <div><dt className="text-sm text-muted-foreground">Sales</dt><dd className="mt-2 text-2xl font-extrabold tabular-nums">{formatNaira(warehouse.revenue)}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Payments confirmed</dt><dd className="mt-2 text-2xl font-extrabold tabular-nums">{formatNaira(warehouse.confirmed)}</dd></div>
              <div><dt className="text-sm text-muted-foreground">Awaiting confirmation</dt><dd className="mt-2 text-2xl font-extrabold tabular-nums">{formatNaira(warehouse.awaiting)}</dd></div>
            </dl>
            <ul className="divide-y divide-border">{warehouse.sales.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="text-sm font-semibold">{customer(s.customerId)}</p><p className="mt-1 text-xs text-muted-foreground">{product(s.productId)} · {formatNumber(s.quantity)} units</p></div><span className="text-base font-bold tabular-nums">{formatNaira(saleTotal(s))}</span></li>)}
              {warehouse.payments.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="text-sm font-semibold">{customer(p.customerId)}</p><p className="mt-1 text-xs capitalize text-muted-foreground">{p.method} payment · {p.status}</p></div><span className="text-base font-bold tabular-nums">{formatNaira(p.amount)}</span></li>)}
            </ul>
          </> : <EmptyState icon={ShoppingBag} title="No warehouse sales or payments today" detail="Your own warehouse activity appears here." />}
        </Panel>

        <Panel className="overflow-hidden" title="Low stock" subtitle="Products at or below threshold"
          action={<Button variant="secondary" className="min-h-12" asChild><Link to="/inventory">View inventory</Link></Button>}>
          {attention.length ? <>
            <div className="hidden md:block"><table className="w-full text-left"><thead><tr><th className="px-5 py-4">Product</th><th className="px-5 py-4 text-right">Available</th><th className="px-5 py-4 text-right">Threshold</th><th className="px-5 py-4 text-right">Status</th></tr></thead>
              <tbody>{attention.map((r) => <tr key={r.record.id} className="border-t border-border text-sm"><td className="px-5 py-4 font-semibold"><Link to="/inventory/$inventoryId" params={{ inventoryId: r.record.id }} className="inline-flex min-h-12 items-center hover:underline">{r.product.name}</Link></td><td className="px-5 py-4 text-right text-lg font-bold tabular-nums">{formatNumber(r.available)}</td><td className="px-5 py-4 text-right tabular-nums text-muted-foreground">{r.record.lowStockThreshold}</td><td className="px-5 py-4 text-right"><StockStatusBadge status={r.status} /></td></tr>)}</tbody>
            </table></div>
            <div className="divide-y divide-border md:hidden">{attention.map((r) => <Link key={r.record.id} to="/inventory/$inventoryId" params={{ inventoryId: r.record.id }} className="block space-y-3 p-5 transition-colors duration-150 hover:bg-muted">
              <p className="text-sm font-bold">{r.product.name}</p><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground"><span className="text-lg font-bold tabular-nums text-foreground">{formatNumber(r.available)}</span> available · threshold {formatNumber(r.record.lowStockThreshold)}</p><StockStatusBadge status={r.status} /></div>
            </Link>)}</div>
          </> : <EmptyState icon={Package} title="All products are above their thresholds" />}
        </Panel>
        <ExpiringSoonPanel db={db} branchIds={scope.branchIds} className="overflow-hidden" />
      </>}
    </div>
  </AppShell>;
}
