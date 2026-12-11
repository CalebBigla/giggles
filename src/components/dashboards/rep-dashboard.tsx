import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Banknote,
  CircleCheck,
  ClipboardList,
  Clock,
  HandCoins,
  MapPin,
  Plus,
  ShoppingCart,
  Users,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { CountUp } from "@/components/count-up";
import { CornerLink, DashCard, SyncBadge } from "@/components/dashboards/dash-card";
import { OperationalSkeleton } from "./operational-dashboard-ui";
import { OrderStatusBadge } from "@/components/orders/orders-page";
import { PlaceOrderDialog } from "@/components/orders/place-order-dialog";
import { outcomeLabel } from "@/lib/visits";
import { CheckOutDialog } from "@/components/visits/visit-flow";
import { ordersInVisit } from "@/lib/visits";
import { EmptyState, ErrorState, MetricCard, UserAvatar } from "@/components/shared";
import { StatusBadge } from "@/components/kit/status-badge";
import { ConfirmDialog } from "@/components/kit/confirm-dialog";
import { toast } from "sonner";
import { useRemitCash } from "@/hooks/use-customer-payments";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { Button } from "@/components/ui/button";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { orderTotal, useCustomerOrders } from "@/hooks/use-orders";
import { useOpenVisit, useVisitsForDay } from "@/hooks/use-visits";
import { getRepTargetProgress, getSalesRevenue } from "@/lib/calculations";
import {
  getAwaitingForRep,
  getConfirmedSalesForRep,
  isConfirmedMoney,
  paymentRepId,
} from "@/lib/confirmed-sales";
import { daysInMonth, monthOf } from "@/lib/dates";
import { FEATURES } from "@/lib/features";
import { getOwedOnDeliveries } from "@/lib/customer-calculations";
import {
  formatCompactNaira,
  formatDate,
  formatDayTime,
  formatMonth,
  formatNaira,
  formatNumber,
  formatPercent,
  formatTime,
} from "@/lib/format";
import { getDebtors, getRepCashHeld, getRepCollected } from "@/lib/money-desk";
import { getAccessScope, useCurrentUserId } from "@/lib/session";

/*
 * The sales rep's home (redesigned in Phase 3c), phone first, in the same design as the
 * Money desk. Top to bottom, as in the brief's "Rep / Today": header with sync badge,
 * the visit button (or the open visit), the target on confirmed sales, today's tiles,
 * cash with you, today's visits, customers who owe, my orders and payment confirmations.
 * Every figure comes from existing rows; no business calculation changes here.
 */

export function RepDashboard() {
  const { isLoading, error } = useLiveWorkspace({ activities: true });
  if (isLoading || error)
    return (
      <AppShell title="Today">
        <div className="operational-dashboard">
          {error ? <ErrorState error={error} /> : <OperationalSkeleton rep />}
        </div>
      </AppShell>
    );
  return <RepDashboardContent />;
}

const minutesBetween = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60000));
const formatMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);

/** Re-render every 30 seconds so the open-visit timer moves. */
function useNow() {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date().toISOString()), 30000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function RepDashboardContent() {
  const { db } = useLiveWorkspace({ activities: true });
  const scope = getAccessScope(db, useCurrentUserId());
  const [orderOpen, setOrderOpen] = useState(false);
  const [checkOutOpen, setCheckOutOpen] = useState(false);
  const [remitOpen, setRemitOpen] = useState(false);
  const remit = useRemitCash();
  const remitKey = useIdempotencyKey(remitOpen);
  const { data: orders = [], isLoading: loadingOrders, error: ordersError } = useCustomerOrders();
  const repId = scope.user.id;
  const today = db.tenant.referenceDate;
  const month = monthOf(today);
  const visits = useVisitsForDay(today);
  const open = useOpenVisit();
  const now = useNow();

  const d = useMemo(() => {
    const monthSoFar = { from: `${month}-01`, to: today };
    const progress = getRepTargetProgress(db, repId, month);
    const dayOfMonth = Number(today.slice(8, 10));
    const expected = progress.target ? (progress.target * dayOfMonth) / daysInMonth(month) : 0;
    const myOrders = orders.filter((o) => o.repId === repId);
    const ordersToday = myOrders.filter(
      (o) =>
        o.createdAt.slice(0, 10) === today && o.status !== "cancelled" && o.status !== "voided",
    );
    const collectedToday = db.customerPayments.filter(
      (p) =>
        p.tenantId === db.tenant.id &&
        p.receivedBy === repId &&
        p.paymentDate === today &&
        p.status !== "declined",
    );
    const confirmations = db.customerPayments
      .filter(
        (p) =>
          p.tenantId === db.tenant.id && isConfirmedMoney(db, p) && paymentRepId(db, p) === repId,
      )
      .sort((a, b) =>
        (b.confirmedAt ?? b.submittedAt).localeCompare(a.confirmedAt ?? a.submittedAt),
      )
      .slice(0, 5);
    return {
      progress,
      expected,
      confirmedMonth: getConfirmedSalesForRep(db, repId, monthSoFar),
      confirmedToday: getConfirmedSalesForRep(db, repId, { from: today, to: today }),
      awaiting: getAwaitingForRep(db, repId),
      owed: getOwedOnDeliveries(db, { repId }),
      suppliedMonth: getSalesRevenue(db, { repId, range: monthSoFar }),
      cashHeld: getRepCashHeld(db, repId),
      toRemit: getRepCollected(db, repId),
      myOrders,
      ordersToday,
      ordersTodayValue: ordersToday.reduce((s, o) => s + orderTotal(o), 0),
      toAcknowledge: myOrders.filter((o) => o.status === "fulfilled").length,
      collectedToday: collectedToday.reduce((s, p) => s + p.amount, 0),
      collectedCount: collectedToday.length,
      debtors: getDebtors(db, scope, today),
      confirmations,
    };
  }, [db, orders, repId, month, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const myVisits = (visits.data ?? [])
    .filter((v) => v.repId === repId)
    .sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
  const visitMinutes = myVisits.reduce(
    (s, v) => s + minutesBetween(v.checkInAt, v.checkOutAt ?? now),
    0,
  );
  const customerName = (id: string) => db.customers.find((c) => c.id === id)?.name ?? "Customer";
  const firstName = (scope.user.name ?? "").split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  // Target progress uses the same rule as targets (confirmed sales unless the flag is off).
  const achieved = d.progress.revenue;
  const reached = d.progress.target ? (achieved / d.progress.target) * 100 : 0;
  const ahead = achieved >= d.expected;
  const openVisit = open.data;
  const remitTotal = d.toRemit.reduce((s, p) => s + p.amount, 0);
  const owedTotal = d.debtors.reduce((s, x) => s + x.owed, 0);
  // Migration 0070: the Accountant records the money, so a rep sees what they owe on
  // their deliveries; the old "Cash with you / Remit" shows only while some is left.
  const byAccountant = !FEATURES.repRecordsCash;
  const showCashWithYou = !byAccountant || d.cashHeld > 0 || d.awaiting > 0;

  return (
    <AppShell title="Today">
      <div className="rise-in mx-auto max-w-6xl space-y-4 pb-28 sm:space-y-5 md:pb-0">
        {/* ---- 1. Header ---- */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {greeting}, {firstName}
            </h1>
            <p className="mt-1 text-label text-muted-foreground">
              {formatDate(today)} · {formatNumber(myVisits.length)} visit
              {myVisits.length === 1 ? "" : "s"} today
            </p>
          </div>
          <SyncBadge />
        </header>

        {/* ---- 2. The main button, or the open visit ---- */}
        {openVisit ? (
          <section
            aria-label="Visit in progress"
            className="flex flex-col gap-3 rounded-[14px] border border-warning/40 bg-warning-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="relative flex size-3 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-warning opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-3 rounded-full bg-warning" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">At {customerName(openVisit.customerId)}</p>
                <p className="text-caption text-muted-foreground">
                  Since {formatTime(openVisit.checkInAt)} ·{" "}
                  {formatMinutes(minutesBetween(openVisit.checkInAt, now))}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button className="min-h-12 sm:min-h-9" onClick={() => setOrderOpen(true)}>
                <Plus />
                Raise order
              </Button>
              <Button
                variant="secondary"
                className="min-h-12 sm:min-h-9"
                onClick={() => setCheckOutOpen(true)}
              >
                Check out
              </Button>
            </div>
          </section>
        ) : (
          <Button asChild className="min-h-14 w-full text-base sm:w-auto sm:px-6">
            <Link to="/visits">
              <MapPin />
              Start a visit
            </Link>
          </Button>
        )}

        {/* ---- 3. Target on confirmed sales ---- */}
        <section
          aria-labelledby="rep-target"
          className="rounded-[14px] border border-primary/25 bg-gradient-to-br from-primary-soft via-primary-soft/60 to-card p-5 shadow-panel sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="rep-target" className="text-label font-medium text-muted-foreground">
              {FEATURES.confirmedSalesTargets ? "Confirmed sales" : "Sales"} · {formatMonth(month)}
            </p>
            {d.progress.target > 0 && (
              <StatusBadge tone={ahead ? "success" : "warning"}>
                {ahead
                  ? "Ahead of pace"
                  : `${formatCompactNaira(d.expected - achieved)} behind pace`}
              </StatusBadge>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <p className="text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums sm:text-[2.75rem]">
              <CountUp text={formatNaira(achieved)} />
            </p>
            <p className="text-label text-muted-foreground">
              {d.progress.target ? (
                <>
                  of{" "}
                  <strong className="tabular-nums text-foreground">
                    {formatNaira(d.progress.target)}
                  </strong>{" "}
                  ·{" "}
                  <strong className="tabular-nums text-primary">{formatPercent(reached, 0)}</strong>
                </>
              ) : (
                "No target set yet. Ask your manager."
              )}
            </p>
          </div>
          {d.progress.target > 0 && (
            <div
              className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-card/80"
              role="progressbar"
              aria-label="Sales against target"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, reached))}
            >
              <div
                className="fill-slide h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{ width: `${Math.min(100, reached)}%` }}
              />
              <span
                aria-hidden="true"
                className="absolute inset-y-0 w-0.5 bg-foreground/60"
                style={{ left: `${Math.min(100, (d.expected / d.progress.target) * 100)}%` }}
              />
            </div>
          )}
          <p className="mt-3 text-caption text-muted-foreground">
            {byAccountant
              ? `${formatNaira(d.owed.total)} owed on your deliveries`
              : `${formatNaira(d.awaiting)} awaiting the accountant`}{" "}
            · {formatNaira(d.suppliedMonth)} supplied this month
          </p>
        </section>

        {/* ---- 4. Today ---- */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          <MetricCard
            icon={MapPin}
            tone="brand"
            label="Visits today"
            value={formatNumber(myVisits.length)}
            detail={
              myVisits.length ? `${formatMinutes(visitMinutes)} with customers` : "No visits yet"
            }
          />
          <MetricCard
            icon={ShoppingCart}
            tone="violet"
            label="Orders today"
            value={formatNumber(d.ordersToday.length)}
            detail={
              d.ordersToday.length ? `${formatNaira(d.ordersTodayValue)} raised` : "None raised yet"
            }
          />
          {byAccountant ? (
            <MetricCard
              icon={Banknote}
              tone="success"
              label="Confirmed today"
              value={formatNaira(d.confirmedToday)}
              detail="Money the accountant recorded for your customers"
            />
          ) : (
            <MetricCard
              icon={Banknote}
              tone="success"
              label="Cash collected today"
              value={formatNaira(d.collectedToday)}
              detail={`${formatNumber(d.collectedCount)} payment${d.collectedCount === 1 ? "" : "s"} · ${formatCompactNaira(d.confirmedToday)} confirmed`}
            />
          )}
        </div>

        {/* ---- 5a. Owed on your deliveries (0070) ---- */}
        {byAccountant && (
          <section
            aria-label="Owed on your deliveries"
            className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-6"
          >
            <div className="flex min-w-0 items-center gap-4">
              <span className="metric-icon metric-icon-warning shrink-0">
                <HandCoins className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-label font-medium text-muted-foreground">
                  Owed on your deliveries
                </p>
                <p
                  className={`text-2xl font-bold tabular-nums ${d.owed.total > 0 ? "text-warning" : ""}`}
                >
                  <CountUp text={formatNaira(d.owed.total)} />
                </p>
                <p className="text-caption text-muted-foreground">
                  {d.owed.count
                    ? `${formatNumber(d.owed.count)} delivered order${d.owed.count === 1 ? "" : "s"} not yet paid. Hand any cash to the accountant: it comes off here, and counts as your sales, once she records it.`
                    : "All your deliveries are paid."}
                </p>
              </div>
            </div>
            <Button asChild variant="secondary" className="min-h-12 sm:min-h-9">
              <Link to="/customers">My customers</Link>
            </Button>
          </section>
        )}
        {/* ---- 5. Cash with you (switched off with FEATURES.repRecordsCash, 0070) ---- */}
        {showCashWithYou && (
          <section
            aria-label="Cash with you"
            className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-6"
          >
            <div className="flex min-w-0 items-center gap-4">
              <span className="metric-icon metric-icon-warning shrink-0">
                <HandCoins className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-label font-medium text-muted-foreground">Cash with you</p>
                <p
                  className={`text-2xl font-bold tabular-nums ${d.cashHeld > 0 ? "text-warning" : ""}`}
                >
                  <CountUp text={formatNaira(d.cashHeld)} />
                </p>
                <p className="text-caption text-muted-foreground">
                  {d.cashHeld > 0
                    ? "Remit it to the accountant. It counts as your sales once confirmed."
                    : "Nothing to remit."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={d.awaiting > 0 ? "warning" : "success"}>
                {d.awaiting > 0
                  ? `${formatCompactNaira(d.awaiting)} awaiting confirmation`
                  : "All confirmed"}
              </StatusBadge>
              {remitTotal > 0 && (
                <Button className="min-h-12 sm:min-h-9" onClick={() => setRemitOpen(true)}>
                  <HandCoins />
                  Remit to accountant
                </Button>
              )}
              <Button asChild variant="secondary" className="min-h-12 sm:min-h-9">
                <Link to="/payment">My payments</Link>
              </Button>
            </div>
          </section>
        )}
        <ConfirmDialog
          open={remitOpen}
          onOpenChange={setRemitOpen}
          tone="primary"
          title={`Remit ${formatNaira(remitTotal)} to the accountant?`}
          description={`Hand the cash to the accountant now. ${d.toRemit.length} payment${d.toRemit.length === 1 ? "" : "s"} move to "Awaiting confirmation"; each comes off the customer's debt, and counts as your sales, once the accountant confirms it.`}
          confirmLabel="Remit cash"
          onConfirm={async () => {
            const r = await remit.mutateAsync({
              p_payment_ids: d.toRemit.map((p) => p.id),
              p_idempotency_key: remitKey,
            });
            toast.success(`${formatNaira(Number(r.total))} remitted`, {
              description: "The accountant has been told. You'll be notified when it is confirmed.",
            });
          }}
        />

        {/* ---- 6. Today's visits, 7. customers who owe ---- */}
        <div className="grid gap-4 lg:grid-cols-2">
          <DashCard
            title="Today's visits"
            meta={myVisits.length ? `${formatMinutes(visitMinutes)} in total` : undefined}
            action={<CornerLink to="/visits" label="Open visits" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {visits.error ? (
              <p className="px-2 py-6 text-caption text-muted-foreground">
                Visits are unavailable right now.
              </p>
            ) : myVisits.length ? (
              <ol className="divide-y divide-border">
                {myVisits.slice(0, 6).map((v) => (
                  <li
                    key={v.id}
                    className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-2 py-3"
                  >
                    <span className="text-caption tabular-nums text-muted-foreground">
                      {formatTime(v.checkInAt)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {customerName(v.customerId)}
                      </span>
                      <span className="block text-caption text-muted-foreground">
                        <Clock className="mr-1 inline size-3" aria-hidden />
                        {formatMinutes(minutesBetween(v.checkInAt, v.checkOutAt ?? now))}
                        {v.checkOutAt ? "" : " · in progress"}
                      </span>
                    </span>
                    {v.outcome ? (
                      <StatusBadge
                        tone={
                          v.outcome === "order_taken"
                            ? "success"
                            : v.outcome === "follow_up"
                              ? "info"
                              : "neutral"
                        }
                      >
                        {outcomeLabel[v.outcome]}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Open</StatusBadge>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={MapPin}
                title="No visits yet today"
                detail="Start a visit when you reach a shop."
              />
            )}
          </DashCard>

          <DashCard
            title="Customers who owe you"
            meta={
              d.debtors.length
                ? `${d.debtors.length} customer${d.debtors.length === 1 ? "" : "s"} · ${formatCompactNaira(owedTotal)}`
                : undefined
            }
            action={<CornerLink to="/customers" label="Open customers" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {d.debtors.length ? (
              <ul className="divide-y divide-border">
                {d.debtors.slice(0, 6).map((x) => (
                  <li key={x.customerId}>
                    <Link
                      to="/customers/$customerId"
                      params={{ customerId: x.customerId }}
                      className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                    >
                      <UserAvatar name={x.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{x.name}</span>
                        <span className="block truncate text-caption text-muted-foreground">
                          {x.lastPaid ? `Paid ${formatDate(x.lastPaid)}` : "No payment yet"}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums text-destructive">
                          {formatCompactNaira(x.owed)}
                        </span>
                        <span
                          className={`block text-caption tabular-nums ${x.oldestDays > 30 ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          {x.oldestDays} day{x.oldestDays === 1 ? "" : "s"}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={Users}
                title="Every account is settled"
                detail="Customers who owe you appear here, oldest debt shown."
              />
            )}
          </DashCard>
        </div>

        {/* ---- 9. My orders, 10. payment confirmations ---- */}
        <div className="grid gap-4 lg:grid-cols-2">
          <DashCard
            title="My orders"
            meta={d.toAcknowledge ? `${d.toAcknowledge} fulfilled, confirm delivery` : undefined}
            action={<CornerLink to="/orders" label="Open orders" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {ordersError ? (
              <div className="p-2">
                <ErrorState error={ordersError} />
              </div>
            ) : loadingOrders ? (
              <div role="status" aria-label="Loading orders" className="space-y-2 p-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 rounded-lg bg-muted" />
                ))}
              </div>
            ) : d.myOrders.length ? (
              <ul className="divide-y divide-border">
                {d.myOrders.slice(0, 6).map((o) => (
                  <li key={o.id}>
                    <Link
                      to="/orders"
                      search={o.status === "fulfilled" ? { status: "fulfilled" } : {}}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{o.customerName}</span>
                        <span className="block truncate text-caption text-muted-foreground">
                          {o.code} · {formatNaira(orderTotal(o))} ·{" "}
                          {formatDayTime(o.createdAt, today)}
                        </span>
                      </span>
                      <span className="shrink-0">
                        <OrderStatusBadge status={o.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No orders yet"
                detail="Orders you raise at a visit appear here."
              />
            )}
          </DashCard>

          <DashCard
            title="Payment confirmations"
            meta="Money the accountant confirmed for your customers"
            action={<CornerLink to="/payment" label="Open payments" />}
            bodyClassName="px-3 pb-3 sm:px-4"
          >
            {d.confirmations.length ? (
              <ul className="divide-y divide-border">
                {d.confirmations.map((p) => (
                  <li key={p.id} className="flex min-h-14 items-center gap-3 px-2 py-2.5">
                    <span className="metric-icon metric-icon-success shrink-0">
                      <CircleCheck className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {customerName(p.customerId)}'s {formatNaira(p.amount)}{" "}
                        {p.method === "cash" ? "cash" : "transfer"}
                      </span>
                      <span className="block truncate text-caption text-muted-foreground">
                        Confirmed{" "}
                        {p.confirmedAt
                          ? formatDayTime(p.confirmedAt, today)
                          : formatDate(p.paymentDate)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={CircleCheck}
                title="No confirmations yet"
                detail="When the accountant confirms a payment, it shows here."
              />
            )}
          </DashCard>
        </div>

        {/* ---- Thumb-zone actions on the phone ---- */}
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-2 gap-3 border-t border-border bg-background/95 p-3 backdrop-blur md:static md:flex md:justify-end md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <Button className="min-h-12 md:min-h-9" onClick={() => setOrderOpen(true)}>
            <Plus />
            New order
          </Button>
          <Button asChild variant="secondary" className="min-h-12 md:min-h-9">
            <Link to="/visits">
              <MapPin />
              {openVisit ? "Current visit" : "Check in"}
            </Link>
          </Button>
        </div>
        <PlaceOrderDialog open={orderOpen} onOpenChange={setOrderOpen} db={db} scope={scope} />
        {openVisit && (
          <CheckOutDialog
            open={checkOutOpen}
            onOpenChange={setCheckOutOpen}
            visit={openVisit}
            customerName={customerName(openVisit.customerId)}
            ordersRaised={ordersInVisit(orders, openVisit).length}
            cashCollected={0}
          />
        )}
      </div>
    </AppShell>
  );
}
