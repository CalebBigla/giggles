import { useState } from "react";
import { FEATURES, showBranches } from "@/lib/features";
import { ChannelBadge } from "@/components/customers/channel-badge";
import { WarehouseSaleDialog } from "@/components/customers/warehouse-sale-dialog";
import { VisitPanel } from "@/components/visits/visit-panel";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Ban, Download, FileText } from "lucide-react";
import { ConfirmDialog } from "@/components/kit/confirm-dialog";
import { RowActions } from "@/components/kit/row-actions";
import { useVoidCustomerPayment } from "@/hooks/use-customer-payments";
import { toast } from "sonner";

import { AppShell, RestrictedNotice } from "@/components/app-shell";
import { BalanceBadge } from "@/components/customers/customers-page";
import {
  CreditLimitDialog,
  CustomerFormDialog,
  ReassignCustomerDialog,
  RecordCustomerPaymentDialog,
} from "@/components/customers/customer-dialogs";
import { PaymentStatusBadge } from "@/components/payments/payment-page";
import { OrderRow } from "@/components/orders/orders-page";
import { PlaceOrderDialog } from "@/components/orders/place-order-dialog";
import { useCustomerOrders } from "@/hooks/use-orders";
import { DataGate, DetailItem, EmptyState, Panel, StatTile } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { saleTotal } from "@/lib/calculations";
import {
  canAccessCustomer,
  customerStatementCsv,
  getCustomerLedger,
  getCustomerOrders,
  getCustomerPayments,
  getCustomerSummary,
  needsReassignment,
  orderPaymentLabel,
} from "@/lib/customer-calculations";
import { formatDate, formatNaira } from "@/lib/format";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useCustomerAccounts, useSetCustomerStatus } from "@/hooks/use-customers";
import { runWrite, validateCustomerStatus } from "@/lib/validation";
import { BRAND_NAME } from "@/lib/brand";

/** Customer data is user-entered; escape it before writing the printable statement. */
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

const orderTone = {
  paid: "status-success",
  partly_paid: "status-warning",
  unpaid: "status-danger",
} as const;

export function CustomerDetailPage({ customerId }: { customerId: string }) {
  const { db, isLoading, error } = useLiveWorkspace();
  const setStatus = useSetCustomerStatus();
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const customer = db.customers.find((c) => c.id === customerId);
  const [dialog, setDialog] = useState<
    "edit" | "order" | "payment" | "limit" | "reassign" | "sale" | null
  >(null);
  // Owner: void a confirmed customer payment (moved here from Payments, which is pay-ins only).
  const [voiding, setVoiding] = useState<string | null>(null);
  const voidCustomerPayment = useVoidCustomerPayment();
  const {
    accounts,
    isLoading: accountsLoading,
    error: accountsError,
  } = useCustomerAccounts(db, scope);
  const { data: allOrders = [] } = useCustomerOrders(scope.canViewOrders);

  if (isLoading || error || accountsLoading || accountsError)
    return (
      <AppShell title="Customer">
        <DataGate isLoading={isLoading || accountsLoading} error={error ?? accountsError}>
          {null}
        </DataGate>
      </AppShell>
    );
  if (!customer || !canAccessCustomer(scope, customer))
    return (
      <AppShell title="Customer">
        <RestrictedNotice message="This customer was not found or is not assigned to you." />
      </AppShell>
    );

  const summary = getCustomerSummary(accounts, customer);
  const ledger = getCustomerLedger(accounts, customer.id);
  const orders = getCustomerOrders(accounts, customer.id);
  const payments = getCustomerPayments(accounts, customer.id);
  const canReassign = scope.user.role === "owner";
  const name = (id?: string) => db.users.find((u) => u.id === id)?.name ?? "—";
  const product = (id: string) => db.products.find((p) => p.id === id)?.name ?? "Product";
  const canAct = scope.canManageCustomers && customer.status === "active";
  // The order book: orders raised for this customer and where each one is.
  const book = allOrders.filter((o) => o.customerId === customer.id);
  const inProgress = book.filter((o) => o.status !== "acknowledged");
  const codeOf = (orderId: string) =>
    book.find((o) => o.id === orderId)?.code ?? orderId.slice(0, 8).toUpperCase();
  const isRep = scope.user.role === "sales_rep";
  const canWarehouseSell = canAct && scope.user.role === "storekeeper" && !!scope.user.branchId;
  const canOrder = canAct && scope.canRaiseOrders && customer.assignedRepId === scope.user.id;

  const downloadCsv = () => {
    const blob = new Blob([customerStatementCsv(accounts, customer)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${customer.name.replace(/\W+/g, "-")}-statement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const printPdf = () => {
    const w = window.open("", "_blank");
    if (!w) {
      toast.error("Allow pop-ups to export the statement");
      return;
    }
    const rows = ledger
      .slice()
      .reverse()
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.description)}</td><td>${r.debit ? formatNaira(r.debit) : ""}</td><td>${r.credit ? formatNaira(r.credit) : ""}</td><td>${formatNaira(r.balance)}</td></tr>`,
      )
      .join("");
    w.document.write(
      `<html><head><title>Statement · ${escapeHtml(customer.name)}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#111}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:20px;font-size:12px}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}</style></head><body><h1>${BRAND_NAME} · Customer statement</h1><p>${escapeHtml(customer.name)}<br/>${escapeHtml(customer.phone)} · ${escapeHtml(customer.address)}<br/>As of ${formatDate(db.tenant.referenceDate)} · Balance ${formatNaira(summary.balance)}</p><table><thead><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead><tbody>${rows}</tbody></table></body></html>`,
    );
    w.document.close();
    w.print();
  };
  const toggleStatus = async () => {
    const result = await runWrite(validateCustomerStatus(db, scope, customer), () =>
      setStatus.mutateAsync({
        p_customer_id: customer.id,
        p_status: customer.status === "active" ? "inactive" : "active",
      }),
    );
    if (result.ok)
      toast.success(
        result.data.status === "active" ? "Customer activated" : "Customer deactivated",
      );
    else toast.error(result.errors.form ?? "Could not update the customer");
  };

  return (
    <AppShell title={customer.name} subtitle="Customer account">
      <Link
        to="/customers"
        className="mb-3 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Customers
      </Link>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold">{customer.name}</h1>
            <ChannelBadge channel={customer.channel} />
            {customer.status === "inactive" ? (
              <span className="status status-warning">Inactive</span>
            ) : (
              <BalanceBadge balance={summary.balance} />
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {[customer.contactPerson, customer.phone, customer.email].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canOrder && (
            <Button size="sm" onClick={() => setDialog("order")}>
              New order
            </Button>
          )}
          {canWarehouseSell && (
            <Button size="sm" onClick={() => setDialog("sale")}>
              New sale
            </Button>
          )}
          {((canAct && (FEATURES.repRecordsCash || scope.user.role !== "sales_rep")) ||
            (scope.canConfirmPayments && customer.status === "active")) && (
            <Button size="sm" variant="secondary" onClick={() => setDialog("payment")}>
              {scope.canConfirmPayments ? "Record payment received" : "Record payment"}
            </Button>
          )}
          {scope.canManageCustomers && (
            <Button size="sm" variant="secondary" onClick={() => setDialog("edit")}>
              Edit
            </Button>
          )}
          {scope.canManageCustomers && scope.user.role !== "storekeeper" && (
            <Button size="sm" variant="secondary" onClick={toggleStatus}>
              {customer.status === "active" ? "Deactivate" : "Activate"}
            </Button>
          )}
          {canReassign && (
            <Button size="sm" variant="secondary" onClick={() => setDialog("reassign")}>
              Reassign
            </Button>
          )}
          {scope.canSetCreditLimit && (
            <Button size="sm" variant="secondary" onClick={() => setDialog("limit")}>
              Credit limit
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={downloadCsv}>
            <Download className="size-4" />
            CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={printPdf}>
            <FileText className="size-4" />
            PDF
          </Button>
        </div>
      </div>

      {isRep && customer.status === "active" && customer.assignedRepId === scope.user.id && (
        <VisitPanel customerId={customer.id} customerName={customer.name} />
      )}

      {canReassign && needsReassignment(db, customer) && (
        <p className="mb-4 rounded-md bg-warning-soft p-3 text-xs text-warning">
          No active sales rep manages this customer. Reassign it so someone can take orders and
          payments.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          tone={summary.balance < 0 ? "danger" : "success"}
          label="Balance"
          value={formatNaira(summary.balance)}
          detail={summary.balance < 0 ? "Customer in debt" : "No debt"}
        />
        <StatTile
          label="Total ordered"
          value={formatNaira(summary.debits)}
          detail={`${summary.orders} order${summary.orders === 1 ? "" : "s"}`}
        />
        <StatTile
          tone="success"
          label="Total paid (confirmed)"
          value={formatNaira(summary.credits)}
          detail={
            summary.pending ? `${formatNaira(summary.pending)} awaiting confirmation` : undefined
          }
        />
        <StatTile
          tone="warning"
          label="Credit limit used"
          value={summary.creditUsage === null ? "No limit" : `${Math.round(summary.creditUsage)}%`}
          detail={customer.creditLimit ? `of ${formatNaira(customer.creditLimit)}` : undefined}
        />
      </div>

      <Panel title="Details" className="mt-4">
        <div className="grid gap-4 p-5 sm:grid-cols-4">
          {showBranches() && (
            <DetailItem label="Branch">
              {db.branches.find((b) => b.id === customer.branchId)?.name ?? "All branches"}
            </DetailItem>
          )}
          <DetailItem label="Address">{customer.address || "—"}</DetailItem>
          <DetailItem label="Sales rep">{name(customer.assignedRepId ?? undefined)}</DetailItem>
          <DetailItem label="Created by">{name(customer.createdBy)}</DetailItem>
          <DetailItem label="Since">{formatDate(customer.createdAt)}</DetailItem>
        </div>
      </Panel>

      <Tabs defaultValue="ledger" className="mt-4">
        <TabsList>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
          <TabsTrigger value="orders">
            Order book ({Math.max(book.length, orders.length)})
          </TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="ledger">
          <Panel title="Ledger" subtitle="Fulfilled orders are debits; payments are credits">
            {ledger.length ? (
              <Table head={["Date", "Description", "Debit", "Credit", "Balance"]}>
                {ledger.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(r.date)}</td>
                    <td className="px-4 py-3">{r.description}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {r.debit ? formatNaira(r.debit) : ""}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-success">
                      {r.credit ? formatNaira(r.credit) : ""}
                    </td>
                    <td
                      className={`px-4 py-3 font-bold tabular-nums ${r.balance < 0 ? "text-destructive" : ""}`}
                    >
                      {formatNaira(r.balance)}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="No account activity yet." />
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="orders">
          {inProgress.length > 0 && (
            <Panel
              className="mb-4"
              title="Orders in progress"
              subtitle="Raised by the rep, fulfilled by the storekeeper, then delivered by the rep (owed from delivery)"
            >
              <ul className="divide-y divide-border">
                {inProgress.map((o) => (
                  <OrderRow key={o.id} o={o} db={db} scope={scope} />
                ))}
              </ul>
            </Panel>
          )}
          <Panel
            title="Fulfilled orders"
            subtitle="On the customer's account from the day the storekeeper fulfilled them"
          >
            {orders.length ? (
              <Table head={["Order", "Date", "Items", "Rep", "Total", "Paid", "Status"]}>
                {orders.map((o) => (
                  <tr key={o.orderId}>
                    <td className="px-4 py-3 font-mono text-caption font-bold">
                      {codeOf(o.orderId)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(o.date)}</td>
                    <td className="px-4 py-3">
                      {o.lines
                        .map(
                          (l) =>
                            `${product(l.productId)} × ${l.quantity}${l.isPromo ? " (promo)" : ""}`,
                        )
                        .join(", ")}
                    </td>
                    <td className="px-4 py-3">{name(o.salesRepId)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums">
                      {formatNaira(o.lines.reduce((s, l) => s + saleTotal(l), 0))}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{formatNaira(o.paid)}</td>
                    <td className="px-4 py-3">
                      <span className={`status ${orderTone[o.paymentStatus]}`}>
                        {orderPaymentLabel[o.paymentStatus]}
                      </span>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState
                title="No fulfilled orders yet."
                {...(canOrder
                  ? {
                      detail:
                        "Raise an order with New order; it appears here once the storekeeper fulfils it.",
                    }
                  : {})}
              />
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="payments">
          <Panel
            title="Payments"
            subtitle="Credited to the account once the accountant confirms them"
          >
            {payments.length ? (
              <Table
                head={[
                  "Date",
                  "Payment",
                  "Amount",
                  "Method",
                  "Collected by",
                  "Status",
                  ...(scope.canConfirmPayments ? [""] : []),
                ]}
              >
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(p.paymentDate)}</td>
                    <td className="px-4 py-3 font-mono text-caption">
                      {p.id}
                      {p.reference ? ` · ${p.reference}` : ""}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums">{formatNaira(p.amount)}</td>
                    <td className="px-4 py-3">{p.method === "cash" ? "Cash" : "Transfer"}</td>
                    <td className="px-4 py-3">{name(p.receivedBy)}</td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge
                        status={p.status}
                        voided={p.status === "declined" && !!p.confirmedAt}
                      />
                      {p.declineReason && (
                        <p className="mt-1 text-caption text-muted-foreground">{p.declineReason}</p>
                      )}
                    </td>
                    {scope.canConfirmPayments && (
                      <td className="px-2 py-3 text-right">
                        <RowActions
                          label={`Actions for payment ${p.id}`}
                          actions={[
                            {
                              label: "Void payment",
                              icon: Ban,
                              danger: true,
                              hidden: p.status !== "confirmed",
                              onSelect: () => setVoiding(p.id),
                            },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="No payments yet." />
            )}
          </Panel>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(o) => !o && setVoiding(null)}
        title="Void this payment?"
        description="It comes off the customer's account and is no longer counted as collected. This can't be undone."
        confirmLabel="Void payment"
        reason={{ label: "Reason", placeholder: "Why is it voided?", required: true }}
        onConfirm={async (why) => {
          if (!voiding) return;
          await voidCustomerPayment.mutateAsync({ p_payment_id: voiding, p_reason: why });
          toast.success("Payment voided");
        }}
      />
      {scope.canManageCustomers && (
        <CustomerFormDialog
          open={dialog === "edit"}
          onOpenChange={(o) => setDialog(o ? "edit" : null)}
          actorId={userId}
          customer={customer}
        />
      )}
      {canWarehouseSell && (
        <WarehouseSaleDialog
          open={dialog === "sale"}
          onOpenChange={(o) => setDialog(o ? "sale" : null)}
          customer={customer}
          branchId={scope.user.branchId ?? ""}
        />
      )}
      {((canAct && (FEATURES.repRecordsCash || scope.user.role !== "sales_rep")) ||
        (scope.canConfirmPayments && customer.status === "active")) && (
        <RecordCustomerPaymentDialog
          open={dialog === "payment"}
          onOpenChange={(o) => setDialog(o ? "payment" : null)}
          actorId={userId}
          customer={customer}
        />
      )}
      {canOrder && (
        <PlaceOrderDialog
          open={dialog === "order"}
          onOpenChange={(o) => setDialog(o ? "order" : null)}
          scope={scope}
          presetCustomerId={customer.id}
          db={db}
        />
      )}
      {canReassign && (
        <ReassignCustomerDialog
          open={dialog === "reassign"}
          onOpenChange={(o) => setDialog(o ? "reassign" : null)}
          customer={customer}
        />
      )}
      {scope.canSetCreditLimit && (
        <CreditLimitDialog
          open={dialog === "limit"}
          onOpenChange={(o) => setDialog(o ? "limit" : null)}
          actorId={userId}
          customer={customer}
        />
      )}
    </AppShell>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-xs">
        <thead className="border-b border-border bg-muted/40 text-caption uppercase text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}
