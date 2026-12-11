import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Banknote, Loader2, LogIn, LogOut, MapPin, Plus, Search, Store, Timer } from "lucide-react";
import { toast } from "sonner";

import { RecordCustomerPaymentDialog } from "@/components/customers/customer-dialogs";
import { PlaceOrderDialog } from "@/components/orders/place-order-dialog";
import { EmptyState } from "@/components/shared";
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
import { Textarea } from "@/components/ui/textarea";
import type { Db } from "@/data/mock-db";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { orderTotal, useCustomerOrders } from "@/hooks/use-orders";
import {
  useCheckOut,
  useOpenVisit,
  useStartVisit,
  useTicker,
  type Visit,
} from "@/hooks/use-visits";
import { getCustomersForScope } from "@/lib/customer-calculations";
import { formatNaira } from "@/lib/format";
import type { VisitOutcome } from "@/lib/rpc";
import { FEATURES } from "@/lib/features";
import { getAccessScope, useCurrentUserId, type AccessScope } from "@/lib/session";
import {
  CHECKOUT_OUTCOMES,
  formatTimer,
  ordersInVisit,
  outcomeLabel,
  secondsBetween,
  suggestOutcome,
} from "@/lib/visits";

/*
 * The rep's visit (brief Phase 4.1 / 7): pick customer → Check in → Raise order →
 * (record cash collected) → Check out. No location is sent (GPS is a later phase).
 * Every step carries the device time and an idempotency key, so it fits offline sync.
 */

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });

/** What happened in the open visit so far: orders raised and cash recorded. */
function useVisitActivity(db: Db, visit: Visit | null) {
  const { data: orders = [] } = useCustomerOrders(!!visit);
  return useMemo(() => {
    if (!visit) return { orders: [], cash: 0 };
    const raised = ordersInVisit(orders, visit).filter(
      (o) => o.status !== "cancelled" && o.status !== "voided",
    );
    const from = Date.parse(visit.checkInAt);
    const cash = db.customerPayments
      .filter(
        (p) =>
          p.receivedBy === visit.repId &&
          p.customerId === visit.customerId &&
          p.status !== "declined" &&
          Date.parse(p.createdAt) >= from - 1000,
      )
      .reduce((s, p) => s + p.amount, 0);
    return { orders: raised, cash };
  }, [db.customerPayments, orders, visit]);
}

export function CheckOutDialog({
  open,
  onOpenChange,
  visit,
  customerName,
  ordersRaised,
  cashCollected,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  visit: Visit;
  customerName: string;
  ordersRaised: number;
  cashCollected: number;
}) {
  const checkOut = useCheckOut();
  const key = useIdempotencyKey(open);
  const [outcome, setOutcome] = useState<VisitOutcome>("no_order");
  const [note, setNote] = useState("");
  const now = useTicker(1000);
  useEffect(() => {
    if (!open) return;
    setOutcome(suggestOutcome(ordersRaised, cashCollected > 0));
    setNote("");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () =>
    checkOut.mutate(
      {
        p_visit_id: visit.id,
        p_lat: null,
        p_lng: null,
        p_outcome: outcome,
        p_note: note.trim() || null,
        p_client_time: new Date().toISOString(),
        p_idempotency_key: key,
      },
      {
        onSuccess: (v) => {
          const m = Math.floor(secondsBetween(v.checkInAt, v.checkOutAt ?? Date.now()) / 60);
          toast.success(`Checked out of ${customerName}`, {
            description: `${m} min · ${outcomeLabel[outcome]}`,
          });
          onOpenChange(false);
        },
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Check out of {customerName}</DialogTitle>
          <DialogDescription>
            In since {time(visit.checkInAt)} · {formatTimer(secondsBetween(visit.checkInAt, now))}
            {ordersRaised > 0 && ` · ${ordersRaised} order${ordersRaised === 1 ? "" : "s"} raised`}
            {cashCollected > 0 && ` · ${formatNaira(cashCollected)} cash recorded`}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-label font-medium">How did it go?</legend>
          <div className="grid grid-cols-2 gap-2">
            {CHECKOUT_OUTCOMES.map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={outcome === o}
                onClick={() => setOutcome(o)}
                className={`min-h-12 rounded-lg border px-3 text-label font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  outcome === o
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border hover:bg-muted"
                }`}
              >
                {outcomeLabel[o]}
              </button>
            ))}
          </div>
          {outcome === "order_taken" && ordersRaised === 0 && (
            <p className="text-caption text-warning">
              No order was raised in this visit. Raise it before you check out.
            </p>
          )}
        </fieldset>
        <Textarea
          aria-label="Visit note"
          placeholder="Note (optional): e.g. owner away, call back Friday"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={checkOut.isPending}
          >
            Stay checked in
          </Button>
          <Button onClick={submit} disabled={checkOut.isPending}>
            {checkOut.isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
            Check out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Raise order, record cash and check out, for the open visit. Renders the dialogs too. */
function useVisitActions(db: Db, scope: AccessScope, visit: Visit) {
  const [dialog, setDialog] = useState<"order" | "cash" | "out" | null>(null);
  const activity = useVisitActivity(db, visit);
  const customer = db.customers.find((c) => c.id === visit.customerId) ?? null;
  const customerName = customer?.name ?? "this customer";
  const dialogs = (
    <>
      <PlaceOrderDialog
        open={dialog === "order"}
        onOpenChange={(o) => setDialog(o ? "order" : null)}
        db={db}
        scope={scope}
        presetCustomerId={visit.customerId}
      />
      {customer && (
        <RecordCustomerPaymentDialog
          open={dialog === "cash"}
          onOpenChange={(o) => setDialog(o ? "cash" : null)}
          actorId={scope.user.id}
          customer={customer}
        />
      )}
      <CheckOutDialog
        open={dialog === "out"}
        onOpenChange={(o) => setDialog(o ? "out" : null)}
        visit={visit}
        customerName={customerName}
        ordersRaised={activity.orders.length}
        cashCollected={activity.cash}
      />
    </>
  );
  return { open: setDialog, activity, customer, customerName, dialogs };
}

/** The open visit, in full: on the Visits screen and the customer's page. */
export function OpenVisitCard({ db, scope, visit }: { db: Db; scope: AccessScope; visit: Visit }) {
  const now = useTicker(1000);
  const { open, activity, customer, customerName, dialogs } = useVisitActions(db, scope, visit);
  return (
    <section
      aria-label="Visit in progress"
      className="rounded-[14px] border border-primary/30 bg-gradient-to-br from-primary-soft via-primary-soft/50 to-card p-4 shadow-panel sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-caption font-medium text-muted-foreground">
            <span className="relative flex size-2.5" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
            </span>
            Checked in at {time(visit.checkInAt)}
          </p>
          <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight sm:text-2xl">
            {customerName}
          </h2>
          {customer?.address && (
            <p className="truncate text-caption text-muted-foreground">{customer.address}</p>
          )}
        </div>
        <p className="shrink-0 text-right" aria-label="Time in this visit">
          <span className="block text-[1.75rem] font-extrabold leading-none tabular-nums sm:text-[2.25rem]">
            {formatTimer(secondsBetween(visit.checkInAt, now))}
          </span>
          <span className="text-caption text-muted-foreground">in the shop</span>
        </p>
      </div>

      <ol className="mt-5 grid grid-cols-3 gap-2 text-center text-caption" aria-label="Visit steps">
        <li className="rounded-lg bg-card/80 px-2 py-2 font-medium text-primary">1 · Checked in</li>
        <li
          className={`rounded-lg px-2 py-2 font-medium ${activity.orders.length ? "bg-card/80 text-primary" : "bg-card/50 text-muted-foreground"}`}
        >
          2 ·{" "}
          {activity.orders.length
            ? `${activity.orders.length} order${activity.orders.length === 1 ? "" : "s"}`
            : "Raise order"}
        </li>
        <li className="rounded-lg bg-card/50 px-2 py-2 font-medium text-muted-foreground">
          3 · Check out
        </li>
      </ol>

      {(activity.orders.length > 0 || activity.cash > 0) && (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-card text-label">
          {activity.orders.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="truncate">
                Order {o.code}
                <span className="ml-1.5 text-caption text-muted-foreground">
                  {o.lines.length} line{o.lines.length === 1 ? "" : "s"}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatNaira(orderTotal(o))}
              </span>
            </li>
          ))}
          {activity.cash > 0 && (
            <li className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span>Cash collected</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatNaira(activity.cash)}
              </span>
            </li>
          )}
        </ul>
      )}

      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button className="col-span-2 min-h-12 text-base sm:min-h-10" onClick={() => open("order")}>
          <Plus />
          Raise order
        </Button>
        {/* 0070: the Accountant records cash the rep hands in (FEATURES.repRecordsCash). */}
        {FEATURES.repRecordsCash && (
          <Button
            variant="secondary"
            className="min-h-12 sm:min-h-10"
            onClick={() => open("cash")}
            disabled={!customer}
          >
            <Banknote />
            Cash collected
          </Button>
        )}
        <Button variant="outline" className="min-h-12 sm:min-h-10" onClick={() => open("out")}>
          <LogOut />
          Check out
        </Button>
      </div>
      {dialogs}
    </section>
  );
}

/** No open visit: pick one of the rep's customers and check in. */
export function StartVisit({ db, scope }: { db: Db; scope: AccessScope }) {
  const [query, setQuery] = useState("");
  const { start, pending, busy } = useStartVisit();
  const mine = useMemo(
    () =>
      getCustomersForScope(db, scope)
        .filter((c) => c.status === "active" && c.assignedRepId === scope.user.id)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db, scope],
  );
  const q = query.trim().toLowerCase();
  const shown = q
    ? mine.filter((c) =>
        `${c.name} ${c.address} ${c.phone} ${c.contactPerson}`.toLowerCase().includes(q),
      )
    : mine;

  return (
    <section
      aria-label="Start a visit"
      className="rounded-[14px] border border-border bg-card shadow-panel"
    >
      <div className="border-b border-border p-4 sm:p-5">
        <h2 className="text-section font-semibold">Start a visit</h2>
        <p className="mt-0.5 text-caption text-muted-foreground">
          Pick the shop you are at, then check in. Orders are raised inside the visit.
        </p>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Find a customer"
            placeholder="Find a customer by name, area or phone"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 pl-9 text-base sm:h-10 sm:text-sm"
          />
        </div>
      </div>
      {shown.length ? (
        <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
          {shown.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                <Store className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="block truncate text-caption text-muted-foreground">
                  {c.address || c.contactPerson || c.phone}
                </span>
              </span>
              <Button
                className="min-h-11 shrink-0 sm:min-h-9"
                onClick={() => start(c.id, c.name)}
                disabled={busy}
              >
                {pending === c.id ? <Loader2 className="animate-spin" /> : <LogIn />}
                Check in
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={MapPin}
          title={mine.length ? "No customer matches" : "No customers assigned to you yet"}
          detail={
            mine.length ? "Try another name or area." : "Ask your manager to assign shops to you."
          }
        />
      )}
    </section>
  );
}

/** The rep's guided visit: the open visit, or the customer picker. */
export function RepVisitFlow({ db, scope }: { db: Db; scope: AccessScope }) {
  const open = useOpenVisit();
  if (open.isLoading)
    return (
      <div className="flex min-h-40 items-center justify-center rounded-[14px] border border-border bg-card">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  return open.data ? (
    <OpenVisitCard db={db} scope={scope} visit={open.data} />
  ) : (
    <StartVisit db={db} scope={scope} />
  );
}

/**
 * While a rep is checked in, a slim bar on every other screen: the shop, a live timer,
 * Raise order and Check out (brief Phase 7). Hidden where the open visit is already shown in full.
 */
export function OpenVisitBar() {
  const { db } = useLiveWorkspace();
  const scope = getAccessScope(db, useCurrentUserId());
  const isRep = scope.user.role === "sales_rep";
  const open = useOpenVisit();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Visits, Today and the customer's own page already show the open visit in full.
  if (
    !isRep ||
    !open.data ||
    pathname === "/visits" ||
    pathname === "/" ||
    pathname === `/customers/${open.data.customerId}`
  )
    return null;
  return <OpenVisitBarInner db={db} scope={scope} visit={open.data} />;
}

function OpenVisitBarInner({ db, scope, visit }: { db: Db; scope: AccessScope; visit: Visit }) {
  const now = useTicker(1000);
  const { open, customerName, dialogs } = useVisitActions(db, scope, visit);
  return (
    <div
      role="region"
      aria-label="Visit in progress"
      className="sticky top-2 z-30 mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft/95 px-3 py-2 shadow-panel backdrop-blur sm:gap-3 sm:px-4"
    >
      <Link
        to="/visits"
        className="flex min-w-0 flex-1 items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Timer className="size-4 shrink-0 text-primary" />
        <span className="min-w-0">
          <span className="block truncate text-label font-semibold">{customerName}</span>
          <span className="block text-caption tabular-nums text-muted-foreground">
            {formatTimer(secondsBetween(visit.checkInAt, now))} in the shop
          </span>
        </span>
      </Link>
      <Button size="sm" className="min-h-10 sm:min-h-8" onClick={() => open("order")}>
        <Plus />
        <span className="hidden sm:inline">Raise order</span>
        <span className="sm:hidden">Order</span>
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="min-h-10 sm:min-h-8"
        onClick={() => open("out")}
      >
        <LogOut />
        <span className="hidden sm:inline">Check out</span>
        <span className="sm:hidden">Out</span>
      </Button>
      {dialogs}
    </div>
  );
}
