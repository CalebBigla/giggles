import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { TrendingDown, TrendingUp } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { AppShell } from "@/components/app-shell";
import { GlobalFilterBar } from "@/components/dashboards/global-filter-bar";
import { SalesTrend } from "@/components/dashboards/sales-trend";
import { CornerLink } from "@/components/dashboards/owner-overview";
import { WidgetState, change, pct } from "@/components/dashboards/widgets";
import { channelLabel } from "@/components/customers/channel-badge";
import { UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { useGlobalFilters } from "@/hooks/use-global-filters";
import { salesView, useSalesReport } from "@/hooks/use-giggles-reports";
import { useCustomers } from "@/hooks/use-customers";
import { useAllCustomerPayments } from "@/hooks/use-customer-payments";
import { usePayments } from "@/hooks/use-payments";
import { useSales } from "@/hooks/use-sales";
import { useUsers } from "@/hooks/use-users";
import { useTargets } from "@/hooks/use-targets";
import { useVisitsInRange } from "@/hooks/use-visits";
import { useCustomerOrders } from "@/hooks/use-orders";
import { usePendingApprovals } from "@/hooks/use-approvals";
import {
  customerBalances,
  receivables,
  repToRemit,
  visitConversion,
} from "@/lib/dashboard-metrics";
import {
  formatCompactNaira,
  formatNaira,
  formatNumber,
  formatPercent,
  formatShortDate,
} from "@/lib/format";

/*
 * Layout follows the approved UX Pilot design (Phase 2): the headline figure first,
 * then the two money cards, the trend with what waits on you, then each rep.
 * Figures and their calculations are unchanged (src/lib/dashboard-metrics.ts).
 */

/** A dashboard card: title, optional line under it, optional corner action. */
function Card({
  title,
  meta,
  action,
  children,
  className = "",
  bodyClassName = "px-5 pb-5 sm:px-6 sm:pb-6",
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`flex min-w-0 flex-col rounded-[14px] border border-border bg-card shadow-panel ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate text-section font-semibold">{title}</h2>
          {meta && <p className="mt-0.5 truncate text-caption text-muted-foreground">{meta}</p>}
        </div>
        {action}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** Skeleton the size of a figure, so nothing jumps when it loads. */
const Figure = ({
  loading,
  className,
  children,
}: {
  loading: boolean;
  className: string;
  children: ReactNode;
}) => (
  <p className={`tabular-nums tracking-tight ${className}`}>
    {loading ? (
      <span className="inline-block h-[0.9em] w-40 max-w-full animate-pulse rounded-md bg-muted align-middle" />
    ) : (
      children
    )}
  </p>
);

/** Thin progress bar; share is 0–100 (capped). */
const Bar = ({ share, className, label }: { share: number; className: string; label: string }) => (
  <div
    className="h-2 overflow-hidden rounded-full bg-muted"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(Math.min(100, share))}
  >
    <div
      className={`fill-slide h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${className}`}
      style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
    />
  </div>
);

/** A "Waiting on you" row: label and a count badge (tinted when something waits). */
function WaitingRow({
  to,
  label,
  count,
}: {
  to: "/payment" | "/approvals" | "/orders";
  label: string;
  count: number;
}) {
  return (
    <li>
      <Link
        to={to}
        className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 text-label transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="truncate">{label}</span>
        <span
          className={
            count
              ? "status min-w-7 justify-center status-warning tabular-nums"
              : "min-w-7 text-right text-caption tabular-nums text-muted-foreground"
          }
        >
          {count}
        </span>
      </Link>
    </li>
  );
}

/** Target progress colour: on target, on the way, behind. */
const progressTone = (p: number) =>
  p >= 100
    ? { bar: "bg-success", text: "text-success" }
    : p >= 60
      ? { bar: "bg-primary", text: "text-primary" }
      : { bar: "bg-destructive", text: "text-destructive" };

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

  // Sales = money the Accountant confirmed; goods delivered are "supplied" (brief 4.2).
  const view = salesView(sales.data);
  const prevView = salesView(prevSales.data);
  const confirmedBasis = view?.basis === "confirmed";
  const total = view?.total ?? 0;
  const supplied = sales.data?.total ?? 0;
  const delta = change(total, prevView?.total ?? 0);
  const channelOf = new Map((customers.data ?? []).map((c) => [c.id, c.channel]));
  const keep = (c: { channel: string }) => !filters.channel || c.channel === filters.channel;
  const balances = customerBalances(allSales.data ?? [], payments.data ?? []);
  const owed = receivables(balances, customers.data ?? [], keep);
  const visitRows = (visits.data ?? []).filter(
    (v) => !filters.channel || channelOf.get(v.customerId) === filters.channel,
  );
  const reps = (users.data ?? []).filter((u) => u.role === "sales_rep" && u.status === "active");
  const branchTarget = (targets.data ?? [])
    .filter((t) => t.scope === "rep")
    .reduce((s, t) => s + t.amount, 0);
  const toConfirm = (payIns.data ?? []).filter(
    (p) => p.status === "submitted" || p.status === "acknowledged",
  );
  const waitingOrders = (orders.data ?? []).filter((o) => o.status === "pending");
  const cashWithReps = reps.reduce(
    (s, r) => s + repToRemit(r.id, payments.data ?? [], payIns.data ?? []),
    0,
  );

  const rows = reps
    .map((r) => {
      const value = view?.byPerson.find((p) => p.userId === r.id)?.value ?? 0;
      const suppliedBy = sales.data?.byPerson.find((p) => p.userId === r.id)?.value ?? 0;
      const target = (targets.data ?? []).find((t) => t.userId === r.id)?.amount ?? 0;
      const v = visitRows.filter((x) => x.repId === r.id);
      return {
        r,
        value,
        suppliedBy,
        target,
        visits: v.length,
        conv: visitConversion(v),
        remit: repToRemit(r.id, payments.data ?? [], payIns.data ?? []),
      };
    })
    .sort((a, b) => b.value - a.value);

  // Confirming money is the Accountant's (or the Owner's) job; the manager sees
  // the same figures without the button.
  const canConfirmMoney = user?.role === "owner" || user?.role === "accountant";
  const reached = pct(total, branchTarget);
  const moneyLoading =
    payments.isLoading || payIns.isLoading || allSales.isLoading || customers.isLoading;
  const channels = view?.byChannel ?? [];
  const dateSpan = `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`;

  return (
    <AppShell title="Sales command" filterBar={<GlobalFilterBar />}>
      <div className="rise-in space-y-5">
        {/* ---- Headline: team sales, then the two money cards ---- */}
        <div className="rise-in grid gap-4 lg:grid-cols-12">
          <section
            aria-label="Team sales"
            className="flex flex-col justify-between gap-6 rounded-[14px] border border-primary/25 bg-gradient-to-br from-primary-soft via-primary-soft/60 to-card p-5 shadow-panel sm:p-6 lg:col-span-6"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-label font-medium text-muted-foreground">
                  {confirmedBasis ? "Confirmed sales" : "Team sales"}
                </p>
                {!sales.isLoading && !prevSales.isLoading && (
                  <span
                    className={`status tabular-nums ${delta.tone === "up" ? "status-success" : delta.tone === "down" ? "status-danger" : "status-muted"}`}
                  >
                    {delta.tone === "up" ? (
                      <TrendingUp className="size-3.5" aria-hidden="true" />
                    ) : delta.tone === "down" ? (
                      <TrendingDown className="size-3.5" aria-hidden="true" />
                    ) : null}
                    {delta.text.replace(" period", "")}
                  </span>
                )}
              </div>
              <Figure
                loading={sales.isLoading}
                className="mt-3 text-[2.25rem] font-extrabold leading-none sm:text-[2.75rem]"
              >
                <CountUp text={formatNaira(total)} />
              </Figure>
              {confirmedBasis && (
                <p className="mt-2 text-caption text-muted-foreground">
                  Money the accountant confirmed ·{" "}
                  <span className="font-semibold text-foreground tabular-nums">{formatNaira(supplied)}</span>{" "}
                  goods supplied in the period
                </p>
              )}
            </div>
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-3 text-caption">
                <span className="text-muted-foreground">
                  Month target{" "}
                  <span className="font-semibold text-foreground tabular-nums">
                    {branchTarget ? formatCompactNaira(branchTarget) : "not set"}
                  </span>
                </span>
                {branchTarget > 0 && (
                  <span className="font-semibold tabular-nums text-primary">
                    {formatPercent(reached, 0)} reached
                  </span>
                )}
              </div>
              <Bar share={reached} className="bg-accent-bright" label="Month target reached" />
            </div>
          </section>

          <section
            aria-label="Owed by customers"
            className="flex flex-col rounded-[14px] border border-border bg-card p-5 shadow-panel sm:p-6 lg:col-span-3"
          >
            <p className="text-label font-medium text-muted-foreground">Owed by customers</p>
            <Figure
              loading={moneyLoading}
              className={`mt-3 text-[1.6rem] font-bold leading-tight ${owed > 0 ? "" : "text-muted-foreground"}`}
            >
              <CountUp text={formatNaira(owed)} />
            </Figure>
            <p className="mt-1 text-caption text-muted-foreground">
              {owed > 0 ? "Across all customers" : "Nothing owed"}
            </p>
            <div className="mt-auto border-t border-border pt-4">
              <p className="text-label text-muted-foreground">
                Visits{" "}
                <span className="ml-1 font-semibold tabular-nums text-foreground">
                  {formatNumber(visitRows.length)}
                </span>
                <span className="text-caption">
                  {" "}
                  · {formatPercent(visitConversion(visitRows), 0)} ended with an order
                </span>
              </p>
              {visitRows.some((v) => !v.checkOutAt) && (
                <Link to="/visits" className="mt-1 inline-flex items-center gap-1.5 text-caption font-medium text-primary hover:underline">
                  <span className="size-2 rounded-full bg-primary motion-safe:animate-pulse" aria-hidden="true" />
                  {visitRows.filter((v) => !v.checkOutAt).length} rep
                  {visitRows.filter((v) => !v.checkOutAt).length === 1 ? "" : "s"} in a shop now
                </Link>
              )}
            </div>
          </section>

          <section
            aria-label="Cash with reps"
            className="flex flex-col rounded-[14px] border border-border bg-card p-5 shadow-panel sm:p-6 lg:col-span-3"
          >
            <p className="text-label font-medium text-muted-foreground">Cash with reps</p>
            <Figure loading={moneyLoading} className="mt-3 text-[1.6rem] font-bold leading-tight">
              <CountUp text={formatNaira(cashWithReps)} />
            </Figure>
            <p
              className={`mt-1 flex items-center gap-1.5 text-caption ${toConfirm.length ? "text-warning" : "text-muted-foreground"}`}
            >
              {toConfirm.length > 0 && (
                <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
              )}
              {toConfirm.length} pay-in{toConfirm.length === 1 ? "" : "s"} to confirm
            </p>
            <div className="mt-auto pt-4">
              {canConfirmMoney ? (
                <Button asChild variant="secondary" className="w-full">
                  <Link to="/payment">Review pay-ins</Link>
                </Button>
              ) : (
                <p className="text-caption text-muted-foreground">The accountant confirms pay-ins.</p>
              )}
            </div>
          </section>
        </div>

        {/* ---- Trend, with what waits on you and the channel split beside it ---- */}
        <div className="grid gap-4 xl:grid-cols-12">
          <Card
            title={confirmedBasis ? "Confirmed sales by day" : "Sales by day"}
            meta={`${dateSpan} · dashed line is the previous period`}
            className="xl:col-span-8"
            action={
              <div
                className="hidden shrink-0 items-center gap-4 text-caption text-muted-foreground sm:flex"
                aria-hidden="true"
              >
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded bg-primary" />
                  This period
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 border-t border-dashed border-muted-foreground" />
                  Previous
                </span>
              </div>
            }
          >
            <WidgetState
              loading={sales.isLoading}
              error={sales.error}
              empty={!total}
              emptyText="No sales in this period. Try a longer period above."
            >
              <SalesTrend
                from={range.from}
                to={range.to}
                prevFrom={prev.from}
                cur={view?.byDay ?? []}
                prev={prevView?.byDay ?? []}
                height="h-64 sm:h-72"
              />
            </WidgetState>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:col-span-4 xl:grid-cols-1">
            <Card
              title="Waiting on you"
              action={<CornerLink to="/orders" />}
              bodyClassName="px-3 pb-3 sm:px-4"
            >
              <ul className="divide-y divide-border">
                <WaitingRow
                  to="/payment"
                  label={canConfirmMoney ? "Pay-ins to confirm" : "Pay-ins with the accountant"}
                  count={toConfirm.length}
                />
                <WaitingRow to="/approvals" label="Approvals" count={approvals.data?.length ?? 0} />
                <WaitingRow
                  to="/orders"
                  label="Orders not fulfilled"
                  count={waitingOrders.length}
                />
              </ul>
            </Card>
            <Card title={confirmedBasis ? "Confirmed sales by channel" : "Sales by channel"}>
              <WidgetState
                loading={sales.isLoading}
                error={sales.error}
                empty={!channels.length}
                emptyText="No sales in this period."
              >
                <div className="space-y-4">
                  {channels.map((c, i) => (
                    <div key={c.channel}>
                      <div className="mb-2 flex items-baseline justify-between gap-3 text-label">
                        <span className="truncate">{channelLabel[c.channel]}</span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatCompactNaira(c.value)}
                        </span>
                      </div>
                      <Bar
                        share={pct(c.value, total)}
                        className={i === 0 ? "bg-accent-bright" : "bg-primary/60"}
                        label={`${channelLabel[c.channel]} share of sales`}
                      />
                    </div>
                  ))}
                </div>
              </WidgetState>
            </Card>
          </div>
        </div>

        {/* ---- Each rep against target ---- */}
        <Card
          title="Rep performance"
          meta={
            confirmedBasis
              ? "Confirmed sales in period against the month target · supplied = goods delivered, not yet paid for or confirmed"
              : "Sales in period against the month target"
          }
          bodyClassName="overflow-x-auto pb-1"
        >
          <WidgetState
            loading={users.isLoading || sales.isLoading}
            error={users.error ?? sales.error}
            empty={!rows.length}
            emptyText="No active sales reps yet. Invite one from Team."
          >
            <table className="w-full min-w-[820px] text-label">
              <thead>
                <tr className="text-left">
                  <th className="px-5 py-2.5 font-medium sm:px-6">Rep</th>
                  <th className="px-4 py-2.5 font-medium">Against target</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    {confirmedBasis ? "Confirmed" : "Sales"}
                  </th>
                  {confirmedBasis && <th className="px-4 py-2.5 text-right font-medium">Supplied</th>}
                  <th className="px-4 py-2.5 text-right font-medium">Visits</th>
                  <th className="px-4 py-2.5 text-right font-medium">Conversion</th>
                  <th className="px-5 py-2.5 text-right font-medium sm:px-6">To remit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => {
                  const p = x.target ? pct(x.value, x.target) : 0;
                  const tone = progressTone(p);
                  return (
                    <tr key={x.r.id} className="border-t border-border">
                      <td className="px-5 py-3.5 sm:px-6">
                        <span className="flex items-center gap-3">
                          <UserAvatar name={x.r.name} size="sm" />
                          <span className="truncate font-semibold">{x.r.name}</span>
                        </span>
                      </td>
                      <td className="w-[32%] px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex-1">
                            <Bar
                              share={x.target ? p : 0}
                              className={tone.bar}
                              label={`${x.r.name} against target`}
                            />
                          </div>
                          <span
                            className={`w-12 text-right text-caption font-medium tabular-nums ${x.target ? tone.text : "text-muted-foreground"}`}
                          >
                            {x.target ? formatPercent(p, 0) : "—"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        {formatNaira(x.value)}
                      </td>
                      {confirmedBasis && (
                        <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                          {formatNaira(x.suppliedBy)}
                        </td>
                      )}
                      <td className="px-4 py-3.5 text-right tabular-nums">{x.visits}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        {formatPercent(x.conv, 0)}
                      </td>
                      <td
                        className={`px-5 py-3.5 text-right font-medium tabular-nums sm:px-6 ${x.remit > 0 ? "text-warning" : "text-muted-foreground"}`}
                      >
                        {formatNaira(x.remit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </WidgetState>
        </Card>
      </div>
    </AppShell>
  );
}
