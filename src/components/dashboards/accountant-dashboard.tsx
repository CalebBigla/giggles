import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  CalendarCheck,
  CircleCheck,
  Download,
  Landmark,
  Loader2,
  PackageCheck,
  Percent,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { CountUp } from "@/components/count-up";
import {
  BulkConfirmDialog,
  ExceptionsCard,
  PendingByRep,
  UnallocatedCard,
  type BulkItem,
} from "@/components/dashboards/accountant-desk-panels";
import { FilingCard } from "@/components/dashboards/filing-card";
import { MoneyInChart, MoneyInLegend, RepSalesChart } from "@/components/dashboards/money-in-chart";
import { WalkInDecision } from "@/components/payments/walk-ins-panel";
import { PaymentDrawer, type QuickAction } from "@/components/payments/payment-page";
import { PeriodFilter, usePeriodFilter } from "@/components/period-filter";
import { DataGate, MetricCard, UserAvatar } from "@/components/shared";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Db } from "@/data/mock-db";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useUnallocatedTransfers } from "@/hooks/use-tax";
import {
  formatCompactNaira,
  formatDate,
  formatNaira,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import {
  getAgeing,
  getCashWithReps,
  getDailyMoneyIn,
  getDebtors,
  getMoneyRows,
  getMoneySummary,
  getPendingHandIns,
  getSalesByRep,
  getWalkIns,
  type WalkIn,
} from "@/lib/money-desk";
import { buildMoneyWorkbook, downloadWorkbook } from "@/lib/money-export";
import { getConfirmedOn, getExceptions } from "@/lib/money-exceptions";
import { getPaymentEntriesForScope } from "@/lib/payment-calculations";
import { getAccessScope, useCurrentUserId } from "@/lib/session";

/*
 * The Accountant's home (Phase 3b), laid out like the approved dashboard design:
 * the queue first, then debt and cash with reps, the period figures, money in by
 * day beside debt by age, then what waits and who owes most. Every figure comes
 * from src/lib/money-desk.ts, the same as the Payments module.
 */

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

const Corner = ({
  to,
  search,
  label,
}: {
  to: "/payment" | "/customers";
  search?: Record<string, string>;
  label: string;
}) => (
  <Link
    to={to}
    search={search as never}
    aria-label={label}
    className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
  >
    <ArrowUpRight className="size-4" />
  </Link>
);

/** Thin bar, share 0–100. */
const Bar = ({ share, className, label }: { share: number; className: string; label: string }) => (
  <div
    className="h-2 overflow-hidden rounded-full bg-muted"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(Math.min(100, Math.max(0, share)))}
  >
    <div
      className={`fill-slide h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${className}`}
      style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
    />
  </div>
);
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

export function AccountantDashboard() {
  const { db, isLoading, error } = useLiveWorkspace();
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const today = db.tenant.referenceDate;
  const {
    state: periodState,
    setState: setPeriodState,
    range,
    label: rangeLabel,
  } = usePeriodFilter(today);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [action, setAction] = useState<QuickAction>(null);
  const [exporting, setExporting] = useState(false);
  const [walkIn, setWalkIn] = useState<WalkIn | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [owesBy, setOwesBy] = useState<"customer" | "rep">("customer");
  const unallocated = useUnallocatedTransfers();

  const data = useMemo(() => {
    const summary = getMoneySummary(db, scope, range);
    const rows = getMoneyRows(db, scope, { range });
    const debtors = getDebtors(db, scope, today);
    return {
      summary,
      rows,
      days: getDailyMoneyIn(rows, range),
      debtors,
      ageing: getAgeing(debtors),
      reps: getCashWithReps(db, scope),
      repSales: getSalesByRep(db, scope, range),
      queue: [
        ...getMoneyRows(db, scope, { state: "pending" }).map((r) => ({
          kind: "payment" as const,
          walkIn: null,
          id: r.id,
          date: r.date,
          at: r.at,
          from: r.customerName,
          by: `${r.receivedByName} · ${r.receivedByRole === "storekeeper" ? "warehouse" : "rep"}`,
          method: r.method === "cash" ? "Cash" : "Transfer",
          amount: r.amount,
        })),
        ...getWalkIns(db, scope, { state: "pending" }).map((w) => ({
          kind: "walk_in" as const,
          walkIn: w,
          id: w.orderId,
          date: w.date,
          at: w.at,
          from: w.buyer,
          by: `Walk-in sale · ${w.recordedByName}`,
          method: "Cash",
          amount: w.amount,
        })),
        ...getPendingHandIns(db, scope).map((e) => ({
          kind: "payment" as const,
          walkIn: null,
          id: e.id,
          date: e.date,
          at: e.trail[0]?.at ?? e.date,
          from: nameOf(db, e.repId),
          by: "Hand-in",
          method:
            e.cash > 0 && e.transfer > 0 ? "Cash + transfer" : e.cash > 0 ? "Cash" : "Transfer",
          amount: e.amount,
        })),
      ].sort((a, b) => a.at.localeCompare(b.at)),
    };
  }, [db, scope, range.from, range.to, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const { summary, days, debtors, ageing, reps, repSales, queue } = data;
  // Brief 4.6: confirmed today and this month (by the day it was confirmed), exceptions.
  const confirmedToday = useMemo(() => getConfirmedOn(db, today, today), [db, today]);
  const confirmedMonth = useMemo(() => getConfirmedOn(db, `${today.slice(0, 7)}-01`, today), [db, today]);
  const openUnallocated = (unallocated.data ?? []).filter((t) => t.status === "open");
  const exceptions = useMemo(
    () => getExceptions(db, scope, today, openUnallocated),
    [db, scope, today, unallocated.data], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const bulkable = queue.filter((q) => q.kind === "walk_in" || q.by !== "Hand-in");
  const bulkItems: BulkItem[] = bulkable
    .filter((q) => picked.has(q.id))
    .map((q) => ({ kind: q.kind, id: q.id, from: q.from, method: q.method, amount: q.amount }));
  const togglePick = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const repsWithSales = repSales.filter((r) => r.confirmed > 0 || r.pending > 0);
  const repConfirmedTotal = repSales.reduce((s, r) => s + r.confirmed, 0);
  const overdue = ageing
    .filter((a) => a.key === "d61" || a.key === "d90")
    .reduce((s, a) => s + a.amount, 0);
  const collection = pct(summary.paid.total, summary.supplied);
  const ageMax = Math.max(...ageing.map((a) => a.amount), 1);
  const selected = selectedId
    ? (getPaymentEntriesForScope(db, scope).find((e) => e.id === selectedId) ?? null)
    : null;
  const pendingSearch =
    summary.pending.payments.count > 0
      ? { tab: "customers", state: "pending" }
      : summary.pending.walkIns.count > 0
        ? { tab: "walk-ins", state: "pending" }
        : summary.pending.handIns.count > 0
          ? { tab: "hand-ins", state: "pending" }
          : { tab: "customers", state: "pending" };

  async function exportExcel() {
    setExporting(true);
    try {
      await downloadWorkbook(
        buildMoneyWorkbook(db, scope, range, today),
        `money-desk-${range.from}-to-${range.to}.xlsx`,
      );
      toast.success("Excel workbook downloaded", {
        description:
          "Summary, payments, walk-in sales, confirmed sales by rep, debtors and daily sheets.",
      });
    } catch {
      toast.error("Could not create the Excel file. Try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <AppShell
      title="Money desk"
      subtitle="Confirm money as it comes in, and keep customer debt and cash with reps in view."
      showSubtitle
      actions={
        <Button
          variant="secondary"
          disabled={exporting || isLoading}
          onClick={() => void exportExcel()}
        >
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          <span className="hidden sm:inline">Export to Excel</span>
        </Button>
      }
      filterBar={
        <div className="flex flex-wrap items-center gap-2">
          <PeriodFilter today={today} value={periodState} onChange={setPeriodState} />
          <span className="text-caption text-muted-foreground">{rangeLabel}</span>
        </div>
      }
    >
      <DataGate isLoading={isLoading} error={error}>
        <div className="rise-in space-y-5">
          {/* ---- Headline: what waits for you, then debt and cash with reps ---- */}
          <div className="rise-in grid gap-4 lg:grid-cols-12">
            <section
              aria-label="Awaiting your confirmation"
              className="flex flex-col justify-between gap-6 rounded-[14px] border border-primary/25 bg-gradient-to-br from-primary-soft via-primary-soft/60 to-card p-5 shadow-panel sm:p-6 lg:col-span-6"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-label font-medium text-muted-foreground">
                    Awaiting your confirmation
                  </p>
                  <StatusBadge tone={summary.pending.count ? "warning" : "success"}>
                    {summary.pending.count
                      ? `${formatNumber(summary.pending.count)} item${summary.pending.count === 1 ? "" : "s"}`
                      : "All clear"}
                  </StatusBadge>
                </div>
                <p className="mt-3 text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums sm:text-[2.75rem]">
                  <CountUp text={formatNaira(summary.pending.total)} />
                </p>
                <p className="mt-2 text-caption text-muted-foreground">
                  Customer payments {formatNaira(summary.pending.payments.total)} (
                  {summary.pending.payments.count}) · Walk-in sales{" "}
                  {formatNaira(summary.pending.walkIns.total)} ({summary.pending.walkIns.count})
                  {summary.pending.handIns.count > 0 && (
                    <>
                      {" "}
                      · Hand-ins {formatNaira(summary.pending.handIns.total)} (
                      {summary.pending.handIns.count})
                    </>
                  )}
                </p>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between gap-3 text-caption">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-cash" />
                    Cash{" "}
                    <strong className="tabular-nums text-foreground">
                      {formatCompactNaira(summary.pending.cash)}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-transfer" />
                    Transfer{" "}
                    <strong className="tabular-nums text-foreground">
                      {formatCompactNaira(summary.pending.transfer)}
                    </strong>
                  </span>
                </div>
                <div
                  className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
                  aria-hidden="true"
                >
                  <div
                    className="fill-slide h-full bg-chart-cash"
                    style={{ width: `${pct(summary.pending.cash, summary.pending.total)}%` }}
                  />
                  <div
                    className="fill-slide h-full bg-chart-transfer"
                    style={{ width: `${pct(summary.pending.transfer, summary.pending.total)}%` }}
                  />
                </div>
                {summary.pending.count > 0 && (
                  <Button asChild className="mt-4 w-full sm:w-auto">
                    <Link to="/payment" search={pendingSearch as never}>
                      Review and confirm
                    </Link>
                  </Button>
                )}
              </div>
            </section>

            <section
              aria-label="Customers owe"
              className="flex flex-col rounded-[14px] border border-border bg-card p-5 shadow-panel sm:p-6 lg:col-span-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-label font-medium text-muted-foreground">Customers owe</p>
                <Corner to="/customers" label="Open customers" />
              </div>
              <p
                className={`mt-3 text-[1.6rem] font-bold leading-tight tabular-nums ${summary.debt.total > 0 ? "text-destructive" : "text-muted-foreground"}`}
              >
                <CountUp text={formatNaira(summary.debt.total)} />
              </p>
              <p className="mt-1 text-caption text-muted-foreground">
                {summary.debt.customers
                  ? `${summary.debt.customers} customer${summary.debt.customers === 1 ? "" : "s"} · today`
                  : "Nothing owed"}
              </p>
              <div className="mt-auto border-t border-border pt-4">
                <p className="text-label text-muted-foreground">
                  Over 60 days{" "}
                  <span
                    className={`ml-1 font-semibold tabular-nums ${overdue > 0 ? "text-destructive" : "text-foreground"}`}
                  >
                    {formatCompactNaira(overdue)}
                  </span>
                </p>
              </div>
            </section>

            <section
              aria-label="Cash with reps"
              className="flex flex-col rounded-[14px] border border-border bg-card p-5 shadow-panel sm:p-6 lg:col-span-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-label font-medium text-muted-foreground">Cash with reps</p>
                <Corner to="/payment" search={{ tab: "hand-ins" }} label="Open hand-ins" />
              </div>
              <p className="mt-3 text-[1.6rem] font-bold leading-tight tabular-nums">
                <CountUp text={formatNaira(summary.withReps)} />
              </p>
              <p className="mt-1 text-caption text-muted-foreground">
                Collected, not yet confirmed
              </p>
              <ul className="mt-auto space-y-2 border-t border-border pt-4">
                {reps.slice(0, 3).map((r) => (
                  <li key={r.repId} className="flex items-center justify-between gap-2 text-label">
                    <span className="truncate">{r.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatCompactNaira(r.holding)}
                    </span>
                  </li>
                ))}
                {!reps.length && (
                  <li className="text-caption text-muted-foreground">No cash held by reps.</li>
                )}
              </ul>
            </section>
          </div>

          {/* ---- Confirmed today and this month, unallocated, exceptions (brief 4.6) ---- */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <MetricCard
              icon={CircleCheck}
              tone="success"
              label="Confirmed today"
              value={formatNaira(confirmedToday.total)}
              detail={`${formatNumber(confirmedToday.count)} item${confirmedToday.count === 1 ? "" : "s"} · ${formatDate(today)}`}
            />
            <MetricCard
              icon={CalendarCheck}
              tone="brand"
              label="Confirmed this month"
              value={formatNaira(confirmedMonth.total)}
              detail={`${formatNumber(confirmedMonth.count)} item${confirmedMonth.count === 1 ? "" : "s"} since the 1st`}
            />
            <MetricCard
              icon={Landmark}
              tone="violet"
              label="Unallocated transfers"
              value={formatNaira(openUnallocated.reduce((t, x) => t + x.amount, 0))}
              detail={openUnallocated.length ? `${openUnallocated.length} to match to a customer` : "Nothing to match"}
            />
            <MetricCard
              icon={AlertTriangle}
              tone={exceptions.length ? "danger" : "success"}
              label="Exceptions"
              value={formatNumber(exceptions.length)}
              detail={exceptions.length ? exceptions[0]!.kind : "All in order"}
            />
          </div>

          {/* ---- The period at a glance ---- */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <MetricCard
              icon={PackageCheck}
              tone="brand"
              label="Goods supplied"
              value={formatNaira(summary.supplied)}
              detail={`To customers · ${rangeLabel}`}
            />
            <MetricCard
              icon={Banknote}
              tone="success"
              label="Paid by customers"
              value={formatNaira(summary.paid.total)}
              detail={`Cash ${formatCompactNaira(summary.paid.cash)} · Transfer ${formatCompactNaira(summary.paid.transfer)}`}
            />
            <MetricCard
              icon={CircleCheck}
              tone="violet"
              label="Confirmed"
              value={formatNaira(summary.confirmed.total)}
              detail={`${formatNumber(summary.confirmed.count)} customer payment${summary.confirmed.count === 1 ? "" : "s"} · by accounts`}
            />
            <MetricCard
              icon={Percent}
              tone="warning"
              label="Collection rate"
              value={summary.supplied ? formatPercent(collection, 0) : "—"}
              detail="Paid ÷ supplied in the period"
              progress={summary.supplied ? collection : undefined}
            />
          </div>

          {/* ---- Money in by day, debt by age ---- */}
          <div className="grid gap-4 xl:grid-cols-12">
            <Card
              title="Paid by customers, by day"
              meta={`${rangeLabel} · ${formatNaira(summary.paid.total)}`}
              className="xl:col-span-8"
              action={<MoneyInLegend />}
            >
              {summary.paid.total ? (
                <MoneyInChart days={days} />
              ) : (
                <p className="flex h-64 items-center justify-center text-caption text-muted-foreground">
                  No customer payments in this period. Try a longer period above.
                </p>
              )}
            </Card>
            <Card
              title="Debt by age"
              meta="Unpaid supplies, oldest paid first"
              className="xl:col-span-4"
            >
              {debtors.length ? (
                <ul className="space-y-4">
                  {ageing.map((a) => (
                    <li key={a.key}>
                      <div className="mb-2 flex items-baseline justify-between gap-3 text-label">
                        <span className="truncate">
                          {a.label}
                          <span className="ml-1.5 text-caption text-muted-foreground">
                            {a.customers} customer{a.customers === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${a.key === "d90" && a.amount > 0 ? "text-destructive" : ""}`}
                        >
                          {formatCompactNaira(a.amount)}
                        </span>
                      </div>
                      <Bar
                        share={pct(a.amount, ageMax)}
                        className="bg-primary"
                        label={`Debt ${a.label}`}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex min-h-40 items-center justify-center text-caption text-muted-foreground">
                  No customer owes anything.
                </p>
              )}
            </Card>
          </div>

          {/* ---- Exceptions, transfers to match, tax and filing (brief 4.6, Phase 3d) ---- */}
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <ExceptionsCard exceptions={exceptions} />
            <UnallocatedCard db={db} scope={scope} />
            <FilingCard db={db} className="lg:col-span-2 xl:col-span-1" />
          </div>

          {/* ---- Confirmed sales by rep (Phase 3c) ---- */}
          <Card
            title="Confirmed sales by rep"
            meta={`${rangeLabel} · ${formatNaira(repConfirmedTotal)} confirmed`}
            action={<MoneyInLegend />}
          >
            {repsWithSales.length ? (
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <RepSalesChart reps={repsWithSales.slice(0, 8)} />
                </div>
                <div className="overflow-x-auto lg:col-span-5">
                  <table className="w-full min-w-[360px] text-label">
                    <thead>
                      <tr className="text-left text-caption text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Rep</th>
                        <th className="px-3 py-2 text-right font-medium">Confirmed</th>
                        <th className="px-3 py-2 text-right font-medium">Waiting</th>
                        <th className="py-2 pl-3 text-right font-medium">Supplied</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repSales.slice(0, 8).map((r) => (
                        <tr key={r.repId} className="border-t border-border">
                          <td className="py-2.5 pr-3">
                            <span className="flex items-center gap-2">
                              <UserAvatar name={r.name} size="sm" />
                              <span className="max-w-36 truncate">{r.name}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {formatCompactNaira(r.confirmed)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right tabular-nums ${r.pending > 0 ? "text-warning" : "text-muted-foreground"}`}
                          >
                            {formatCompactNaira(r.pending)}
                          </td>
                          <td className="py-2.5 pl-3 text-right tabular-nums text-muted-foreground">
                            {formatCompactNaira(r.supplied)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-caption text-muted-foreground">
                    A rep's sales count once you confirm the money. Supplied is the goods delivered
                    on their orders.
                  </p>
                </div>
              </div>
            ) : (
              <p className="flex min-h-40 items-center justify-center text-caption text-muted-foreground">
                No confirmed rep sales in this period yet.
              </p>
            )}
          </Card>

          {/* ---- What waits, and who owes most ---- */}
          <div className="grid gap-4 xl:grid-cols-12">
            <Card
              title="Waiting for confirmation"
              meta={queue.length ? "Oldest first" : undefined}
              className="xl:col-span-7"
              action={
                <div className="flex items-center gap-1.5">
                  {bulkItems.length > 0 && (
                    <Button size="sm" className="h-8" onClick={() => setBulkOpen(true)}>
                      Confirm {bulkItems.length} selected
                    </Button>
                  )}
                  <Corner
                    to="/payment"
                    search={{ tab: "customers", state: "pending" }}
                    label="Open payments awaiting confirmation"
                  />
                </div>
              }
              bodyClassName="overflow-x-auto pb-2"
            >
              {queue.length ? (
                <table className="w-full min-w-[560px] text-label">
                  <thead>
                    <tr className="text-left text-caption text-muted-foreground">
                      <th className="w-10 py-2 pl-5 sm:pl-6">
                        <Checkbox
                          aria-label="Select all to confirm together"
                          checked={bulkable.length > 0 && bulkable.slice(0, 6).every((q) => picked.has(q.id))}
                          onCheckedChange={(v) =>
                            setPicked(v ? new Set(bulkable.slice(0, 6).map((q) => q.id)) : new Set())
                          }
                        />
                      </th>
                      <th className="px-3 py-2 font-medium">From</th>
                      <th className="px-3 py-2 font-medium">Method</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                      <th className="px-5 py-2 text-right font-medium sm:px-6">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.slice(0, 6).map((q) => (
                      <tr key={q.id} className="border-t border-border">
                        <td className="py-3 pl-5 sm:pl-6">
                          {(q.kind === "walk_in" || q.by !== "Hand-in") && (
                            <Checkbox
                              aria-label={`Select ${q.from}`}
                              checked={picked.has(q.id)}
                              onCheckedChange={() => togglePick(q.id)}
                            />
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <p className="max-w-56 truncate font-medium">{q.from}</p>
                          <p className="text-caption text-muted-foreground">
                            {formatDate(q.date)} · {q.by}
                          </p>
                        </td>
                        <td className="px-3 py-3">{q.method}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">
                          {formatNaira(q.amount)}
                        </td>
                        <td className="px-5 py-3 text-right sm:px-6">
                          <div className="flex justify-end gap-1.5">
                            {q.kind === "walk_in" ? (
                              <>
                                <Button
                                  size="sm"
                                  className="h-8"
                                  onClick={() => setWalkIn(q.walkIn)}
                                >
                                  Confirm
                                </Button>
                                <Button asChild size="sm" variant="ghost" className="h-8">
                                  <Link
                                    to="/payment"
                                    search={{ tab: "walk-ins", state: "pending" } as never}
                                  >
                                    View
                                  </Link>
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  className="h-8"
                                  onClick={() => {
                                    setSelectedId(q.id);
                                    setAction("confirm");
                                  }}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8"
                                  onClick={() => {
                                    setSelectedId(q.id);
                                    setAction(null);
                                  }}
                                >
                                  View
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="flex min-h-40 items-center justify-center px-5 text-caption text-muted-foreground">
                  Nothing waits for you. New rep collections, walk-in sales and warehouse payments
                  appear here.
                </p>
              )}
              {queue.length > 6 && (
                <p className="px-5 pt-2 text-caption text-muted-foreground sm:px-6">
                  {queue.length - 6} more on{" "}
                  <Link
                    to="/payment"
                    search={pendingSearch as never}
                    className="font-medium text-primary hover:underline"
                  >
                    Payments
                  </Link>
                </p>
              )}
            </Card>

            <Card
              title="Pending: supplied, not paid"
              meta={
                debtors.length
                  ? `${debtors.length} customer${debtors.length === 1 ? "" : "s"} owing · ${formatCompactNaira(summary.debt.total)}`
                  : undefined
              }
              className="xl:col-span-5"
              action={
                <div className="flex items-center gap-1">
                  <div role="tablist" aria-label="Group by" className="flex rounded-md border border-border p-0.5 text-caption">
                    {(["customer", "rep"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={owesBy === k}
                        onClick={() => setOwesBy(k)}
                        className={`rounded px-2 py-1 font-medium ${owesBy === k ? "bg-muted text-foreground" : "text-muted-foreground"}`}
                      >
                        By {k}
                      </button>
                    ))}
                  </div>
                  <Corner to="/customers" label="Open customers" />
                </div>
              }
              bodyClassName="px-3 pb-3 sm:px-4"
            >
              {owesBy === "rep" ? (
                <PendingByRep debtors={debtors} />
              ) : debtors.length ? (
                <ul className="divide-y divide-border">
                  {debtors.slice(0, 6).map((d) => (
                    <li key={d.customerId}>
                      <Link
                        to="/customers/$customerId"
                        params={{ customerId: d.customerId }}
                        className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                      >
                        <UserAvatar name={d.name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{d.name}</span>
                          <span className="block truncate text-caption text-muted-foreground">
                            {d.repName} ·{" "}
                            {d.lastPaid ? `paid ${formatDate(d.lastPaid)}` : "no payment yet"}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-semibold tabular-nums text-destructive">
                            {formatCompactNaira(d.owed)}
                          </span>
                          <span
                            className={`block text-caption tabular-nums ${d.oldestDays > 60 ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            {d.oldestDays} day{d.oldestDays === 1 ? "" : "s"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex min-h-40 items-center justify-center text-caption text-muted-foreground">
                  No customer owes anything.
                </p>
              )}
            </Card>
          </div>
        </div>
      </DataGate>

      <BulkConfirmDialog
        items={bulkItems}
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onDone={() => setPicked(new Set())}
      />
      <WalkInDecision
        db={db}
        decision={walkIn ? { sale: walkIn, action: "confirm" } : null}
        onClose={() => setWalkIn(null)}
      />
      <PaymentDrawer
        db={db}
        scope={scope}
        entry={selected}
        initialAction={action}
        onClose={() => {
          setSelectedId(null);
          setAction(null);
        }}
      />
    </AppShell>
  );
}

const nameOf = (db: Db, id?: string) =>
  id ? (db.users.find((u) => u.id === id)?.name ?? "—") : "—";
