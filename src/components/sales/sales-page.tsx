import { useMemo, useRef, useState } from "react";
import { useRowMotion } from "@/hooks/use-motion";
import { IconMorph } from "@/components/icon-morph";
import { FEATURES, needsBranchPicker, showBranches } from "@/lib/features";
import { getAwaitingConfirmation, getConfirmedSales } from "@/lib/confirmed-sales";
import { getOwedOnDeliveries } from "@/lib/customer-calculations";
import { getRouteApi } from "@tanstack/react-router";
import {
  Banknote,
  BarChart3,
  Eye,
  FileText,
  Plus,
  Receipt,
  SlidersHorizontal,
  X,
  Target,
  UserRound,
  Truck,
  Hourglass,
} from "lucide-react";

import { AppShell, RestrictedNotice } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ALL, EmptyState, FilterSelect, HeroMetricCard, MetricCard, Panel } from "@/components/shared";
import { Pagination } from "@/components/kit/data-table";
import { CustomerFilter, PeriodFilter, describeRange, type FilterPeriod } from "@/components/period-filter";
import { RecordSaleDialog } from "@/components/sales/record-sale-dialog";
import { PlaceOrderDialog } from "@/components/orders/place-order-dialog";
import { OwnerSaleAdjustments } from "@/components/sales/owner-sale-adjustments";
import { InvoiceDialog, invoiceCustomerKey } from "@/components/sales/invoice-dialog";
import { keptQuantity } from "@/lib/calculations";
import type { Db, Sale } from "@/data/mock-db";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import {
  filterSales,
  getRepTargetProgress,
  getRevenueSeries,
  getSalesCount,
  getSalesRevenue,
  getTargetForRange,
  saleTotal,
  type SalesFilters,
} from "@/lib/calculations";
import { getPeriodRange, monthOf } from "@/lib/dates";
import {
  formatCompactNaira,
  formatDate,
  formatMonth,
  formatNaira,
  formatPercent,
  formatShortDate,
  formatTime,
} from "@/lib/format";

const route = getRouteApi("/sales");
const statusClass = {
  completed: "status-success",
  pending: "status-warning",
  voided: "status-danger",
} as const;
/** An order's lines wait for the storekeeper (pending) or were cancelled with it (voided). */
const statusLabel = { completed: "Completed", pending: "Awaiting fulfilment", voided: "Cancelled" } as const;
/** Phase 3c: a walk-in's money waits for the Accountant, or was declined; otherwise the line's own status. */
function saleStatusView(s: Sale) {
  if (s.status === "completed" && !s.customerId && s.moneyStatus === "pending")
    return { label: "Awaiting confirmation", className: "status-warning" };
  if (s.status === "completed" && !s.customerId && s.moneyStatus === "declined")
    return { label: "Declined", className: "status-danger" };
  // Phase 3 flow (0066): a customer's order line is on the way until the rep delivers it,
  // then supplied (owed). It counts as a sale once the Accountant confirms the money.
  if (s.status === "completed" && s.customerId)
    return s.awaitingDelivery
      ? { label: "On the way", className: "status-warning" }
      : { label: "Supplied", className: "status-success" };
  return { label: statusLabel[s.status], className: statusClass[s.status] };
}
const PAGE = 25;

export function SalesPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [recordOpen, setRecordOpen] = useState(false);
  const [selected, setSelected] = useState<Sale | null>(null);
  const [invoiceFor, setInvoiceFor] = useState<Sale[] | null>(null);
  // Lines picked for one invoice: one customer at a time.
  const [picked, setPicked] = useState<Sale[]>([]);
  const canInvoice = scope.user.role === "owner" || scope.user.role === "sales_rep";
  const pickKey = picked[0] ? invoiceCustomerKey(picked[0]) : null;
  const isPicked = (s: Sale) => picked.some((x) => x.id === s.id);
  const pickable = (s: Sale) => s.status === "completed" && keptQuantity(s) > 0 && (!pickKey || invoiceCustomerKey(s) === pickKey);
  const togglePick = (s: Sale) =>
    setPicked((cur) => (cur.some((x) => x.id === s.id) ? cur.filter((x) => x.id !== s.id) : pickable(s) ? [...cur, s] : cur));
  const pickedCustomer = picked[0]
    ? picked[0].customerId
      ? (db.customers.find((c) => c.id === picked[0]!.customerId)?.name ?? "Customer")
      : `${picked[0].walkInName || "Walk-in"} (walk-in)`
    : "";
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const tableRef = useRef<HTMLTableElement>(null);
  useRowMotion(tableRef);

  const update = (patch: Partial<typeof search>) => {
    setPage(1);
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  };
  const today = db.tenant.referenceDate;
  const period: FilterPeriod =
    search.period === "today" || search.period === "week" || search.period === "custom" ? search.period : "month";
  const range = getPeriodRange(period, today, { from: search.from, to: search.to });

  const branchOptions = db.branches.filter(
    (b) => !scope.branchIds || scope.branchIds.includes(b.id),
  );
  const branchId =
    search.branch && branchOptions.some((b) => b.id === search.branch) ? search.branch : undefined;
  const repOptions = db.users.filter(
    (x) =>
      x.role === "sales_rep" &&
      (!branchId || x.branchId === branchId) &&
      (!scope.branchIds || (x.branchId && scope.branchIds.includes(x.branchId))) &&
      (!scope.repId || x.id === scope.repId),
  );
  const repId =
    scope.repId ??
    (scope.user.role === "owner"
      ? undefined
      : search.rep && repOptions.some((r) => r.id === search.rep)
        ? search.rep
        : undefined);
  const productId = search.product;
  const customerId = search.customer;
  // A chosen customer means account orders only.
  const saleType = customerId ? "customer" : search.type;

  const filters: SalesFilters = {
    range,
    branchId,
    branchIds: scope.branchIds,
    repId,
    productId,
    customerId,
    saleType,
  };
  // Sales = money the Accountant confirmed (brief 4.2). Money is not split by product,
  // so with a product filter the page shows goods supplied instead.
  const confirmedMode = FEATURES.salesAreConfirmed && !productId;
  const data = useMemo(() => {
    const cf = { range, branchId, branchIds: scope.branchIds, repId, customerId, saleType };
    const supplied = getSalesRevenue(db, filters);
    const confirmed = confirmedMode ? getConfirmedSales(db, cf) : 0;
    // 0070: with the Accountant recording the money, what waits is everything still owed
    // on delivered orders, plus walk-in takings to confirm.
    const awaiting = !confirmedMode
      ? { total: 0, count: 0 }
      : FEATURES.repRecordsCash
        ? getAwaitingConfirmation(db, { ...cf, range: undefined })
        : (() => {
            const owed =
              saleType === "walk_in"
                ? { total: 0, count: 0 }
                : getOwedOnDeliveries(db, {
                    repId,
                    branchId,
                    branchIds: scope.branchIds,
                    customerId,
                  });
            const walkIns = getAwaitingConfirmation(db, {
              ...cf,
              range: undefined,
              saleType: "walk_in",
            });
            return { total: owed.total + walkIns.total, count: owed.count + walkIns.count };
          })();
    const revenue = confirmedMode ? confirmed : supplied;
    const count = getSalesCount(db, filters);
    const target =
      scope.user.role === "manager"
        ? 0
        : getTargetForRange(
            db,
            range,
            repId ? { repId } : { branchId, branchIds: scope.branchIds },
          );
    const rows = filterSales(db, { ...filters, includeNonCompleted: true, includePromo: true }).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const buckets = getRevenueSeries(db, range, filters);
    return {
      revenue,
      supplied,
      awaiting,
      count,
      avg: count ? revenue / count : 0,
      target,
      achievement: target ? (revenue / target) * 100 : 0,
      rows,
      series: confirmedMode
        ? buckets.map((b) => ({ ...b, revenue: getConfirmedSales(db, { ...cf, range: { from: b.from, to: b.to } }) }))
        : buckets,
    };
  }, [
    db,
    range.from,
    range.to,
    branchId,
    repId,
    productId,
    customerId,
    saleType,
    scope.branchIds,
    scope.user.role,
    confirmedMode,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const repProgress = scope.repId ? getRepTargetProgress(db, scope.repId, monthOf(today)) : null;
  const ownerMySales =
    scope.user.role === "owner" ? getSalesRevenue(db, { range, repId: userId }) : 0;
  const showTargets = scope.user.role !== "manager";
  // Chart scale: round gridline steps so the axis reads cleanly.
  const peakRevenue = Math.max(...data.series.map((s) => s.revenue), 0);
  const maxBar = niceCeil(Math.max(peakRevenue, 1) / 3) * 3; // three equal, round steps
  const peak = peakRevenue > 0 ? data.series.find((s) => s.revenue === peakRevenue) : undefined;
  const labelEvery = Math.max(1, Math.ceil(data.series.length / 12));
  const pageCount = Math.max(1, Math.ceil(data.rows.length / PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = data.rows.slice((currentPage - 1) * PAGE, currentPage * PAGE);
  const name = (id: string) => db.users.find((x) => x.id === id)?.name ?? "—";
  const branchName = (id: string) =>
    db.branches.find((b) => b.id === id)?.name.replace(" Branch", "") ?? "—";
  const product = (id: string) => db.products.find((x) => x.id === id);
  const rangeLabel = describeRange(range);

  if (!scope.canViewSales)
    return (
      <AppShell title="Sales">
        <RestrictedNotice message="Sales records are not available for your role." />
      </AppShell>
    );

  const filterControls = (
    <div className="grid gap-2 sm:grid-cols-3 lg:flex">
      {!scope.repId && needsBranchPicker(branchOptions.length) && (
        <FilterSelect
          label="Branch filter"
          value={branchId ?? ALL}
          onChange={(v) => update({ branch: v === ALL ? undefined : v, rep: undefined })}
          options={[
            ...(scope.branchIds ? [] : [{ value: ALL, label: "All Branches" }]),
            ...branchOptions.map((b) => ({ value: b.id, label: b.name })),
          ]}
        />
      )}
      {!scope.repId && (
        <FilterSelect
          label="Sales rep filter"
          value={repId ?? ALL}
          onChange={(v) => update({ rep: v === ALL ? undefined : v })}
          options={[
            { value: ALL, label: "All Sales Reps" },
            ...repOptions.map((r) => ({ value: r.id, label: r.name })),
          ]}
        />
      )}
      <FilterSelect
        label="Product filter"
        value={productId ?? ALL}
        onChange={(v) => update({ product: v === ALL ? undefined : v })}
        options={[
          { value: ALL, label: "All Products" },
          ...db.products.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      <CustomerFilter
        db={db}
        scope={scope}
        value={customerId ?? ALL}
        onChange={(v) => update({ customer: v === ALL ? undefined : v, ...(v !== ALL ? { type: undefined } : {}) })}
      />
      <FilterSelect
        label="Sale type filter"
        value={saleType ?? ALL}
        onChange={(v) => update({ type: v === ALL ? undefined : (v as "walk_in" | "customer"), ...(v === "walk_in" ? { customer: undefined } : {}) })}
        options={[
          { value: ALL, label: "Walk-in & customer" },
          { value: "walk_in", label: "Walk-in only" },
          { value: "customer", label: "Customer orders" },
        ]}
      />
    </div>
  );

  return (
    <AppShell
      title={scope.repId ? "My sales" : "Sales"}
      subtitle={
        scope.repId
          ? `Goods supplied to your customers · they count as sales once the accountant confirms the money · ${rangeLabel}`
          : rangeLabel
      }
      showSubtitle
      headerExtra={
        <PeriodFilter
          today={today}
          value={{ period, from: search.from, to: search.to }}
          onChange={(next) =>
            update({
              period: next.period === "month" ? undefined : next.period,
              from: next.period === "custom" ? next.from : undefined,
              to: next.period === "custom" ? next.to : undefined,
            })
          }
        />
      }
      actions={
        scope.canRecordSales ? (
          <Button onClick={() => setRecordOpen(true)}>
            <Plus className="size-4" />
            <span className="hidden sm:inline">Record walk-in sale</span>
          </Button>
        ) : scope.canRaiseOrders ? (
          <Button onClick={() => setRecordOpen(true)}>
            <Plus className="size-4" />
            <span className="hidden sm:inline">New order</span>
          </Button>
        ) : undefined
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">Could not load persisted sales data: {error instanceof Error ? error.message : "Database request failed"}</div>}
      {isLoading && <p className="mb-4 text-sm text-muted-foreground">Loading persisted sales…</p>}

      <section
        className={`grid grid-cols-2 gap-3 sm:gap-4 ${showTargets ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}
      >
        {confirmedMode ? (
          <>
            <HeroMetricCard
              icon={Banknote}
              label="Confirmed sales"
              value={formatNaira(data.revenue)}
              detail="Money the accountant confirmed"
            />
            <MetricCard
              icon={Truck}
              tone="brand"
              label="Goods supplied"
              value={formatNaira(data.supplied)}
              detail="Delivered · a sale once paid and confirmed"
            />
            <MetricCard
              icon={Hourglass}
              tone="violet"
              label="Awaiting confirmation"
              value={formatNaira(data.awaiting.total)}
              detail={
                FEATURES.repRecordsCash
                  ? `${data.awaiting.count} payment${data.awaiting.count === 1 ? "" : "s"} with reps or the accountant`
                  : `${data.awaiting.count} delivered order${data.awaiting.count === 1 ? "" : "s"} or walk-in sale${data.awaiting.count === 1 ? "" : "s"} not yet paid`
              }
            />
          </>
        ) : (
        <>
        <HeroMetricCard
          icon={Banknote}
          label={productId && FEATURES.salesAreConfirmed ? "Goods supplied" : "Total revenue"}
          value={formatNaira(data.revenue)}
          detail={productId && FEATURES.salesAreConfirmed ? "Money is not split by product" : "Completed sales in period"}
        />
        {scope.user.role === "owner" ? (
          <MetricCard
            icon={UserRound}
            tone="brand"
            label="My sales"
            value={formatNaira(ownerMySales)}
            detail="Sales you personally recorded"
          />
        ) : (
          <MetricCard
            icon={Receipt}
            tone="brand"
            label="Total sales"
            value={String(data.count)}
            detail={`${data.rows.length - data.count} pending or voided`}
          />
        )}
        <MetricCard
          icon={BarChart3}
          tone="violet"
          label="Average sale"
          value={formatNaira(Math.round(data.avg))}
          detail={`Revenue ÷ ${data.count} completed sale${data.count === 1 ? "" : "s"}`}
        />
        </>
        )}
        {showTargets && (
          <MetricCard
            icon={Target}
            tone="warning"
            label="Target achievement"
            value={formatPercent(data.achievement, 1)}
            progress={data.achievement}
            detail={`${formatCompactNaira(Math.max(data.target - data.revenue, 0))} remaining of ${formatCompactNaira(data.target)}`}
          />
        )}
      </section>

      {repProgress && (
        <div className="mt-4 rounded-lg border border-border bg-card p-5 text-xs shadow-panel">
          <div className="flex flex-wrap gap-6">
            <span className="panel-title">My target · {formatMonth(monthOf(today))}</span>
            <span>
              Target <strong>{formatNaira(repProgress.target)}</strong>
            </span>
            <span>
              {FEATURES.confirmedSalesTargets ? "Confirmed sales" : "Sales"}{" "}
              <strong>{formatNaira(repProgress.revenue)}</strong>
            </span>
            <span>
              Remaining <strong>{formatNaira(repProgress.remaining)}</strong>
            </span>
            <span>
              Achievement <strong>{formatPercent(repProgress.achievement)}</strong>
            </span>
          </div>
        </div>
      )}

      <Panel
        className="mt-5"
        title={confirmedMode ? "Confirmed sales over time" : "Revenue over time"}
        subtitle={
          (data.series.length > 1 && data.series[0]?.to !== data.series[0]?.from ? "Weekly " : "Daily ") +
          (confirmedMode ? "money the accountant confirmed" : "completed revenue")
        }
        action={peak ? <span className="status status-brand self-start sm:self-auto">Peak: {formatShortDate(peak.from)}</span> : undefined}
      >
        <div className="px-4 pb-4 pt-5 sm:px-6">
          <div className="flex gap-3">
            {/* Y axis: four round values; gridlines sit behind the bars. */}
            <div className="flex h-56 w-12 shrink-0 flex-col justify-between text-right text-caption tabular-nums text-muted-foreground" aria-hidden="true">
              {[3, 2, 1, 0].map((i) => <span key={i} className="-translate-y-1/2 first:translate-y-0 last:-translate-y-full">{formatCompactNaira((maxBar * i) / 3)}</span>)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-56">
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => <div key={i} className={`border-t ${i === 3 ? "border-border" : "border-dashed border-border/80"}`} />)}
                </div>
                <div className="relative flex h-full items-end gap-1 sm:gap-2" role="img" aria-label={`Revenue by ${data.series.length > 1 && data.series[0]?.to !== data.series[0]?.from ? "week" : "day"}${peak ? `, highest on ${formatShortDate(peak.from)} at ${formatNaira(peak.revenue)}` : ""}`}>
                  {data.series.map((s, i) => (
                    <div key={s.from} className="group flex h-full flex-1 items-end justify-center" title={`${formatShortDate(s.from)}: ${formatNaira(s.revenue)}`}>
                      <div
                        className={`bar-rise w-full max-w-14 rounded-t-md transition-[background-color,height] duration-500 ${s === peak ? "bg-primary" : "bg-primary/25 group-hover:bg-primary/50"}`}
                        style={{ height: s.revenue > 0 ? `max(${(s.revenue / maxBar) * 100}%, 4px)` : "0", animationDelay: `${Math.min(i, 20) * 30}ms` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex gap-1 text-caption text-muted-foreground sm:gap-2" aria-hidden="true">
                {data.series.map((s, i) => (
                  <span key={s.from} className="flex-1 truncate text-center">{i % labelEvery === 0 ? formatShortDate(s.from) : ""}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        className="mt-5 overflow-hidden"
        title={confirmedMode ? "Goods supplied" : "Sales records"}
        subtitle={
          confirmedMode
            ? `${data.rows.length} records · goods out to customers; each becomes a sale when its money is confirmed`
            : `${data.rows.length} records`
        }
        action={
          <>
            <div className="hidden lg:block">{filterControls}</div>
            <Button
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setShowFilters((s) => !s)}
            >
              <IconMorph on={showFilters} off={SlidersHorizontal} to={X} className="size-3.5" />
              Filters
            </Button>
          </>
        }
      >
        {showFilters && (
          <div className="border-b border-border p-4 lg:hidden">{filterControls}</div>
        )}
        {canInvoice && picked.length > 0 && (
          <div className="page-enter flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary/5 px-4 py-3 text-xs">
            <p>
              <span className="font-semibold">{picked.length} line{picked.length === 1 ? "" : "s"}</span> for{" "}
              <span className="font-semibold">{pickedCustomer}</span> · {formatNaira(picked.reduce((sum, s) => sum + saleTotal(s), 0))}
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button>
              <Button size="sm" onClick={() => setInvoiceFor(picked)}>
                <FileText className="size-4" />Generate invoice
              </Button>
            </div>
          </div>
        )}
        <div className="hidden overflow-x-auto md:block">
          <table ref={tableRef} className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="bg-muted/60 text-caption text-muted-foreground">
                {canInvoice && <th className="w-10 px-4 py-2.5"><span className="sr-only">Pick for invoice</span></th>}
                <th className="px-4 py-2.5 font-medium">Sale</th>
                <th className="px-4 py-2.5 font-medium">{scope.user.role === "owner" ? "Seller" : "Sales rep"}</th>
                {showBranches() && <th className="px-4 py-2.5 font-medium">Branch</th>}
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Revenue</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5"><span className="sr-only">View</span></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((s) => (
                <tr
                  key={s.id}
                  className="cursor-pointer border-t border-border text-label hover:bg-muted/50"
                  onClick={() => setSelected(s)}
                >
                  {canInvoice && (
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="size-4 cursor-pointer accent-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label={`Pick sale ${s.code} for an invoice`}
                        title={isPicked(s) || pickable(s) ? "Pick for an invoice" : "An invoice covers one customer"}
                        checked={isPicked(s)}
                        disabled={!isPicked(s) && !pickable(s)}
                        onChange={() => togglePick(s)}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <p className="font-mono text-caption font-semibold">#{s.code}</p>
                    <p className="text-caption text-muted-foreground">{formatDate(s.saleDate)}</p>
                  </td>
                  <td className="px-4 py-3 font-medium">{name(s.salesRepId)}</td>
                  {showBranches() && <td className="px-4 py-3">{branchName(s.branchId)}</td>}
                  <td className="px-4 py-3">{product(s.productId)?.name}</td>
                  <td className="px-4 py-3">
                    <SaleTypeBadge db={db} sale={s} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.quantity}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatNaira(saleTotal(s))}
                    {s.discountAmount > 0 && (
                      <span className="block text-caption font-normal text-muted-foreground">
                        {formatNaira(s.discountAmount)} off
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`status ${saleStatusView(s).className}`}>{saleStatusView(s).label}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Button variant="ghost" size="icon" aria-label={`View sale ${s.code}`}>
                      <Eye className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="divide-y divide-border md:hidden">
          {pageRows.map((s) => (
            <div key={s.id} className="flex items-stretch">
            {canInvoice && (
              <label className="grid place-items-center pl-4">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--primary)] disabled:opacity-30"
                  aria-label={`Pick sale ${s.code} for an invoice`}
                  checked={isPicked(s)}
                  disabled={!isPicked(s) && !pickable(s)}
                  onChange={() => togglePick(s)}
                />
              </label>
            )}
            <button
              onClick={() => setSelected(s)}
              className="flex min-w-0 flex-1 items-start justify-between gap-3 p-4 text-left"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {product(s.productId)?.name} × {s.quantity}
                </p>
                <p className="mt-0.5 truncate text-caption text-muted-foreground">
                  #{s.code} · {name(s.salesRepId)}{showBranches() ? ` · ${branchName(s.branchId)}` : ""}
                </p>
                <p className="flex items-center gap-2 text-caption text-muted-foreground">
                  {formatDate(s.saleDate)} <SaleTypeBadge db={db} sale={s} />
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold">{formatNaira(saleTotal(s))}</p>
                <span className={`status mt-1 ${saleStatusView(s).className}`}>{saleStatusView(s).label}</span>
              </div>
            </button>
            </div>
          ))}
        </div>
        {data.rows.length === 0 && (
          <EmptyState
            title="No sales match these filters"
            detail="Try a wider date range or different filters."
          />
        )}
        <Pagination page={currentPage} pageCount={pageCount} pageSize={PAGE} total={data.rows.length} onPage={setPage} />
      </Panel>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sale #{selected?.code}</DialogTitle>
          </DialogHeader>
          {selected && (
            <dl className="divide-y divide-border text-xs">
              {[
                ["Date", formatDate(selected.saleDate)],
                ["Time", formatTime(selected.createdAt)],
                ...(showBranches() ? [["Branch", db.branches.find((b) => b.id === selected.branchId)?.name ?? "—"]] : []),
                [
                  scope.user.role === "owner" ? "Seller" : "Sales representative",
                  name(selected.salesRepId),
                ],
                ["Product", product(selected.productId)?.name ?? "—"],
                ["Quantity", String(selected.quantity)],
                ...(selected.quantityReturned > 0 ? [["Returned in exchange", String(selected.quantityReturned)]] : []),
                ...(selected.exchangeId ? [["Exchange", `Replacement for ${selected.exchangeId}`]] : []),
                ...(selected.isPromo
                  ? [["Promo item", "Free"]]
                  : [["Unit price", formatNaira(selected.unitPrice)]]),
                ...(selected.discountAmount > 0
                  ? [[
                      "Discount",
                      selected.discountType === "percent"
                        ? `${selected.discountValue}% · ${formatNaira(selected.discountAmount)}`
                        : formatNaira(selected.discountAmount),
                    ]]
                  : []),
                ["Status", selected.status],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between py-2.5">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-semibold capitalize">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between py-3">
                <dt className="font-bold">Total revenue</dt>
                <dd className="text-base font-bold">{formatNaira(saleTotal(selected))}</dd>
              </div>
            </dl>
          )}
          {selected && selected.status === "completed" && (scope.user.role === "owner" || scope.user.role === "sales_rep") && (
            <Button variant="secondary" className="w-full" onClick={() => setInvoiceFor([selected])}>
              <FileText className="size-4" />Generate invoice
            </Button>
          )}
          {selected && scope.user.role === "owner" && selected.status === "completed" && !selected.isPromo && (
            <OwnerSaleAdjustments key={selected.id} db={db} sale={selected} onChanged={setSelected} />
          )}
          {selected &&
            scope.user.role !== "owner" &&
            db.users.find((u) => u.id === selected.salesRepId)?.role === "owner" && (
              <p className="rounded-md bg-muted p-3 text-caption text-muted-foreground">
                Recorded by the Business Owner for this branch. View only.
              </p>
            )}
        </DialogContent>
      </Dialog>
      {invoiceFor && <InvoiceDialog open={!!invoiceFor} onOpenChange={(o) => !o && setInvoiceFor(null)} db={db} sales={invoiceFor} />}
      {scope.canRecordSales && (
        <RecordSaleDialog
          open={recordOpen}
          onOpenChange={setRecordOpen}
          scope={scope}
          defaultBranchId={branchId}
          db={db}
        />
      )}
      {scope.canRaiseOrders && <PlaceOrderDialog open={recordOpen} onOpenChange={setRecordOpen} db={db} scope={scope} />}
    </AppShell>
  );
}

function SaleTypeBadge({ db, sale }: { db: Db; sale: Sale }) {
  const customer = sale.customerId ? db.customers.find((c) => c.id === sale.customerId) : undefined;
  const byOwner = db.users.find((u) => u.id === sale.salesRepId)?.role === "owner";
  return (
    <span className="inline-flex gap-1">
      {sale.customerId ? (
        <span className="status status-violet whitespace-nowrap" title={customer?.name}>
          Customer
        </span>
      ) : (
        <span className="status status-brand whitespace-nowrap" title={sale.walkInName}>
          Walk-in
        </span>
      )}
      {sale.isPromo && (
        <span className="status status-violet whitespace-nowrap" title="Free promo item">
          Promo
        </span>
      )}
      {byOwner && (
        <span className="status status-warning whitespace-nowrap" title="Recorded by the Business Owner">
          Owner sale
        </span>
      )}
    </span>
  );
}

/** Round a value up to 1, 2, 2.5 or 5 × a power of ten (a chart's gridline step). */
function niceCeil(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= value) ?? 10;
  return step * power;
}
