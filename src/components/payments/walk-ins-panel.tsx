import { useMemo, useState } from "react";
import { Ban, CircleCheck, Clock, Loader2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";

import {
  errorMessage,
  FieldError,
  FilterSelect,
  MetricCard,
  UserAvatar,
} from "@/components/shared";
import { FilterBar } from "@/components/kit/filter-bar";
import {
  Pagination,
  Table,
  TableCard,
  TableEmpty,
  Td,
  TdActions,
  Th,
  THead,
  Tr,
} from "@/components/kit/data-table";
import { StatusBadge } from "@/components/kit/status-badge";
import { PeriodFilter, usePeriodFilter } from "@/components/period-filter";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Db } from "@/data/mock-db";
import { useConfirmWalkInSale, useDeclineWalkInSale } from "@/hooks/use-customer-payments";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { usePagination } from "@/hooks/use-pagination";
import { formatDate, formatNaira, formatNumber, formatTime, roleLabel } from "@/lib/format";
import {
  getWalkIns,
  walkInStateLabel,
  walkInStateTone,
  walkInTotals,
  type WalkIn,
  type WalkInState,
} from "@/lib/money-desk";
import type { AccessScope } from "@/lib/session";

const STATES: WalkInState[] = ["pending", "confirmed", "declined", "counted"];

/**
 * Walk-in sales (Phase 3c). The goods leave stock when the sale is recorded, but the
 * sale only counts once the Accountant (or Owner) confirms the takings. Managers and
 * storekeepers see their own; only the Accountant and Owner confirm or decline.
 */
export function WalkInsPanel({
  db,
  scope,
  initialState = "all",
}: {
  db: Db;
  scope: AccessScope;
  initialState?: string;
}) {
  const today = db.tenant.referenceDate;
  const {
    state: periodState,
    setState: setPeriodState,
    range,
    label: rangeLabel,
  } = usePeriodFilter(today);
  const [q, setQ] = useState("");
  const [state, setState] = useState(initialState);
  const [recordedBy, setRecordedBy] = useState("all");
  const [deciding, setDeciding] = useState<{ sale: WalkIn; action: "confirm" | "decline" } | null>(
    null,
  );
  const confirmer = scope.canConfirmPayments;

  const rows = useMemo(
    () =>
      getWalkIns(db, scope, {
        range: state === "pending" ? undefined : range,
        state,
        recordedBy,
        q,
      }),
    [db, scope, range.from, range.to, state, recordedBy, q], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const all = useMemo(() => getWalkIns(db, scope), [db, scope]);
  const inPeriod = all.filter((w) => w.date >= range.from && w.date <= range.to);
  const waiting = walkInTotals(all.filter((w) => w.state === "pending"));
  const confirmed = walkInTotals(
    inPeriod.filter((w) => w.state === "confirmed" || w.state === "counted"),
  );
  const declined = walkInTotals(inPeriod.filter((w) => w.state === "declined"));
  const paging = usePagination(rows, 25);

  const recorders = [...new Map(all.map((w) => [w.recordedBy, w.recordedByName])).entries()];
  const filtering = !!q || state !== "all" || recordedBy !== "all";
  const clear = () => {
    setQ("");
    setState("all");
    setRecordedBy("all");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <MetricCard
          icon={Clock}
          tone="warning"
          label="Awaiting confirmation"
          value={formatNaira(waiting.total)}
          detail={`${formatNumber(waiting.count)} walk-in sale${waiting.count === 1 ? "" : "s"} · any date`}
        />
        <MetricCard
          icon={CircleCheck}
          tone="success"
          label="Counted as sales"
          value={formatNaira(confirmed.total)}
          detail={`${formatNumber(confirmed.count)} sale${confirmed.count === 1 ? "" : "s"} · ${rangeLabel}`}
        />
        <MetricCard
          icon={Ban}
          tone="danger"
          label="Declined"
          value={formatNaira(declined.total)}
          detail={`${formatNumber(declined.count)} sale${declined.count === 1 ? "" : "s"} · goods out, not counted`}
        />
      </div>

      <TableCard
        toolbar={
          <FilterBar
            search={{
              value: q,
              onChange: setQ,
              placeholder: "Search buyer, phone, who recorded it",
            }}
            active={filtering}
            onClear={clear}
            className="mb-0 w-full"
          >
            <PeriodFilter today={today} value={periodState} onChange={setPeriodState} />
            <FilterSelect
              label="Recorded by"
              value={recordedBy}
              onChange={setRecordedBy}
              className="w-full sm:w-44"
              options={[
                { value: "all", label: "Anyone" },
                ...recorders.map(([id, name]) => ({ value: id, label: name })),
              ]}
            />
            <FilterSelect
              label="Status"
              value={state}
              onChange={setState}
              className="w-full sm:w-48"
              options={[
                { value: "all", label: "All statuses" },
                ...STATES.map((s) => ({ value: s, label: walkInStateLabel[s] })),
              ]}
            />
          </FilterBar>
        }
        footer={
          <Pagination
            page={paging.page}
            pageCount={paging.pageCount}
            pageSize={paging.pageSize}
            total={paging.total}
            onPage={paging.setPage}
          />
        }
      >
        <Table minWidth={820}>
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>Buyer</Th>
              <Th>Recorded by</Th>
              <Th align="right">Items</Th>
              <Th align="right">Amount</Th>
              <Th>Status</Th>
              <Th srOnly>Actions</Th>
            </tr>
          </THead>
          <tbody>
            {paging.pageItems.map((w) => (
              <Tr key={w.orderId}>
                <Td muted>
                  {formatDate(w.date)}
                  <span className="block text-caption">{formatTime(w.at)}</span>
                </Td>
                <Td>
                  <p className="max-w-56 truncate font-medium">{w.buyer}</p>
                  <p className="max-w-56 truncate text-caption text-muted-foreground">
                    {w.state === "declined" && w.reason
                      ? `Declined: ${w.reason}`
                      : w.phone || "Walk-in"}
                  </p>
                </Td>
                <Td>
                  <span className="flex items-center gap-2.5">
                    <UserAvatar name={w.recordedByName} size="sm" />
                    <span className="min-w-0">
                      <span className="block max-w-40 truncate">{w.recordedByName}</span>
                      <span className="block text-caption text-muted-foreground">
                        {w.recordedByRole === "storekeeper"
                          ? "Warehouse counter"
                          : w.recordedByRole
                            ? roleLabel[w.recordedByRole]
                            : ""}
                      </span>
                    </span>
                  </span>
                </Td>
                <Td numeric>{formatNumber(w.units)}</Td>
                <Td
                  numeric
                  className={`font-semibold ${w.state === "declined" ? "text-muted-foreground line-through" : ""}`}
                >
                  {formatNaira(w.amount)}
                </Td>
                <Td>
                  <StatusBadge tone={walkInStateTone[w.state]}>
                    {walkInStateLabel[w.state]}
                  </StatusBadge>
                  {w.state === "confirmed" && w.confirmedByName !== "—" && (
                    <span className="mt-1 block text-caption text-muted-foreground">
                      by {w.confirmedByName}
                    </span>
                  )}
                </Td>
                <TdActions>
                  {confirmer && w.state === "pending" && (
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={() => setDeciding({ sale: w, action: "confirm" })}
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 text-destructive"
                        onClick={() => setDeciding({ sale: w, action: "decline" })}
                      >
                        Decline
                      </Button>
                    </div>
                  )}
                </TdActions>
              </Tr>
            ))}
            {rows.length === 0 && (
              <TableEmpty
                colSpan={7}
                title={filtering ? "No walk-in sales match" : "No walk-in sales in this period"}
                detail={filtering ? "Try other filters." : `${rangeLabel}. Try a longer period.`}
                action={
                  filtering ? (
                    <Button variant="secondary" size="sm" onClick={clear}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            )}
          </tbody>
        </Table>
      </TableCard>

      <WalkInDecision db={db} decision={deciding} onClose={() => setDeciding(null)} />
    </div>
  );
}

export function WalkInDecision({
  db,
  decision,
  onClose,
}: {
  db: Db;
  decision: { sale: WalkIn; action: "confirm" | "decline" } | null;
  onClose: () => void;
}) {
  const open = !!decision;
  const confirm = useConfirmWalkInSale();
  const decline = useDeclineWalkInSale();
  const key = useIdempotencyKey(open);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const busy = confirm.isPending || decline.isPending;
  const sale = decision?.sale;
  const productName = (id: string) => db.products.find((p) => p.id === id)?.name ?? "Product";

  async function submit() {
    if (!decision) return;
    setError("");
    if (decision.action === "decline" && !reason.trim()) {
      setError("A decline reason is required");
      return;
    }
    try {
      if (decision.action === "confirm") {
        await confirm.mutateAsync({ p_order_id: decision.sale.orderId, p_idempotency_key: key });
        toast.success("Walk-in sale confirmed", {
          description: `${formatNaira(decision.sale.amount)} now counts as sales.`,
        });
      } else {
        await decline.mutateAsync({ p_order_id: decision.sale.orderId, p_reason: reason.trim() });
        toast.success("Walk-in takings declined", {
          description: `${decision.sale.recordedByName} has been told why.`,
        });
      }
      setReason("");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && !busy && (setReason(""), setError(""), onClose())}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {decision?.action === "decline" ? "Decline walk-in takings" : "Confirm walk-in takings"}
          </DialogTitle>
          <DialogDescription>
            {decision?.action === "decline"
              ? "The goods have left stock. Declining means the money was not received as recorded; the sale will not count."
              : "Confirm only once you have the money. The sale then counts as sales."}
          </DialogDescription>
        </DialogHeader>
        {sale && (
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-label">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{sale.buyer}</span>
              <span className="font-bold tabular-nums">{formatNaira(sale.amount)}</span>
            </div>
            <p className="mt-0.5 text-caption text-muted-foreground">
              {formatDate(sale.date)} · recorded by {sale.recordedByName}
            </p>
            <ul className="mt-2 space-y-1 border-t border-border pt-2 text-caption">
              {sale.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3">
                  <span className="truncate">
                    {productName(l.productId)} × {formatNumber(l.quantity)}
                    {l.isPromo ? " (promo)" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {decision?.action === "decline" && (
          <div className="space-y-1.5">
            <Label htmlFor="walk-in-reason">Reason *</Label>
            <Textarea
              id="walk-in-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Cash short by ₦2,000"
            />
          </div>
        )}
        <FieldError message={error} />
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={decision?.action === "decline" ? "danger" : "primary"}
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy && <Loader2 className="animate-spin" />}
            {decision?.action === "decline" ? (
              "Decline"
            ) : (
              <>
                <ShoppingBag />
                Confirm {sale ? formatNaira(sale.amount) : ""}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
