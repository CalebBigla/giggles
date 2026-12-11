import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CalendarClock,
  ClipboardList,
  Hourglass,
  Layers,
  Package,
  PackageX,
  ShoppingBag,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { CountUp } from "@/components/count-up";
import { CornerLink, DashCard, SyncBadge } from "@/components/dashboards/dash-card";
import { ExpiryBadge } from "@/components/expiry/expiry-widgets";
import { StatusBadge } from "@/components/kit/status-badge";
import { EmptyState, ErrorState, MetricCard, StockStatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { orderTotal, useCustomerOrders } from "@/hooks/use-orders";
import { isUnconfirmedWalkIn, saleTotal } from "@/lib/calculations";
import { getExpirySummary } from "@/lib/expiry-calculations";
import { showBranches } from "@/lib/features";
import {
  formatCompactNaira,
  formatDate,
  formatDayTime,
  formatNaira,
  formatNumber,
} from "@/lib/format";
import { getInventoryRows, getInventorySummary } from "@/lib/inventory-calculations";
import { warehouseToday } from "@/lib/operational-dashboard";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { OperationalSkeleton } from "./operational-dashboard-ui";

/*
 * The storekeeper's home, in the same card design as the rep's Today and the Money desk.
 * Top to bottom: header with sync badge, the orders-to-fulfil hero, stock tiles, the
 * fulfil queue, low stock, warehouse sales today and expiring batches. Every figure
 * comes from the same calculations as before; only the layout changed.
 */

const hoursSince = (iso: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(iso)) / 3600000));
const formatWait = (h: number) =>
  h >= 48 ? `${Math.floor(h / 24)} days` : h >= 1 ? `${h}h` : "under an hour";

export function StorekeeperDashboard() {
  const { db, isLoading, error } = useLiveWorkspace({ batches: true });
  const { data: orders = [], isLoading: loadingOrders, error: ordersError } = useCustomerOrders();
  const scope = getAccessScope(db, useCurrentUserId());
  const today = db.tenant.referenceDate;
  const branchName = db.branches.find((b) => b.id === scope.user.branchId)?.name;
  const failure = error ?? ordersError;

  if (failure || isLoading || loadingOrders)
    return (
      <AppShell title="Stock control">
        <div className="operational-dashboard">
          {failure ? <ErrorState error={failure} /> : <OperationalSkeleton />}
        </div>
      </AppShell>
    );

  const summary = getInventorySummary(db, { branchIds: scope.branchIds });
  const rows = getInventoryRows(db, { branchIds: scope.branchIds });
  const available = rows.reduce((s, r) => s + r.available, 0);
  const attention = rows
    .filter((r) => r.status !== "in_stock")
    .sort((a, b) => a.available - b.available)
    .slice(0, 6);
  const pending = orders
    .filter(
      (o) => o.status === "pending" && (!scope.branchIds || scope.branchIds.includes(o.branchId)),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pendingValue = pending.reduce((s, o) => s + orderTotal(o), 0);
  const now = Date.now();
  const oldestWait = pending[0] ? hoursSince(pending[0].createdAt, now) : 0;
  const warehouse = warehouseToday(db.sales, db.customerPayments, scope.user.id, today);
  const walkInsWaiting = warehouse.sales.filter(isUnconfirmedWalkIn);
  const expiry = getExpirySummary(db, scope.branchIds);

  const name = (id: string) => db.users.find((u) => u.id === id)?.name ?? "—";
  const product = (id: string) => db.products.find((p) => p.id === id)?.name ?? "—";
  const customer = (id: string | undefined | null) =>
    db.customers.find((c) => c.id === id)?.name ?? "Walk-in";
  const firstName = (scope.user.name ?? "").split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <AppShell title="Stock control">
      <div className="rise-in mx-auto max-w-6xl space-y-4 pb-28 sm:space-y-5 md:pb-0">
        {/* ---- Header ---- */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {greeting}, {firstName}
            </h1>
            <p className="mt-1 text-label text-muted-foreground">
              {formatDate(today)}
              {branchName && showBranches() ? ` · ${branchName}` : ""} ·{" "}
              {formatNumber(pending.length)} order
              {pending.length === 1 ? "" : "s"} waiting
            </p>
          </div>
          <SyncBadge />
        </header>

        {/* ---- Orders to fulfil hero ---- */}
        <section
          aria-labelledby="store-queue"
          className="rounded-[14px] border border-primary/25 bg-gradient-to-br from-primary-soft via-primary-soft/60 to-card p-5 shadow-panel sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="store-queue" className="text-label font-medium text-muted-foreground">
              Orders to fulfil
            </p>
            {pending.length > 0 ? (
              <StatusBadge tone={oldestWait >= 24 ? "warning" : "info"}>
                Oldest waiting {formatWait(oldestWait)}
              </StatusBadge>
            ) : (
              <StatusBadge tone="success">Queue clear</StatusBadge>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <p className="text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums sm:text-[2.75rem]">
              <CountUp text={formatNumber(pending.length)} />
            </p>
            <Button asChild className="min-h-12 sm:min-h-9">
              <Link to="/orders" search={{ status: "pending" }}>
                <ClipboardList />
                Fulfil orders
              </Link>
            </Button>
          </div>
          <p className="mt-3 text-caption text-muted-foreground">
            {formatNaira(pendingValue)} of stock held for sales reps · oldest first below
          </p>
        </section>

        {/* ---- Stock tiles ---- */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <MetricCard
            icon={Package}
            tone="brand"
            label="Products"
            value={formatNumber(summary.products)}
            detail={showBranches() ? "Managed at this branch" : "Managed in the warehouse"}
          />
          <MetricCard
            icon={Layers}
            tone="success"
            label="Stock units"
            value={formatNumber(available)}
            detail="Available, excluding held orders"
          />
          <MetricCard
            icon={AlertTriangle}
            tone="warning"
            label="Low stock"
            value={formatNumber(summary.low)}
            detail="At or below threshold"
          />
          <MetricCard
            icon={PackageX}
            tone="danger"
            label="Out of stock"
            value={formatNumber(summary.out)}
            detail="Zero available units"
          />
        </div>

        {/* ---- Queue and low stock ---- */}
        <div className="grid gap-4 lg:grid-cols-2">
          <DashCard
            title="Fulfil queue"
            meta={
              pending.length
                ? `${pending.length} waiting · ${formatCompactNaira(pendingValue)}`
                : undefined
            }
            action={<CornerLink to="/orders" search={{ status: "pending" }} label="Open orders" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {pending.length ? (
              <ul className="divide-y divide-border">
                {pending.slice(0, 6).map((o) => {
                  const wait = hoursSince(o.createdAt, now);
                  return (
                    <li key={o.id}>
                      <Link
                        to="/orders"
                        search={{ status: "pending" }}
                        className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{o.customerName}</span>
                          <span className="block truncate text-caption text-muted-foreground">
                            {o.code} · {name(o.repId)} ·{" "}
                            {o.lines
                              .map((l) => `${product(l.productId)} × ${formatNumber(l.quantity)}`)
                              .join(", ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-semibold tabular-nums">
                            {formatCompactNaira(orderTotal(o))}
                          </span>
                          <span
                            className={`block text-caption tabular-nums ${wait >= 24 ? "text-warning" : "text-muted-foreground"}`}
                          >
                            {formatDayTime(o.createdAt, today)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="You're all caught up"
                detail="No orders waiting to be fulfilled."
              />
            )}
          </DashCard>

          <DashCard
            title="Low stock"
            meta={summary.low + summary.out ? `${summary.low} low · ${summary.out} out` : undefined}
            action={<CornerLink to="/inventory" label="Open inventory" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {attention.length ? (
              <ul className="divide-y divide-border">
                {attention.map((r) => (
                  <li key={r.record.id}>
                    <Link
                      to="/inventory/$inventoryId"
                      params={{ inventoryId: r.record.id }}
                      className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.product.name}</span>
                        <span className="block truncate text-caption text-muted-foreground">
                          <strong className="tabular-nums text-foreground">
                            {formatNumber(r.available)}
                          </strong>{" "}
                          available · threshold {formatNumber(r.record.lowStockThreshold)}
                        </span>
                      </span>
                      <span className="shrink-0">
                        <StockStatusBadge status={r.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Package} title="All products are above their thresholds" />
            )}
          </DashCard>
        </div>

        {/* ---- Warehouse sales today and expiry ---- */}
        <div className="grid gap-4 lg:grid-cols-2">
          <DashCard
            title="Warehouse sales today"
            meta="Your own sales and payments"
            action={<CornerLink to="/sales" label="Open sales" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            <dl className="mx-2 mb-2 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border">
              {[
                { label: "Goods out", value: warehouse.revenue, tone: "" },
                { label: "Confirmed", value: warehouse.confirmed, tone: "text-success" },
                {
                  label: "Awaiting",
                  value: warehouse.awaiting,
                  tone: warehouse.awaiting ? "text-warning" : "",
                },
              ].map((t) => (
                <div key={t.label} className="bg-card px-3 py-3">
                  <dt className="text-caption text-muted-foreground">{t.label}</dt>
                  <dd className={`mt-1 truncate font-semibold tabular-nums ${t.tone}`}>
                    {formatCompactNaira(t.value)}
                  </dd>
                </div>
              ))}
            </dl>
            {warehouse.sales.length || warehouse.payments.length ? (
              <ul className="divide-y divide-border">
                {warehouse.sales.map((s) => (
                  <li key={s.id} className="flex min-h-14 items-center gap-3 px-2 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{customer(s.customerId)}</span>
                      <span className="block truncate text-caption text-muted-foreground">
                        {product(s.productId)} · {formatNumber(s.quantity)} units
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-semibold tabular-nums">
                        {formatNaira(saleTotal(s))}
                      </span>
                      {isUnconfirmedWalkIn(s) && (
                        <StatusBadge tone={s.moneyStatus === "declined" ? "danger" : "warning"}>
                          {s.moneyStatus === "declined" ? "Declined" : "Awaiting accountant"}
                        </StatusBadge>
                      )}
                    </span>
                  </li>
                ))}
                {warehouse.payments.map((p) => (
                  <li key={p.id} className="flex min-h-14 items-center gap-3 px-2 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{customer(p.customerId)}</span>
                      <span className="block truncate text-caption capitalize text-muted-foreground">
                        {p.method} payment
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-semibold tabular-nums">{formatNaira(p.amount)}</span>
                      <StatusBadge tone={p.status === "confirmed" ? "success" : "warning"}>
                        {p.status === "confirmed" ? "Confirmed" : "Awaiting accountant"}
                      </StatusBadge>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={ShoppingBag}
                title="No warehouse sales or payments today"
                detail="Your own warehouse activity appears here."
              />
            )}
            {walkInsWaiting.length > 0 && (
              <p className="mx-2 mt-2 flex items-center gap-2 text-caption text-muted-foreground">
                <Hourglass className="size-3.5 shrink-0" aria-hidden />
                Walk-in sales count once the accountant confirms the money.
              </p>
            )}
          </DashCard>

          <DashCard
            title="Expiring soon"
            meta={`Next ${db.tenant.expiryAlertMonths} months and expired`}
            action={<CornerLink to="/inventory" label="Open inventory" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            <dl className="mx-2 mb-2 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-border bg-border">
              {[
                { label: "Expired", value: expiry.expired, tone: "text-destructive" },
                { label: "≤ 1 mo", value: expiry.oneMonth, tone: "text-destructive" },
                { label: "≤ 3 mo", value: expiry.threeMonths, tone: "text-warning" },
                { label: "Later", value: expiry.sixMonths, tone: "" },
              ].map((t) => (
                <div key={t.label} className="bg-card px-3 py-3">
                  <dt className="truncate text-caption text-muted-foreground">{t.label}</dt>
                  <dd className={`mt-1 font-semibold tabular-nums ${t.value ? t.tone : ""}`}>
                    {formatNumber(t.value)}
                  </dd>
                </div>
              ))}
            </dl>
            {expiry.alerts.length ? (
              <ul className="divide-y divide-border">
                {expiry.alerts.slice(0, 5).map((a) => (
                  <li key={a.batch.id} className="flex min-h-14 items-center gap-3 px-2 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.productName}</span>
                      <span className="block truncate text-caption text-muted-foreground">
                        Batch {a.batch.batchNumber} · {formatNumber(a.batch.quantityRemaining)} left
                        {showBranches() ? ` · ${a.branchName}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0">
                      <ExpiryBadge db={db} expiryDate={a.batch.expiryDate} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={CalendarClock}
                title="Nothing expiring soon"
                detail="No batches fall inside the alert window."
              />
            )}
          </DashCard>
        </div>

        {/* ---- Thumb-zone actions on the phone ---- */}
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-2 gap-3 border-t border-border bg-background/95 p-3 backdrop-blur md:hidden">
          <Button asChild className="min-h-12">
            <Link to="/orders" search={{ status: "pending" }}>
              <ClipboardList />
              Fulfil orders
            </Link>
          </Button>
          <Button asChild variant="secondary" className="min-h-12">
            <Link to="/inventory">
              <Package />
              Inventory
            </Link>
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
