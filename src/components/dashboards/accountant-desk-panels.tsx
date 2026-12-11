import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/kit/confirm-dialog";
import { StatusBadge } from "@/components/kit/status-badge";
import { FieldError, FilterSelect, UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Db } from "@/data/mock-db";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import {
  useConfirmMoneyBatch,
  useMatchUnallocated,
  useRecordUnallocated,
  useUnallocatedTransfers,
  useVoidUnallocated,
  type UnallocatedTransfer,
} from "@/hooks/use-tax";
import { getCustomerSummary, getCustomersForScope } from "@/lib/customer-calculations";
import { formatCompactNaira, formatDate, formatNaira } from "@/lib/format";
import { deliveredStateLabel, type DeliveredPending, type Debtor } from "@/lib/money-desk";
import type { Exception } from "@/lib/money-exceptions";
import type { AccessScope } from "@/lib/session";
import { fieldErrorsFrom } from "@/lib/supabase-helpers";

/*
 * Brief 4.6 on the Money desk: confirmed today and this month, pending by rep,
 * exceptions, unallocated transfers and bulk confirm. Phase 3d.
 */

function Card({
  title,
  meta,
  action,
  children,
  className = "",
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`flex min-w-0 flex-col rounded-[14px] border border-border bg-card shadow-panel ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate text-section font-semibold">{title}</h2>
          {meta && <p className="mt-0.5 truncate text-caption text-muted-foreground">{meta}</p>}
        </div>
        {action}
      </div>
      <div className="min-h-0 flex-1 px-3 pb-4 sm:px-4">{children}</div>
    </section>
  );
}

export function ExceptionsCard({
  exceptions,
  className = "",
}: {
  exceptions: Exception[];
  className?: string;
}) {
  return (
    <Card
      title="Exceptions"
      meta={exceptions.length ? `${exceptions.length} to look at` : "Nothing out of line"}
      className={className}
    >
      {exceptions.length ? (
        <ul className="divide-y divide-border">
          {exceptions.slice(0, 8).map((e) => {
            const body = (
              <>
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                <span className="min-w-0 flex-1">
                  <span className="block text-caption font-medium text-muted-foreground">
                    {e.kind}
                  </span>
                  <span className="block truncate font-medium">{e.title}</span>
                  <span className="block text-caption text-muted-foreground">{e.detail}</span>
                </span>
                {e.amount !== undefined && (
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatCompactNaira(e.amount)}
                  </span>
                )}
              </>
            );
            return (
              <li key={e.key}>
                {e.to ? (
                  <Link
                    to={e.to.path as never}
                    search={e.to.search as never}
                    params={e.to.params as never}
                    className="flex items-start gap-3 rounded-lg px-2 py-2.5 text-label hover:bg-muted"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 px-2 py-2.5 text-label">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex min-h-32 flex-col items-center justify-center gap-2 text-caption text-muted-foreground">
          <CheckCircle2 className="size-5 text-success" />
          No cash held too long, no ledger out of balance, nothing unmatched.
        </p>
      )}
      <p className="px-2 pt-2 text-caption text-muted-foreground">
        Shortages and daily closes appear here once the rep's daily close is built (Phase 4).
      </p>
    </Card>
  );
}

/** Goods supplied but not paid, by rep (brief 4.6 "Pending by customer and rep"). */
export function PendingByRep({ debtors }: { debtors: Debtor[] }) {
  const reps = useMemo(() => {
    const m = new Map<
      string,
      { repId: string; name: string; owed: number; customers: number; oldest: number }
    >();
    for (const d of debtors) {
      const key = d.repId ?? "none";
      const r = m.get(key) ?? {
        repId: key,
        name: d.repId ? d.repName : "No rep",
        owed: 0,
        customers: 0,
        oldest: 0,
      };
      r.owed += d.owed;
      r.customers += 1;
      r.oldest = Math.max(r.oldest, d.oldestDays);
      m.set(key, r);
    }
    return [...m.values()].sort((a, b) => b.owed - a.owed);
  }, [debtors]);
  if (!reps.length)
    return (
      <p className="flex min-h-40 items-center justify-center text-caption text-muted-foreground">
        Nothing pending.
      </p>
    );
  return (
    <ul className="divide-y divide-border">
      {reps.slice(0, 6).map((r) => (
        <li key={r.repId} className="flex items-center gap-3 px-2 py-2.5">
          <UserAvatar name={r.name} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{r.name}</span>
            <span className="block text-caption text-muted-foreground">
              {r.customers} customer{r.customers === 1 ? "" : "s"} · oldest {r.oldest} day
              {r.oldest === 1 ? "" : "s"}
            </span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-destructive">
            {formatCompactNaira(r.owed)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- unallocated transfers ----------

export function UnallocatedCard({
  db,
  scope,
  className = "",
}: {
  db: Db;
  scope: AccessScope;
  className?: string;
}) {
  const q = useUnallocatedTransfers();
  const open = (q.data ?? []).filter((t) => t.status === "open");
  const [recording, setRecording] = useState(false);
  const [matching, setMatching] = useState<UnallocatedTransfer | null>(null);
  const [voiding, setVoiding] = useState<UnallocatedTransfer | null>(null);
  const voidT = useVoidUnallocated();
  const total = open.reduce((t, x) => t + x.amount, 0);
  return (
    <Card
      title="Transfers to match"
      meta={
        open.length
          ? `${open.length} unallocated · ${formatNaira(total)}`
          : "Money in the company account with no clear customer"
      }
      className={className}
      action={
        <Button size="sm" variant="secondary" className="h-8" onClick={() => setRecording(true)}>
          <Plus /> Record
        </Button>
      }
    >
      {open.length ? (
        <ul className="divide-y divide-border">
          {open.slice(0, 6).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-2 py-2.5 text-label">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{t.payerName || "Unknown payer"}</span>
                <span className="block text-caption text-muted-foreground">
                  {formatDate(t.receivedDate)} · {t.reference}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatNaira(t.amount)}</span>
              <span className="flex shrink-0 gap-1">
                <Button size="sm" className="h-8" onClick={() => setMatching(t)}>
                  Match
                </Button>
                <Button size="sm" variant="ghost" className="h-8" onClick={() => setVoiding(t)}>
                  Void
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex min-h-32 items-center justify-center px-4 text-center text-caption text-muted-foreground">
          Nothing unallocated. When a transfer lands and you can't tell whose it is, record it here
          and match it later.
        </p>
      )}
      <RecordUnallocatedDialog
        open={recording}
        onOpenChange={setRecording}
        today={db.tenant.referenceDate}
      />
      <MatchDialog transfer={matching} onClose={() => setMatching(null)} db={db} scope={scope} />
      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(o) => !o && setVoiding(null)}
        title="Void this transfer?"
        description={
          voiding
            ? `${formatNaira(voiding.amount)} · ${voiding.reference}. It leaves the list and stays on record.`
            : undefined
        }
        confirmLabel="Void"
        reason={{ label: "Reason", required: true, placeholder: "e.g. reversed by the bank" }}
        onConfirm={async (reason) => {
          try {
            await voidT.mutateAsync({ p_transfer_id: voiding!.id, p_reason: reason });
            toast.success("Transfer voided");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not void it.");
          }
        }}
      />
    </Card>
  );
}

const UNALLOC_FIELDS = ["amount", "reference", "receivedDate", "form"] as const;
function RecordUnallocatedDialog({
  open,
  onOpenChange,
  today,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  today: string;
}) {
  const record = useRecordUnallocated();
  const key = useIdempotencyKey(open);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [payer, setPayer] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Partial<Record<(typeof UNALLOC_FIELDS)[number], string>>>(
    {},
  );
  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(today);
    setPayer("");
    setReference("");
    setNote("");
    setErrors({});
  }, [open, today]);
  return (
    <Dialog open={open} onOpenChange={(o) => !record.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record an unallocated transfer</DialogTitle>
          <DialogDescription>
            Money in the company account that you can't match to a customer yet. It doesn't change
            any customer's debt until you match it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs">Amount (₦) *</Label>
            <Input
              className="mt-1.5"
              type="number"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label="Amount"
            />
            <FieldError message={errors.amount} />
          </div>
          <div>
            <Label className="text-xs">Received on *</Label>
            <Input
              className="mt-1.5"
              type="date"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Received on"
            />
            <FieldError message={errors.receivedDate} />
          </div>
          <div>
            <Label className="text-xs">Bank reference *</Label>
            <Input
              className="mt-1.5"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-label="Bank reference"
            />
            <FieldError message={errors.reference} />
          </div>
          <div>
            <Label className="text-xs">Name on the transfer</Label>
            <Input
              className="mt-1.5"
              value={payer}
              onChange={(e) => setPayer(e.target.value)}
              aria-label="Name on the transfer"
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Note</Label>
            <Textarea
              className="mt-1.5"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Note"
            />
          </div>
        </div>
        <FieldError message={errors.form} />
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={record.isPending}
          >
            Cancel
          </Button>
          <Button
            disabled={record.isPending || !(Number(amount) > 0)}
            onClick={async () => {
              setErrors({});
              try {
                await record.mutateAsync({
                  p_amount: Number(amount),
                  p_received_date: date,
                  p_payer_name: payer.trim() || null,
                  p_reference: reference.trim(),
                  p_note: note.trim() || null,
                  p_idempotency_key: key,
                });
                toast.success("Transfer recorded as unallocated");
                onOpenChange(false);
              } catch (e) {
                setErrors(fieldErrorsFrom(e, UNALLOC_FIELDS));
              }
            }}
          >
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MatchDialog({
  transfer,
  onClose,
  db,
  scope,
}: {
  transfer: UnallocatedTransfer | null;
  onClose: () => void;
  db: Db;
  scope: AccessScope;
}) {
  const match = useMatchUnallocated();
  const [customerId, setCustomerId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setCustomerId("");
    setError("");
  }, [transfer]);
  const customers = getCustomersForScope(db, scope)
    .filter((c) => c.status === "active")
    .sort((a, b) => a.name.localeCompare(b.name));
  const owed = customerId
    ? getCustomerSummary(
        db,
        customers.find((c) => c.id === customerId)!,
      ).owed
    : 0;
  return (
    <Dialog open={!!transfer} onOpenChange={(o) => !o && !match.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Match to a customer</DialogTitle>
          <DialogDescription>
            {transfer &&
              `${formatNaira(transfer.amount)} received ${formatDate(transfer.receivedDate)} · ${transfer.reference}${transfer.payerName ? ` · ${transfer.payerName}` : ""}. It is recorded as a confirmed transfer on their account and their rep is told.`}
          </DialogDescription>
        </DialogHeader>
        <FilterSelect
          label="Customer"
          className="w-full"
          value={customerId || "none"}
          onChange={(v) => setCustomerId(v === "none" ? "" : v)}
          options={[
            { value: "none", label: "Choose a customer" },
            ...customers.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        {customerId && (
          <p className="text-caption text-muted-foreground">
            They owe {formatNaira(owed)} now
            {transfer && owed < transfer.amount
              ? "; the rest stays as credit on their account"
              : ""}
            .
          </p>
        )}
        <FieldError message={error} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={match.isPending}>
            Cancel
          </Button>
          <Button
            disabled={match.isPending || !customerId}
            onClick={async () => {
              setError("");
              try {
                await match.mutateAsync({ p_transfer_id: transfer!.id, p_customer_id: customerId });
                toast.success("Transfer matched and confirmed");
                onClose();
              } catch (e) {
                setError(fieldErrorsFrom(e, [] as const).form ?? "Could not match it.");
              }
            }}
          >
            Match and confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- bulk confirm ----------

export type BulkItem = {
  kind: "payment" | "walk_in";
  id: string;
  from: string;
  method: string;
  amount: number;
};

/** One review step for several items; all are confirmed together or none is. */
export function BulkConfirmDialog({
  items,
  open,
  onOpenChange,
  onDone,
}: {
  items: BulkItem[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) {
  const batch = useConfirmMoneyBatch();
  const key = useIdempotencyKey(open);
  const total = items.reduce((t, i) => t + i.amount, 0);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone="primary"
      title={`Confirm ${items.length} item${items.length === 1 ? "" : "s"}, ${formatNaira(total)}?`}
      description="Each one counts as received now: customer debts go down and reps' sales count. If any one can't be confirmed, none is."
      confirmLabel={`Confirm ${formatNaira(total)}`}
      onConfirm={async () => {
        try {
          await batch.mutateAsync({
            p_payment_ids: items.filter((i) => i.kind === "payment").map((i) => i.id),
            p_walk_in_order_ids: items.filter((i) => i.kind === "walk_in").map((i) => i.id),
            p_idempotency_key: key,
          });
          toast.success(`${items.length} confirmed · ${formatNaira(total)}`);
          onDone();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Nothing was confirmed. Try again.");
        }
      }}
    >
      <ul className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-border p-3 text-label">
        {items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span className="truncate">
              {i.from} <span className="text-caption text-muted-foreground">· {i.method}</span>
            </span>
            <span className="shrink-0 tabular-nums">{formatNaira(i.amount)}</span>
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}

/**
 * Delivered orders not yet paid, oldest first (brief 4.1 step 5): the customer, the rep,
 * when it was delivered, what is still owed, and where the money is.
 */
export function DeliveredOrders({
  rows,
  code,
}: {
  rows: DeliveredPending[];
  code: (orderId: string) => string | undefined;
}) {
  if (!rows.length)
    return (
      <p className="flex min-h-40 items-center justify-center text-caption text-muted-foreground">
        No delivered order is waiting for payment.
      </p>
    );
  const tone = { awaiting_payment: "neutral", with_rep: "info", to_confirm: "warning" } as const;
  return (
    <>
      <ul className="divide-y divide-border">
        {rows.slice(0, 8).map((d) => (
          <li key={d.orderId}>
            <Link
              to="/customers/$customerId"
              params={{ customerId: d.customerId }}
              className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.customerName}</span>
                <span className="block truncate text-caption text-muted-foreground">
                  {code(d.orderId) ?? "Order"} · {d.repName} · delivered {formatDate(d.deliveredOn)}
                  {d.days > 0 && ` · ${d.days} day${d.days === 1 ? "" : "s"}`}
                  {d.paid > 0.004 &&
                    ` · ${formatCompactNaira(d.paid)} of ${formatCompactNaira(d.total)} paid`}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-semibold tabular-nums">{formatCompactNaira(d.left)}</span>
                <StatusBadge tone={tone[d.state]}>{deliveredStateLabel[d.state]}</StatusBadge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > 8 && (
        <p className="px-2 pt-2 text-caption text-muted-foreground">
          {rows.length - 8} more · open the customer to see each order.
        </p>
      )}
    </>
  );
}
