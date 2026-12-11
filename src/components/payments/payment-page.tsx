import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isEnabled, showBranches } from "@/lib/features";
import { Link, useSearch } from "@tanstack/react-router";
import { Ban, Check, CircleCheck, Clock, Eye, HandCoins, Landmark, Wallet, X } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { DataGate, FieldError, FilterSelect, MetricCard, UserAvatar } from "@/components/shared";
import { FilterBar } from "@/components/kit/filter-bar";
import { Pagination, Table, TableCard, TableEmpty, Td, TdActions, Th, THead, Tr } from "@/components/kit/data-table";
import { RowActions } from "@/components/kit/row-actions";
import { CustomerPaymentsPanel } from "@/components/payments/customer-payments-panel";
import { WalkInsPanel } from "@/components/payments/walk-ins-panel";
import { RecordCustomerPaymentDialog } from "@/components/customers/customer-dialogs";
import { getWalkIns } from "@/lib/money-desk";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePagination } from "@/hooks/use-pagination";
import type { PaymentSearch } from "@/lib/payment-search";
import { Badge } from "@/components/ui/badge";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { CustomerPayment, CustomerPaymentStatus, Db, Payment } from "@/data/mock-db";
import { saleTotal } from "@/lib/calculations";
import { orderIdOf } from "@/lib/customer-calculations";
import { formatDate, formatNaira, formatTime } from "@/lib/format";
import { MethodFilter, PeriodFilter, usePeriodFilter } from "@/components/period-filter";
import {
  getPaymentActions,
  getPaymentEntriesForScope,
  getPaymentOverviewSummary,
  getRepPaymentSummary,
  isRepCollection,
  isValidPaymentPeriod,
  paymentMethodLabel,
  paymentStatusLabel,
  validatePaymentReconciliation,
  type PaymentEntry,
  type PaymentKind,
} from "@/lib/payment-calculations";
import { getAccessScope, useCurrentUserId, type AccessScope } from "@/lib/session";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useAcknowledgePayment, useConfirmPayment, useDeclinePayment, useSubmitPayment, useVoidPayment } from "@/hooks/use-payments";
import { useAcknowledgeCustomerPayment, useConfirmCustomerPayment, useDeclineCustomerPayment, useVoidCustomerPayment } from "@/hooks/use-customer-payments";
import {
  runWrite,
  validateAcknowledgePayment,
  validateConfirmPayment,
  validateDeclinePayment,
  validatePaymentSubmission,
  validateVoidPayment,
  type FieldErrors,
} from "@/lib/validation";

const tone: Record<CustomerPaymentStatus, string> = {
  collected: "border-primary/30 bg-primary/5 text-primary",
  submitted: "border-warning/40 bg-warning/10 text-warning",
  acknowledged: "border-primary/30 bg-primary/5 text-primary",
  declined: "border-destructive/30 bg-destructive/5 text-destructive",
  confirmed: "border-success/30 bg-success/5 text-success",
};
export function PaymentStatusBadge({ status, voided = false }: { status: CustomerPaymentStatus; voided?: boolean }) {
  return (
    <Badge variant="secondary" className={`whitespace-nowrap font-medium ${tone[status]}`}>
      {voided ? "Voided" : paymentStatusLabel[status]}
    </Badge>
  );
}
const kindLabel: Record<PaymentKind, string> = {
  rep: "Sales payment",
  customer: "Customer payment",
};

const monthLabel = (period: string) =>
  isValidPaymentPeriod(period)
    ? new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "UTC" }).format(
        new Date(`${period}-01T00:00:00Z`),
      )
    : period;

/**
 * Payments (Phase 3b). Two tabs for everyone but reps:
 *   - Customer payments: what customers paid, cash or transfer, who took it and when.
 *   - Hand-ins: reps handing collected cash to the Accountant.
 * Reps see their own hand-ins only. The Accountant and the Owner confirm, decline
 * or void; managers read.
 */
export function PaymentPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const role = scope.user.role;
  const search = useSearch({ strict: false }) as PaymentSearch;
  const [tab, setTab] = useState<string>(search.tab ?? "customers");
  useEffect(() => {
    if (search.tab) setTab(search.tab);
  }, [search.tab]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quickAction, setQuickAction] = useState<QuickAction>(null);
  const quick = (id: string, a: QuickAction) => {
    setSelectedId(id);
    setQuickAction(a);
  };
  const [submitOpen, setSubmitOpen] = useState(false);
  const [receivedOpen, setReceivedOpen] = useState(false);
  const selected = selectedId
    ? (getPaymentEntriesForScope(db, scope).find((e) => e.id === selectedId) ?? null)
    : null;
  const waitingHandIns = getPaymentEntriesForScope(db, scope, { kind: "rep" }).filter(
    (e) => e.status === "submitted" || e.status === "acknowledged",
  ).length;
  const waitingPayments = getPaymentEntriesForScope(db, scope, { kind: "customer" }).filter(
    (e) => e.status === "submitted" || e.status === "acknowledged",
  ).length;

  const waitingWalkIns = getWalkIns(db, scope, { state: "pending" }).length;

  const title = role === "manager" ? "Team payments" : "Payments";
  const subtitle =
    role === "sales_rep"
      ? "Hand in the customer money you collected. The accountant confirms it."
      : scope.canConfirmPayments
        ? "Every naira from customers, reps and walk-in sales. Confirm or decline what waits; void a confirmed payment if it was wrong."
        : "What customers paid and what your reps handed in. The accountant confirms it.";

  const handIns = (
    <HandInsPanel
      db={db}
      scope={scope}
      initialStatus={search.tab === "hand-ins" && search.state === "pending" ? "pending" : "all"}
      onOpen={setSelectedId}
      onAction={quick}
    />
  );

  return (
    <AppShell
      title={title}
      subtitle={subtitle}
      showSubtitle
      actions={
        <>
          {/* Manager remittances are switched off; the Owner can still clear any left open. */}
          {role === "owner" &&
            (isEnabled("managerRemittances") || db.remittances.some((r) => r.status === "submitted")) && (
              <Button asChild variant="secondary">
                <Link to="/manager-remittances">Manager remittances</Link>
              </Button>
            )}
          {scope.canConfirmPayments && (
            <Button onClick={() => setReceivedOpen(true)}>
              <Landmark />
              Record payment received
            </Button>
          )}
          {role === "sales_rep" && (
            <Button onClick={() => setSubmitOpen(true)}>
              <HandCoins />
              Hand in money
            </Button>
          )}
        </>
      }
    >
      <DataGate isLoading={isLoading} error={error}>
        {role === "sales_rep" ? (
          handIns
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-5">
              <TabsTrigger value="customers">
                Customer payments
                {waitingPayments > 0 && <span className="ml-2 status status-warning tabular-nums">{waitingPayments}</span>}
              </TabsTrigger>
              <TabsTrigger value="walk-ins">
                Walk-in sales
                {waitingWalkIns > 0 && <span className="ml-2 status status-warning tabular-nums">{waitingWalkIns}</span>}
              </TabsTrigger>
              <TabsTrigger value="hand-ins">
                Hand-ins
                {waitingHandIns > 0 && <span className="ml-2 status status-warning tabular-nums">{waitingHandIns}</span>}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="customers">
              <CustomerPaymentsPanel
                db={db}
                scope={scope}
                initialState={(!search.tab || search.tab === "customers") && search.state ? search.state : "all"}
                onOpen={setSelectedId}
                onAction={quick}
              />
            </TabsContent>
            <TabsContent value="walk-ins">
              <WalkInsPanel db={db} scope={scope} initialState={search.tab === "walk-ins" && search.state ? search.state : "all"} />
            </TabsContent>
            <TabsContent value="hand-ins">{handIns}</TabsContent>
          </Tabs>
        )}
      </DataGate>

      <PaymentDrawer
        db={db}
        scope={scope}
        entry={selected}
        initialAction={quickAction}
        onClose={() => {
          setSelectedId(null);
          setQuickAction(null);
        }}
      />
      {scope.canConfirmPayments && (
        <RecordCustomerPaymentDialog open={receivedOpen} onOpenChange={setReceivedOpen} actorId={userId} />
      )}
      {role === "sales_rep" && (
        <SubmitPaymentDialog db={db} userId={userId} open={submitOpen} onOpenChange={setSubmitOpen} />
      )}
    </AppShell>
  );
}

const HAND_IN_STATUS = [
  { value: "pending", label: "Awaiting confirmation" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
  { value: "voided", label: "Voided" },
];
const handInState = (e: PaymentEntry) =>
  e.voided ? "voided" : e.status === "submitted" || e.status === "acknowledged" ? "pending" : e.status;

/** Reps handing collected money to the Accountant: cards, filters and the list. */
function HandInsPanel({
  db,
  scope,
  initialStatus,
  onOpen,
  onAction,
}: {
  db: Db;
  scope: AccessScope;
  initialStatus: string;
  onOpen: (id: string) => void;
  onAction: (id: string, action: QuickAction) => void;
}) {
  const role = scope.user.role;
  const today = db.tenant.referenceDate;
  const { state: periodState, setState: setPeriodState, range, label: rangeLabel } = usePeriodFilter(today);
  const [method, setMethod] = useState("all");
  const [branchId, setBranchId] = useState("all");
  const [repId, setRepId] = useState("all");
  const [status, setStatus] = useState(initialStatus);

  const filters = {
    range,
    ...(branchId !== "all" ? { branchId } : {}),
    ...(repId !== "all" ? { salesRepId: repId } : {}),
  };
  const periodEntries = useMemo(
    () => getPaymentEntriesForScope(db, scope, { ...filters, kind: "rep" }),
    [db, scope, range.from, range.to, branchId, repId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // The queue is any date: "Awaiting confirmation" looks past the period.
  const source = useMemo(
    () =>
      status === "pending"
        ? getPaymentEntriesForScope(db, scope, {
            ...(branchId !== "all" ? { branchId } : {}),
            ...(repId !== "all" ? { salesRepId: repId } : {}),
            kind: "rep",
          })
        : periodEntries,
    [db, scope, status, periodEntries, branchId, repId],
  );
  const rows = source.filter(
    (e) =>
      (status === "all" || handInState(e) === status) &&
      (method === "all" || (method === "cash" ? e.cash > 0 : e.transfer > 0)),
  );
  const paging = usePagination(rows, 25);
  const summary = getPaymentOverviewSummary(db, scope, periodEntries, range, filters);
  const awaiting = summary.awaitingAcknowledgement + summary.awaitingConfirmation;
  const awaitingCount = summary.awaitingAcknowledgementCount + summary.awaitingConfirmationCount;

  const branches = db.branches.filter(
    (b) => b.tenantId === scope.user.tenantId && (scope.branchIds === null || scope.branchIds.includes(b.id)),
  );
  const reps = db.users.filter(
    (u) =>
      u.tenantId === scope.user.tenantId &&
      u.role === "sales_rep" &&
      !!u.branchId &&
      (scope.branchIds === null || scope.branchIds.includes(u.branchId)) &&
      (branchId === "all" || u.branchId === branchId),
  );
  const filtering = method !== "all" || branchId !== "all" || repId !== "all" || status !== "all";
  const clear = () => {
    setMethod("all");
    setBranchId("all");
    setRepId("all");
    setStatus("all");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <MetricCard
          icon={CircleCheck}
          tone="success"
          label="Handed in · confirmed"
          value={formatNaira(summary.confirmed)}
          detail={`${summary.confirmedCount} hand-in${summary.confirmedCount === 1 ? "" : "s"} · ${rangeLabel}`}
        />
        <MetricCard
          icon={Clock}
          tone="warning"
          label="Awaiting confirmation"
          value={formatNaira(awaiting)}
          detail={`${awaitingCount} with the accountant${summary.declinedCount ? ` · ${summary.declinedCount} declined` : ""}`}
        />
        <MetricCard
          icon={Wallet}
          tone="violet"
          label="Not yet handed in"
          value={formatNaira(summary.outstanding)}
          detail="Customer money collected − handed in, all dates"
        />
      </div>

      <TableCard
        toolbar={
          <FilterBar
            active={filtering}
            onClear={clear}
            className="mb-0 w-full"
            end={
              <span className="text-caption tabular-nums text-muted-foreground">
                {rows.length} hand-in{rows.length === 1 ? "" : "s"}
              </span>
            }
          >
            <PeriodFilter today={today} value={periodState} onChange={setPeriodState} />
            {role !== "sales_rep" && showBranches() && branches.length > 1 && (
              <FilterSelect
                label="Branch"
                value={branchId}
                onChange={(v) => {
                  setBranchId(v);
                  setRepId("all");
                }}
                className="w-full sm:w-36"
                options={[{ value: "all", label: "All branches" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
              />
            )}
            {role !== "sales_rep" && (
              <FilterSelect
                label="Sales rep"
                value={repId}
                onChange={setRepId}
                className="w-full sm:w-44"
                options={[{ value: "all", label: "All sales reps" }, ...reps.map((r) => ({ value: r.id, label: r.name }))]}
              />
            )}
            <MethodFilter value={method} onChange={setMethod} />
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              className="w-full sm:w-48"
              options={[{ value: "all", label: "All statuses" }, ...HAND_IN_STATUS]}
            />
          </FilterBar>
        }
        footer={<Pagination page={paging.page} pageCount={paging.pageCount} pageSize={paging.pageSize} total={paging.total} onPage={paging.setPage} />}
      >
        <Table minWidth={760}>
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>Handed in by</Th>
              <Th>Method</Th>
              <Th align="right">Amount</Th>
              <Th>Status</Th>
              <Th>Handled by</Th>
              <Th srOnly>Actions</Th>
            </tr>
          </THead>
          <tbody>
            {paging.pageItems.map((e) => {
              const can = getPaymentActions(scope, e);
              return (
                <Tr key={e.id} onClick={() => onOpen(e.id)}>
                  <Td muted>{formatDate(e.date)}</Td>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <UserAvatar name={userName(db, e.repId)} size="sm" />
                      <span className="min-w-0">
                        <span className="block max-w-44 truncate font-medium">{userName(db, e.repId)}</span>
                        <span className="block text-caption text-muted-foreground">{e.id}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>{paymentMethodLabel[e.method]}</Td>
                  <Td numeric className={`font-semibold ${e.status === "declined" ? "text-muted-foreground line-through" : ""}`}>
                    {formatNaira(e.amount)}
                  </Td>
                  <Td>
                    <PaymentStatusBadge status={e.status} voided={e.voided} />
                    {role === "sales_rep" && <MiniProgress entry={e} />}
                  </Td>
                  <Td muted>{userName(db, e.handledBy)}</Td>
                  <TdActions>
                    <div className="flex items-center justify-end gap-1.5">
                      {can.confirm && (
                        <Button size="sm" className="h-8" onClick={() => onAction(e.id, "confirm")}>
                          Confirm
                        </Button>
                      )}
                      {can.decline && (
                        <Button size="sm" variant="secondary" className="h-8 text-destructive" onClick={() => onAction(e.id, "decline")}>
                          Decline
                        </Button>
                      )}
                      <RowActions
                        label={`Actions for ${e.id}`}
                        actions={[
                          { label: "View details", icon: Eye, onSelect: () => onOpen(e.id) },
                          ...(can.void ? [{ label: "Void hand-in", icon: Ban, onSelect: () => onAction(e.id, "void"), danger: true }] : []),
                        ]}
                      />
                    </div>
                  </TdActions>
                </Tr>
              );
            })}
            {rows.length === 0 && (
              <TableEmpty
                colSpan={7}
                title={filtering ? "No hand-ins match" : "No hand-ins in this period"}
                detail={filtering ? "Try other filters." : `${rangeLabel}. Try a longer period.`}
                action={filtering ? <Button variant="secondary" size="sm" onClick={clear}>Clear filters</Button> : undefined}
              />
            )}
          </tbody>
        </Table>
      </TableCard>
    </div>
  );
}

const userName = (db: Db, id?: string) =>
  id ? (db.users.find((u) => u.id === id)?.name ?? "—") : "—";
const partyName = (db: Db, e: PaymentEntry) =>
  e.kind === "customer"
    ? (db.customers.find((c) => c.id === e.customerId)?.name ?? "Customer")
    : userName(db, e.repId);

export type QuickAction = "acknowledge" | "confirm" | "decline" | "void" | null;
export function PaymentDrawer({
  db,
  scope,
  entry,
  initialAction,
  onClose,
}: {
  db: Db;
  scope: AccessScope;
  entry: PaymentEntry | null;
  initialAction?: QuickAction;
  onClose: () => void;
}) {
  const [action, setAction] = useState<QuickAction>(null);
  const [reference, setReference] = useState("");
  const [proofName, setProofName] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const acknowledgeRep = useAcknowledgePayment();
  const confirmRep = useConfirmPayment();
  const declineRep = useDeclinePayment();
  const acknowledgeCustomer = useAcknowledgeCustomerPayment();
  const confirmCustomer = useConfirmCustomerPayment();
  const declineCustomer = useDeclineCustomerPayment();
  const voidRep = useVoidPayment();
  const voidCustomer = useVoidCustomerPayment();

  const can = entry ? getPaymentActions(scope, entry) : null;
  const canAck = !!can?.acknowledge;
  const canConfirm = !!can?.confirm;
  const canDecline = !!can?.decline;
  const canVoid = !!can?.void;

  const open = (kind: typeof action) => {
    setAction(kind);
    setReference(entry?.reference ?? "");
    setProofName("");
    setReason("");
    setErrors({});
  };
  useEffect(() => {
    if (entry && initialAction) open(initialAction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id, initialAction]);
  const run = async () => {
    if (!entry || !action) return;
    const payment = entry.kind === "customer"
      ? db.customerPayments.find((p) => p.id === entry.id)
      : db.payments.find((p) => p.id === entry.id);
    if (!payment) return setErrors({ form: "Payment not found" });
    const existingReference = "method" in payment ? payment.reference : payment.transferReference;
    const details = { transferReference: reference, proofName };
    const customer = entry.kind === "customer";
    const ack = { p_payment_id: entry.id, p_transfer_reference: reference.trim() || null, p_proof_name: proofName.trim() || null };
    setBusy(true);
    const result =
      action === "acknowledge"
        ? await runWrite<Payment | CustomerPayment>(validateAcknowledgePayment(db, scope, payment, existingReference, details), () =>
            customer ? acknowledgeCustomer.mutateAsync(ack) : acknowledgeRep.mutateAsync(ack))
        : action === "confirm"
          ? await runWrite<Payment | CustomerPayment>(validateConfirmPayment(db, scope, payment), () =>
              customer ? confirmCustomer.mutateAsync({ p_payment_id: entry.id }) : confirmRep.mutateAsync({ p_payment_id: entry.id }))
          : action === "void"
            ? await runWrite<Payment | CustomerPayment>(validateVoidPayment(db, scope, payment, reason), () =>
                customer
                  ? voidCustomer.mutateAsync({ p_payment_id: entry.id, p_reason: reason.trim() })
                  : voidRep.mutateAsync({ p_payment_id: entry.id, p_reason: reason.trim() }))
            : await runWrite<Payment | CustomerPayment>(validateDeclinePayment(db, scope, payment, reason), () =>
                customer
                  ? declineCustomer.mutateAsync({ p_payment_id: entry.id, p_reason: reason.trim() })
                  : declineRep.mutateAsync({ p_payment_id: entry.id, p_reason: reason.trim() }));
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    toast.success(
      action === "acknowledge"
        ? "Payment acknowledged · sent to owner"
        : action === "confirm"
          ? "Payment confirmed"
          : action === "void"
            ? "Payment voided · no longer counted as received"
            : "Payment declined",
    );
    setAction(null);
  };

  // The customer money the rep collected in the pay-in's month.
  const repCollections = entry?.kind === "rep"
    ? db.customerPayments
        .filter((p) => p.tenantId === db.tenant.id && p.receivedBy === entry.repId && isRepCollection(p) && p.paymentDate.startsWith(entry.period))
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
    : [];
  // The rep's running position (all dates).
  const repPosition = entry?.kind === "rep" ? getRepPaymentSummary(db, entry.repId) : null;
  const customerPayment =
    entry?.kind === "customer" ? db.customerPayments.find((p) => p.id === entry.id) : undefined;
  const linkedOrderLines = customerPayment
    ? db.sales
        .filter(
          (s) =>
            s.customerId === customerPayment.customerId &&
            (!customerPayment.orderId || orderIdOf(s) === customerPayment.orderId),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8)
    : [];
  const product = (id: string) => db.products.find((p) => p.id === id)?.name ?? "Product";
  const needsReference = !!entry && entry.transfer > 0;

  return (
    <Sheet open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {entry && (
          <>
            <SheetHeader className="text-left">
              <SheetTitle>{partyName(db, entry)}</SheetTitle>
              <SheetDescription>
                {kindLabel[entry.kind]} · {entry.id} · {monthLabel(entry.period)}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-2xl font-bold tabular-nums">{formatNaira(entry.amount)}</span>
                <PaymentStatusBadge status={entry.status} voided={entry.voided} />
              </div>

              <Section title="Breakdown">
                <Row label="Cash">{formatNaira(entry.cash)}</Row>
                <Row label="Transfer">{formatNaira(entry.transfer)}</Row>
                {repPosition && (
                  <>
                    <Row label="Pay-in date">{formatDate(entry.date)}</Row>
                    <Row label="Rep's collections (all dates)">{formatNaira(repPosition.collectedTotal)}</Row>
                    <Row label="Rep's pay-ins (all dates)">{formatNaira(repPosition.paidInTotal)}</Row>
                    <Row label="Not yet paid in">
                      {formatNaira(repPosition.outstanding)}
                    </Row>
                  </>
                )}
                <Row label="Transfer reference">{entry.reference ?? "—"}</Row>
                <Row label="Proof">{entry.proofName ?? "None attached"}</Row>
                {entry.kind === "customer" && (
                  <Row label="Collected by">{userName(db, entry.repId)}</Row>
                )}
                {showBranches() && (
                  <Row label="Branch">
                    {db.branches.find((b) => b.id === entry.branchId)?.name ?? "—"}
                  </Row>
                )}
                {entry.note && <Row label="Note">{entry.note}</Row>}
              </Section>

              {entry.declineReason && (
                <div className="rounded-md border border-destructive/20 bg-destructive/5 p-3">
                  <p className="font-semibold text-destructive">{entry.voided ? "Void reason" : "Decline reason"}</p>
                  <p className="mt-1">{entry.declineReason}</p>
                </div>
              )}

              <Section title="Approval trail">
                <Trail db={db} entry={entry} />
              </Section>

              <Section
                title={
                  entry.kind === "rep"
                    ? `Collected in ${monthLabel(entry.period)} (${repCollections.length})`
                    : "Linked order lines"
                }
              >
                {entry.kind === "rep" && repCollections.slice(0, 8).map((p) => (
                  <Row key={p.id} label={`${formatDate(p.paymentDate)} · ${db.customers.find((c) => c.id === p.customerId)?.name ?? "Customer"}`}>
                    {formatNaira(p.amount)}
                  </Row>
                ))}
                {(entry.kind === "rep" ? [] : linkedOrderLines).map(
                  (s) => (
                    <Row
                      key={s.id}
                      label={`${formatDate(s.saleDate)} · ${product(s.productId)} × ${s.quantity}`}
                    >
                      {formatNaira(saleTotal(s))}
                    </Row>
                  ),
                )}
                {(entry.kind === "rep" ? repCollections.length : linkedOrderLines.length) === 0 && (
                  <p className="text-muted-foreground">{entry.kind === "rep" ? "Nothing collected this month." : "No linked sales."}</p>
                )}
                {entry.kind === "customer" && entry.customerId && scope.canViewCustomers && (
                  <Link
                    to="/customers/$customerId"
                    params={{ customerId: entry.customerId }}
                    className="mt-2 inline-block font-semibold text-primary"
                  >
                    Open customer account
                  </Link>
                )}
              </Section>

              {(canAck || canConfirm || canDecline || canVoid) && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  {canAck && (
                    <Button size="sm" onClick={() => open("acknowledge")}>
                      Acknowledge
                    </Button>
                  )}
                  {canConfirm && (
                    <Button size="sm" onClick={() => open("confirm")}>
                      Confirm
                    </Button>
                  )}
                  {canDecline && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="border-destructive/40 text-destructive hover:bg-destructive/5"
                      onClick={() => open("decline")}
                    >
                      Decline
                    </Button>
                  )}
                  {canVoid && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="border-destructive/40 text-destructive hover:bg-destructive/5"
                      onClick={() => open("void")}
                    >
                      Void payment
                    </Button>
                  )}
                </div>
              )}
              {!canAck && !canConfirm && entry.status === "acknowledged" && (
                <p className="flex items-center gap-1.5 rounded-md bg-muted p-3 text-muted-foreground">
                  <Clock className="size-3.5" />
                  Awaiting the accountant's confirmation. Not yet counted as received.
                </p>
              )}
            </div>
          </>
        )}
        <Dialog open={!!action} onOpenChange={(o) => !o && !busy && setAction(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {action === "acknowledge"
                  ? "Acknowledge payment"
                  : action === "confirm"
                    ? "Confirm payment"
                    : action === "void"
                      ? "Void confirmed payment"
                      : "Decline payment"}
              </DialogTitle>
              <DialogDescription>
                {action === "acknowledge"
                  ? "Confirm you received this transfer. The owner gives final confirmation."
                  : action === "confirm"
                    ? "Confirmed money counts as received in totals and reports."
                    : action === "void"
                      ? "The payment stops counting as received in totals, balances and reports. The record stays in history with your reason."
                      : "Give a reason so the sales representative can correct it."}
              </DialogDescription>
            </DialogHeader>
            {action === "acknowledge" && (
              <div className="space-y-3">
                {needsReference && (
                  <div>
                    <Label className="text-xs">Transfer reference *</Label>
                    <Input
                      className="mt-1.5"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      aria-label="Transfer reference"
                    />
                    <FieldError message={errors.transferReference} />
                  </div>
                )}
                <div>
                  <Label className="text-xs">Proof of payment (optional)</Label>
                  <Input
                    className="mt-1.5"
                    type="file"
                    accept="image/*,application/pdf"
                    aria-label="Proof of payment"
                    onChange={(e) => setProofName(e.target.files?.[0]?.name ?? "")}
                  />
                </div>
              </div>
            )}
            {(action === "decline" || action === "void") && (
              <div>
                <Label className="text-xs">Reason *</Label>
                <Textarea
                  className="mt-1.5"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  aria-label={action === "void" ? "Void reason" : "Decline reason"}
                />
                <FieldError message={errors.reason} />
              </div>
            )}
            <FieldError message={errors.form} />
            <DialogFooter>
              <Button variant="secondary" disabled={busy} onClick={() => setAction(null)}>
                Cancel
              </Button>
              <Button
                disabled={
                  busy ||
                  ((action === "decline" || action === "void") && !reason.trim()) ||
                  (action === "acknowledge" && needsReference && !reference.trim())
                }
                onClick={run}
              >
                {busy
                  ? "Saving…"
                  : action === "acknowledge"
                    ? "Acknowledge"
                    : action === "confirm"
                      ? "Confirm"
                      : action === "void"
                        ? "Void payment"
                        : "Decline"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-caption font-bold uppercase text-muted-foreground">{title}</h3>
      <div className="divide-y divide-border rounded-md border border-border px-3">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}
const stepLabel = {
  submitted: "Submitted",
  acknowledged: "Acknowledged by manager",
  confirmed: "Confirmed",
  declined: "Declined",
};
/**
 * Handed in → confirmed by the accountant. Older payments a manager acknowledged
 * (before Phase 3) keep their manager step.
 */
function MiniProgress({ entry }: { entry: PaymentEntry }) {
  const done = (step: PaymentTrailStepName) => entry.trail.some((s) => s.step === step);
  const declined = entry.status === "declined";
  const steps: { key: PaymentTrailStepName; label: string }[] = [
    { key: "submitted", label: "Handed in" },
    ...(done("acknowledged") ? [{ key: "acknowledged" as const, label: "Manager" }] : []),
    { key: "confirmed", label: done("confirmed") ? "Confirmed" : "Accountant" },
  ];
  return (
    <div className="mt-1.5 flex items-center gap-1" aria-label="Payment progress">
      {steps.map((s, i) => {
        const isDone = done(s.key);
        const isDeclinedHere = declined && !isDone && (i === 0 || done(steps[i - 1]!.key));
        return (
          <div key={s.key} className="flex items-center gap-1">
            {i > 0 && <span className={`h-px w-3 ${isDone ? "bg-success" : "bg-border"}`} />}
            <span
              className={`rounded-full px-1.5 py-0.5 text-caption font-semibold ${isDone ? "bg-success/10 text-success" : isDeclinedHere ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}
            >
              {isDeclinedHere ? "Declined" : entry.voided && s.key === "confirmed" ? "Voided" : s.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
type PaymentTrailStepName = PaymentEntry["trail"][number]["step"];
function Trail({ db, entry }: { db: Db; entry: PaymentEntry }) {
  const steps = [...entry.trail];
  // Still to come: the accountant's confirmation (no manager step since Phase 3).
  if (entry.status === "submitted" || entry.status === "acknowledged")
    steps.push({ step: "confirmed" });
  return (
    <div className="py-1">
      {steps.map((s, i) => (
        <div key={i} className="flex gap-3 py-2">
          <span
            className={`grid size-6 shrink-0 place-items-center rounded-full border ${!s.at ? "border-dashed border-border text-muted-foreground" : s.step === "declined" ? "border-destructive/40 text-destructive" : "border-success/40 text-success"}`}
          >
            {!s.at ? (
              <Clock className="size-3" />
            ) : s.step === "declined" ? (
              <X className="size-3" />
            ) : (
              <Check className="size-3" />
            )}
          </span>
          <div>
            <p className="font-semibold">
              {s.step === "declined" && entry.voided
                ? "Voided"
                : s.step === "confirmed" && !s.at
                  ? "Confirmed by the accountant"
                  : stepLabel[s.step]}
            </p>
            <p className="text-caption text-muted-foreground">
              {s.at
                ? `${userName(db, s.by)} · ${formatDate(s.at)} at ${formatTime(s.at)}`
                : "Pending"}
            </p>
            {s.note && <p className="mt-1 text-caption">{s.note}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

function SubmitPaymentDialog({
  db,
  userId,
  open,
  onOpenChange,
}: {
  db: Db;
  userId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [paymentDate, setPaymentDate] = useState(db.tenant.referenceDate);
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const submitPayment = useSubmitPayment();
  const idempotencyKey = useIdempotencyKey(open);
  const position = getRepPaymentSummary(db, userId);
  const cashN = cash === "" ? 0 : Number(cash);
  const transferN = transfer === "" ? 0 : Number(transfer);
  const remaining = position.outstanding;
  const check = validatePaymentReconciliation(remaining, {
    cashAmount: cashN,
    transferAmount: transferN,
  });
  const submit = async () => {
    setBusy(true);
    const input = { paymentDate, cashAmount: cashN, transferAmount: transferN, transferReference: reference, note };
    const result = await runWrite(validatePaymentSubmission(db, getAccessScope(db, userId), input), () =>
      submitPayment.mutateAsync({
        p_payment_date: paymentDate,
        p_cash_amount: cashN,
        p_transfer_amount: transferN,
        p_transfer_reference: reference.trim() || null,
        p_note: note.trim() || null,
        p_idempotency_key: idempotencyKey,
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    toast.success("Money handed in", { description: "The accountant confirms it; then it counts as received." });
    setPaymentDate(db.tenant.referenceDate);
    setCash("");
    setTransfer("");
    setReference("");
    setNote("");
    setErrors({});
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Hand in money</DialogTitle>
          <DialogDescription>
            Hand in customer money you collected, cash or transfer. The accountant confirms it; only confirmed money counts as received.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="payin-date" className="text-xs">Payment date *</Label>
            <Input
              id="payin-date"
              className="mt-1.5"
              type="date"
              max={db.tenant.referenceDate}
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
            <FieldError message={errors.paymentDate} />
          </div>
          <div>
            <Label htmlFor="payin-balance" className="text-xs">Not yet paid in</Label>
            <Input id="payin-balance" className="mt-1.5" readOnly value={formatNaira(remaining)} />
          </div>
          <div>
            <Label className="text-xs">Cash (₦)</Label>
            <Input
              className="mt-1.5"
              type="number"
              min="0"
              value={cash}
              onChange={(e) => setCash(e.target.value)}
              aria-label="Cash amount"
            />
            <FieldError message={errors.cashAmount} />
          </div>
          <div>
            <Label className="text-xs">Transfer (₦)</Label>
            <Input
              className="mt-1.5"
              type="number"
              min="0"
              value={transfer}
              onChange={(e) => setTransfer(e.target.value)}
              aria-label="Transfer amount"
            />
            <FieldError message={errors.transferAmount} />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Transfer reference{transferN > 0 ? " *" : ""}</Label>
            <Input
              className="mt-1.5"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-label="Transfer reference"
            />
            <FieldError message={errors.transferReference} />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Note</Label>
            <Textarea
              className="mt-1.5"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Payment note"
            />
          </div>
        </div>
        <p
          className={`rounded-md bg-muted px-3 py-2 text-xs font-semibold ${check.balanced ? "text-success" : "text-destructive"}`}
        >
          {check.balanced
            ? `Still with you after this: ${formatNaira(check.outstanding)}`
            : "Cash and transfer can't be more than you still hold"}
        </p>
        <FieldError message={errors.form} />
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy || !check.balanced || cashN + transferN <= 0} onClick={submit}>
            {busy ? "Handing in…" : "Hand in money"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
