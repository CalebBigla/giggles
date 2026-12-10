import { useState, type ReactNode } from "react";
import { needsBranchPicker, showBranches } from "@/lib/features";
import { Link } from "@tanstack/react-router";
import { Banknote, CircleDollarSign, ClipboardList, Flag, Landmark, MapPin, Plus, ShoppingCart } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, Panel } from "@/components/shared";
import { OperationalMetric, OperationalSkeleton } from "./operational-dashboard-ui";
import { OrderStatusBadge } from "@/components/orders/orders-page";
import { PlaceOrderDialog } from "@/components/orders/place-order-dialog";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { orderTotal, useCustomerOrders } from "@/hooks/use-orders";
import { useVisitsForDay } from "@/hooks/use-visits";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { filterSales, getRepTargetProgress, getSalesRevenue, saleTotal } from "@/lib/calculations";
import { getRepPaymentSummary, getPaymentsForScope } from "@/lib/payment-calculations";
import { monthOf } from "@/lib/dates";
import { getAwaitingForRep, getConfirmedSalesForRep } from "@/lib/confirmed-sales";
import { FEATURES } from "@/lib/features";
import { formatDayTime, formatMonth, formatNaira, formatNumber, formatPercent } from "@/lib/format";
import { visitsToday } from "@/lib/operational-dashboard";

export function RepDashboard() {
  const { isLoading, error } = useLiveWorkspace({ activities: true });
  if (isLoading || error) return <AppShell title="My workspace"><div className="operational-dashboard">{error ? <ErrorState error={error} /> : <OperationalSkeleton rep />}</div></AppShell>;
  return <RepDashboardContent />;
}

function RepDashboardContent() {
  const { db } = useLiveWorkspace({ activities: true });
  const scope = getAccessScope(db, useCurrentUserId());
  const [orderOpen, setOrderOpen] = useState(false);
  const { data: orders = [], isLoading: loadingOrders, error: ordersError } = useCustomerOrders();
  const repId = scope.user.id;
  const branchId = scope.user.branchId ?? "";
  const today = db.tenant.referenceDate;
  const month = monthOf(today);
  const visits = useVisitsForDay(today);
  const visitSummary = visitsToday(visits.data ?? [], repId);
  const todayRevenue = getSalesRevenue(db, { repId, range: { from: today, to: today } });
  const todayCount = filterSales(db, { repId, range: { from: today, to: today } }).length;
  const progress = getRepTargetProgress(db, repId, month);
  // Phase 3c: the rep's sales are the money the accountant has confirmed.
  const monthRangeSoFar = { from: `${month}-01`, to: today };
  const confirmedMonth = getConfirmedSalesForRep(db, repId, monthRangeSoFar);
  const awaiting = getAwaitingForRep(db, repId);
  const myOrders = orders.filter((o) => o.repId === repId);
  const toAcknowledge = myOrders.filter((o) => o.status === "fulfilled").length;
  const waiting = myOrders.filter((o) => o.status === "pending").length;
  const payment = getRepPaymentSummary(db, repId, month);
  const latestPayment = getPaymentsForScope(db, scope, { period: month })[0];
  const recentSales = filterSales(db, { repId }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const recentOrders = myOrders.slice(0, 6);
  const recentActivity = db.activities.filter((event) => event.tenantId === scope.user.tenantId && event.actorId === repId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const product = (id: string) => db.products.find((item) => item.id === id)?.name ?? "—";
  const branchName = db.branches.find((branch) => branch.id === branchId)?.name;

  return <AppShell title="My workspace" subtitle={branchName && showBranches() ? `Current branch: ${branchName}` : undefined}>
    <div className="operational-dashboard space-y-6 pb-24 md:pb-0">
      <div><h1 className="text-2xl font-extrabold">Good day, {(scope.user.name ?? "").split(" ")[0]}</h1><p className="mt-2 text-sm text-muted-foreground">{formatMonth(month)}</p></div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-4 sm:grid-cols-2">
          <OperationalMetric icon={CircleDollarSign} tone="success" label="Confirmed sales" value={formatNaira(confirmedMonth)} detail={awaiting > 0 ? `${formatMonth(month)} · ${formatNaira(awaiting)} awaiting the accountant` : `${formatMonth(month)} · confirmed by the accountant`} />
          <OperationalMetric icon={ShoppingCart} tone="neutral" label="Supplied today" value={formatNaira(todayRevenue)} detail={`${todayCount} line${todayCount === 1 ? "" : "s"} delivered · counts once paid and confirmed`} />
        </div>
        <div className="flex flex-col justify-center gap-3 rounded-xl border border-border bg-card p-5 shadow-panel">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><MapPin aria-hidden className="size-4" />Visits today</div>
          {visits.error ? <p role="alert" className="text-sm">Visits unavailable</p> : visits.isLoading ? <div role="status" aria-label="Loading visits" className="h-8 w-28 rounded bg-muted" /> : <>
            <p className="text-2xl font-extrabold tabular-nums">{formatNumber(visitSummary.done)}</p>
          </>}
        </div>
      </div>

      <section aria-labelledby="rep-target-title" className="overflow-hidden rounded-xl border border-border border-t-4 border-t-primary bg-card p-5 shadow-panel sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="rep-target-title" className="flex items-center gap-2 text-base font-bold"><Flag aria-hidden className="size-4 text-primary" />Target progress</h2><span className="text-sm text-muted-foreground">{formatMonth(month)}</span></div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0"><p className="break-words text-3xl font-extrabold leading-tight tabular-nums sm:text-4xl">{formatNaira(progress.revenue)}</p><p className="mt-2 text-sm text-muted-foreground">of {formatNaira(progress.target)}</p></div>
          <p className="text-3xl font-extrabold tabular-nums text-primary">{formatPercent(progress.achievement)}</p>
        </div>
        <progress aria-label="Monthly target achievement" max={100} value={Math.min(Math.max(progress.achievement, 0), 100)} className="mt-6 block h-3 w-full overflow-hidden rounded-full bg-muted" />
        <p className="mt-3 text-xs text-muted-foreground">{formatPercent(progress.achievement)} of your monthly target achieved{FEATURES.confirmedSalesTargets ? " · counts money the accountant has confirmed" : ""}</p>
        <dl className="mt-6 grid grid-cols-2 gap-5 border-t border-border pt-5"><div><dt className="text-sm text-muted-foreground">Remaining</dt><dd className="mt-2 break-words text-xl font-bold tabular-nums">{formatNaira(progress.remaining)}</dd></div><div><dt className="text-sm text-muted-foreground">Achievement</dt><dd className="mt-2 text-xl font-bold tabular-nums">{formatPercent(progress.achievement)}</dd></div></dl>
      </section>

      <Panel title="Money collected" subtitle="Hand customer cash to the accountant. It counts as your sales once confirmed." action={<Button asChild variant="ghost" className="min-h-12"><Link to="/payment">Payment history</Link></Button>}>
        <div className="grid grid-cols-2 gap-x-5 gap-y-7 p-5 sm:grid-cols-4 sm:p-6">
          <Amount label="Awaiting confirmation" amount={awaiting} icon={<CircleDollarSign aria-hidden className="size-4 text-warning" />} />
          <Amount label={`Confirmed · ${formatMonth(month)}`} amount={confirmedMonth} icon={<Banknote aria-hidden className="size-4 text-success" />} />
          <Amount label="Old cash to hand in" amount={payment.outstanding} icon={<Landmark aria-hidden className="size-4 text-muted-foreground" />} />
          <div className="min-w-0"><p className="text-sm text-muted-foreground">Latest submission</p><div className="mt-3 flex flex-wrap items-center gap-2">{latestPayment ? <><Badge variant="secondary" className="capitalize">{latestPayment.status}</Badge><span className="text-xs text-muted-foreground">{formatDayTime(latestPayment.submittedAt, today)}</span></> : <span className="text-sm font-semibold">None yet</span>}</div></div>
        </div>
      </Panel>

      <Panel title="My orders" subtitle={toAcknowledge ? `${toAcknowledge} fulfilled, waiting for you to acknowledge` : `${waiting} waiting for the storekeeper`} action={<Button asChild variant="ghost" className="min-h-12"><Link to="/orders"><ClipboardList className="size-4" />All orders</Link></Button>}>
        {ordersError ? <div className="p-5"><ErrorState error={ordersError} /></div> : loadingOrders ? <div role="status" aria-label="Loading orders" className="space-y-4 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-14 rounded-lg bg-muted" />)}</div> : recentOrders.length ? <div className="divide-y divide-border">{recentOrders.map((order) => <Link key={order.id} to="/orders" search={order.status === "fulfilled" ? { status: "fulfilled" } : {}} className="flex min-h-16 flex-col justify-between gap-3 px-5 py-5 transition-colors duration-150 hover:bg-muted/60 sm:flex-row sm:items-center">
          <span className="min-w-0"><span className="block text-sm font-bold">{order.code} · {order.customerName}</span><span className="mt-1 block text-xs text-muted-foreground">{order.lines.length} item{order.lines.length === 1 ? "" : "s"} · {formatNaira(orderTotal(order))} · {formatDayTime(order.createdAt, today)}</span></span><span className="shrink-0"><OrderStatusBadge status={order.status} /></span>
        </Link>)}</div> : <EmptyState icon={ClipboardList} title="No orders yet" detail="Your customer orders will appear here." />}
      </Panel>

      <Panel title="Recent activity" subtitle="Recent actions from your account">
        {recentActivity.length ? <div className="divide-y divide-border">{recentActivity.map((event) => <div key={event.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-5"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{event.action.replaceAll("_", " ")}</p><p className="mt-1 break-words text-xs text-muted-foreground">{event.subject}</p></div><span className="text-xs text-muted-foreground">{formatDayTime(event.createdAt, today)}</span></div>)}</div> : <EmptyState title="No recent activity" detail="Your sales and payment activity will appear here." />}
      </Panel>

      <Panel title="Recent sales" subtitle="Your latest recorded sales" action={<Button asChild variant="ghost" className="min-h-12"><Link to="/sales">View all</Link></Button>}>
        {recentSales.length ? <>
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[620px] text-left"><thead><tr><th className="px-5 py-4">Product</th><th className="px-5 py-4 text-right">Qty</th><th className="px-5 py-4 text-right">Revenue</th><th className="px-5 py-4 text-right">Date</th></tr></thead><tbody>{recentSales.map((sale) => <tr key={sale.id} className="border-t border-border text-sm"><td className="px-5 py-5 font-semibold">{product(sale.productId)}</td><td className="px-5 py-5 text-right tabular-nums">{sale.quantity}</td><td className="px-5 py-5 text-right font-bold tabular-nums">{formatNaira(saleTotal(sale))}</td><td className="px-5 py-5 text-right text-muted-foreground">{formatDayTime(sale.createdAt, today)}</td></tr>)}</tbody></table></div>
          <div className="divide-y divide-border md:hidden">{recentSales.map((sale) => <article key={sale.id} className="space-y-3 px-5 py-5"><p className="text-sm font-bold">{product(sale.productId)}</p><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Qty {sale.quantity} · {formatDayTime(sale.createdAt, today)}</p><span className="text-base font-bold tabular-nums">{formatNaira(saleTotal(sale))}</span></div></article>)}</div>
        </> : <EmptyState icon={ShoppingCart} title="No sales yet" detail="Completed customer sales will appear here." />}
      </Panel>
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShoppingCart aria-hidden className="size-3" />Figures include completed sales only.</p>
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 flex gap-3 border-t border-border bg-background p-3 md:static md:justify-end md:border-0 md:bg-transparent md:p-0">
        <Button className="min-h-14 min-w-0 flex-1 px-3 md:flex-none md:px-5" onClick={() => setOrderOpen(true)}><Plus aria-hidden className="size-4" />New order</Button>
        <Button variant="secondary" className="min-h-14 min-w-0 flex-1 whitespace-normal px-3 text-left leading-tight md:flex-none md:px-5" asChild><Link to="/customers"><MapPin aria-hidden className="size-4" /><span>Check in at a customer</span></Link></Button>
      </div>
      <PlaceOrderDialog open={orderOpen} onOpenChange={setOrderOpen} db={db} scope={scope} />
    </div>
  </AppShell>;
}

function Amount({ label, amount, icon }: { label: string; amount: number; icon: ReactNode }) {
  return <div className="min-w-0"><div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{label}</p>{icon}</div><p className="mt-3 break-words text-xl font-bold tabular-nums">{formatNaira(amount)}</p></div>;
}
