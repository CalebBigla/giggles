/**
 * PARKED (Phase 1): nothing imports this file. Kept on purpose, not deleted, so it can
 * be brought back. See docs/TEMPLATE_LEFTOVERS.md.
 */
import { Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { CornerLink } from "@/components/dashboards/owner-overview";
import { Widget, WidgetState, pct } from "@/components/dashboards/widgets";
import { outcomeLabel } from "@/components/visits/visit-panel";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { useBusinessToday } from "@/hooks/use-global-filters";
import { useOpenVisit, useVisitsForDay } from "@/hooks/use-visits";
import { useSalesByRep } from "@/hooks/use-sales";
import { useTargets } from "@/hooks/use-targets";
import { useCustomers } from "@/hooks/use-customers";
import { useAllCustomerPayments } from "@/hooks/use-customer-payments";
import { usePayments } from "@/hooks/use-payments";
import { useCustomerOrders } from "@/hooks/use-orders";
import { customerBalances, repToRemit, saleValue } from "@/lib/dashboard-metrics";
import { formatCompactNaira, formatNaira, formatPercent, formatTime } from "@/lib/format";

/** Sales rep: today's route first, then the month against target, cash to pay in and who owes. Built for a phone. */
export function RepDay() {
  const { user } = useAuth();
  const me = user?.id ?? "";
  const today = useBusinessToday();
  const month = today.slice(0, 7);
  const visits = useVisitsForDay(today);
  const open = useOpenVisit();
  const sales = useSalesByRep(me);
  const targets = useTargets(user?.tenantId ?? "", { month, userId: me });
  const customers = useCustomers();
  const payments = useAllCustomerPayments();
  const payIns = usePayments();
  const orders = useCustomerOrders();

  const mine = sales.data ?? [];
  const monthValue = mine.filter((s) => s.saleDate.slice(0, 7) === month).reduce((a, s) => a + saleValue(s), 0);
  const todayValue = mine.filter((s) => s.saleDate === today).reduce((a, s) => a + saleValue(s), 0);
  const target = targets.data?.[0]?.amount ?? 0;
  const progress = target ? pct(monthValue, target) : 0;
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const dayOfMonth = Number(today.slice(8, 10));
  const expected = target ? (target * dayOfMonth) / daysInMonth : 0;
  const remit = repToRemit(me, payments.data ?? [], payIns.data ?? []);
  const mineCustomers = (customers.data ?? []).filter((c) => c.assignedRepId === me);
  const balances = customerBalances(mine, payments.data ?? []);
  const owing = mineCustomers.map((c) => ({ c, owed: balances.get(c.id) ?? 0 })).filter((x) => x.owed > 0).sort((a, b) => b.owed - a.owed);
  const nameOf = new Map((customers.data ?? []).map((c) => [c.id, c.name]));
  const toAck = (orders.data ?? []).filter((o) => o.repId === me && o.status === "fulfilled").length;
  const todays = visits.data ?? [];

  return (
    <AppShell title="My day">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Today's route, the rep's first job. */}
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">Today</p>
              <p className="truncate text-xl font-bold tabular-nums">{formatNaira(todayValue)} <span className="text-label font-medium text-muted-foreground">sold · {todays.length} visits</span></p>
            </div>
            <Button asChild><Link to="/visits"><MapPin />{open.data ? "Current visit" : "Check in"}</Link></Button>
          </div>
          {open.data && <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-label text-warning">At {nameOf.get(open.data.customerId) ?? "a customer"} since {formatTime(open.data.checkInAt)} — check out when done.</p>}
          {todays.length > 0 && (
            <ol className="mt-3 divide-y divide-border border-t border-border">
              {todays.map((v) => (
                <li key={v.id} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-label">
                  <span className="tabular-nums text-muted-foreground">{formatTime(v.checkInAt)}</span>
                  <span className="truncate">{nameOf.get(v.customerId) ?? "Customer"}</span>
                  <span className={`text-caption ${v.outcome === "order_taken" ? "font-semibold text-success" : "text-muted-foreground"}`}>{v.outcome ? outcomeLabel[v.outcome] : "In progress"}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <Widget label="Month target" meta={target ? `${formatCompactNaira(target)} for ${month}` : "No target set"}>
            <WidgetState loading={sales.isLoading || targets.isLoading} error={sales.error} empty={false} emptyText="">
              <p className="text-2xl font-bold tabular-nums">{formatNaira(monthValue)}</p>
              <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${monthValue >= expected ? "bg-success" : "bg-primary"}`} style={{ width: `${Math.min(100, progress)}%` }} />
                {target > 0 && <span aria-hidden className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `${Math.min(100, pct(expected, target))}%` }} />}
              </div>
              <p className="mt-2 text-caption text-muted-foreground">
                {target ? <>{formatPercent(progress, 0)} reached · {monthValue >= expected ? "ahead of" : `${formatCompactNaira(expected - monthValue)} behind`} pace for day {dayOfMonth}</> : "Ask your manager to set one."}
              </p>
            </WidgetState>
          </Widget>
          <Widget label="Cash to pay in" action={<CornerLink to="/payment" />}>
            <p className={`text-2xl font-bold tabular-nums ${remit > 0 ? "text-warning" : ""}`}>{formatNaira(remit)}</p>
            <p className="mt-1 text-caption text-muted-foreground">Collected from customers, not yet paid to your manager.</p>
            {toAck > 0 && <Link to="/orders" className="mt-3 block rounded-lg bg-muted px-3 py-2 text-label font-semibold">{toAck} order{toAck > 1 ? "s" : ""} on the way: confirm delivery →</Link>}
          </Widget>
        </div>

        <Widget label="Customers who owe" meta={`${owing.length} of your ${mineCustomers.length} customers`} bodyClassName="px-2 pb-2" action={<CornerLink to="/customers" />}>
          <WidgetState loading={customers.isLoading || payments.isLoading} error={customers.error} empty={!owing.length} emptyText="Every account is settled.">
            <ul className="divide-y divide-border">
              {owing.slice(0, 8).map(({ c, owed }) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-2 py-2 text-label">
                  <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-caption text-muted-foreground">{c.address}</span></span>
                  <span className="font-semibold tabular-nums text-warning">{formatCompactNaira(owed)}</span>
                </li>
              ))}
            </ul>
          </WidgetState>
        </Widget>
      </div>
    </AppShell>
  );
}
