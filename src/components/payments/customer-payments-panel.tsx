import { useMemo, useState } from "react";
import { Ban, CircleCheck, Clock, Download, Eye, Loader2, Scale, Wallet } from "lucide-react";
import { toast } from "sonner";

import { FilterSelect, MetricCard, UserAvatar } from "@/components/shared";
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
import { RowActions } from "@/components/kit/row-actions";
import { StatusBadge } from "@/components/kit/status-badge";
import {
  CustomerFilter,
  MethodFilter,
  PeriodFilter,
  usePeriodFilter,
} from "@/components/period-filter";
import { Button } from "@/components/ui/button";
import type { Db } from "@/data/mock-db";
import { usePagination } from "@/hooks/use-pagination";
import { showBranches } from "@/lib/features";
import { formatDate, formatNaira, formatNumber, roleLabel } from "@/lib/format";
import {
  getMoneyRows,
  getMoneySummary,
  isCredited,
  moneyStateLabel,
  moneyStateTone,
  totals,
  type MoneyState,
} from "@/lib/money-desk";
import { buildMoneyWorkbook, downloadWorkbook } from "@/lib/money-export";
import type { AccessScope } from "@/lib/session";

export type MoneyAction = "confirm" | "decline" | "void";
const STATES: MoneyState[] = ["held", "pending", "with_rep", "confirmed", "declined", "voided"];

/**
 * Payments module, customer side (Phase 3b): every payment from a customer, cash or
 * transfer, who took it and when, with filters and the four money cards. The
 * Accountant and the Owner confirm, decline or void from here; everyone else reads.
 */
export function CustomerPaymentsPanel({
  db,
  scope,
  initialState = "all",
  onOpen,
  onAction,
}: {
  db: Db;
  scope: AccessScope;
  initialState?: string;
  onOpen: (id: string) => void;
  onAction: (id: string, action: MoneyAction) => void;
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
  const [method, setMethod] = useState("all");
  const [receivedBy, setReceivedBy] = useState("all");
  const [customerId, setCustomerId] = useState("all");
  const [branchId, setBranchId] = useState("all");
  const [exporting, setExporting] = useState(false);
  const confirmer = scope.canConfirmPayments;

  // The queue is any date: picking "Awaiting confirmation" looks past the period.
  const rows = useMemo(
    () =>
      getMoneyRows(db, scope, {
        range: state === "pending" ? undefined : range,
        method,
        state,
        receivedBy,
        customerId,
        branchId,
        q,
      }),
    [db, scope, range.from, range.to, method, state, receivedBy, customerId, branchId, q], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const summary = useMemo(
    () => getMoneySummary(db, scope, range),
    [db, scope, range.from, range.to], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const paging = usePagination(rows, 25);
  const shown = totals(rows.filter((r) => r.state !== "declined" && r.state !== "voided"));

  const receivers = db.users.filter(
    (u) =>
      u.tenantId === db.tenant.id &&
      (u.role === "sales_rep" ||
        u.role === "storekeeper" ||
        u.role === "accountant" ||
        u.role === "owner") &&
      (scope.branchIds === null || (!!u.branchId && scope.branchIds.includes(u.branchId))),
  );
  const branches = db.branches.filter(
    (b) => scope.branchIds === null || scope.branchIds.includes(b.id),
  );
  const filtering =
    !!q ||
    state !== "all" ||
    method !== "all" ||
    receivedBy !== "all" ||
    customerId !== "all" ||
    branchId !== "all";
  const clear = () => {
    setQ("");
    setState("all");
    setMethod("all");
    setReceivedBy("all");
    setCustomerId("all");
    setBranchId("all");
  };

  async function exportExcel() {
    setExporting(true);
    try {
      await downloadWorkbook(
        buildMoneyWorkbook(db, scope, range, today, rows),
        `payments-${range.from}-to-${range.to}.xlsx`,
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
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <MetricCard
          icon={Scale}
          tone="danger"
          label="Total debt"
          value={formatNaira(summary.debt.total)}
          valueClassName={summary.debt.total > 0 ? "text-destructive" : ""}
          detail={`Owed by ${formatNumber(summary.debt.customers)} customer${summary.debt.customers === 1 ? "" : "s"} · today`}
        />
        <MetricCard
          icon={CircleCheck}
          tone="success"
          label="Paid by customers"
          value={formatNaira(summary.paid.total)}
          detail={`Cash ${formatNaira(summary.paid.cash)} · Transfer ${formatNaira(summary.paid.transfer)}`}
        />
        <MetricCard
          icon={Clock}
          tone="warning"
          label="Awaiting confirmation"
          value={formatNaira(summary.pending.total)}
          detail={`${formatNumber(summary.pending.count)} item${summary.pending.count === 1 ? "" : "s"} · any date`}
        />
        <MetricCard
          icon={Wallet}
          tone="violet"
          label="Cash with reps"
          value={formatNaira(summary.withReps)}
          detail="Collected, not yet confirmed"
        />
      </div>

      <TableCard
        toolbar={
          <FilterBar
            search={{ value: q, onChange: setQ, placeholder: "Search customer, reference, rep" }}
            active={filtering}
            onClear={clear}
            className="mb-0 w-full"
            end={
              <div className="flex items-center gap-3">
                <span className="hidden text-caption tabular-nums text-muted-foreground xl:inline">
                  {formatNumber(rows.length)} payment{rows.length === 1 ? "" : "s"} ·{" "}
                  {formatNaira(shown.total)}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={exporting}
                  onClick={() => void exportExcel()}
                >
                  {exporting ? <Loader2 className="animate-spin" /> : <Download />}
                  Export
                </Button>
              </div>
            }
          >
            <PeriodFilter today={today} value={periodState} onChange={setPeriodState} />
            {showBranches() && branches.length > 1 && (
              <FilterSelect
                label="Branch"
                value={branchId}
                onChange={setBranchId}
                className="w-full sm:w-36"
                options={[
                  { value: "all", label: "All branches" },
                  ...branches.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            )}
            <CustomerFilter
              db={db}
              scope={scope}
              value={customerId}
              onChange={setCustomerId}
              className="w-full sm:w-44"
            />
            <FilterSelect
              label="Received by"
              value={receivedBy}
              onChange={setReceivedBy}
              className="w-full sm:w-44"
              options={[
                { value: "all", label: "Anyone" },
                ...receivers.map((u) => ({
                  value: u.id,
                  label: `${u.name} · ${roleLabel[u.role] === "Sales Representative" ? "Rep" : roleLabel[u.role]}`,
                })),
              ]}
            />
            <MethodFilter value={method} onChange={setMethod} />
            <FilterSelect
              label="Status"
              value={state}
              onChange={setState}
              className="w-full sm:w-48"
              options={[
                { value: "all", label: "All statuses" },
                ...STATES.map((s) => ({ value: s, label: moneyStateLabel[s] })),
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
        <Table minWidth={880}>
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>Customer</Th>
              <Th>Received by</Th>
              <Th>Method</Th>
              <Th align="right">Amount</Th>
              <Th>Status</Th>
              <Th srOnly>Actions</Th>
            </tr>
          </THead>
          <tbody>
            {paging.pageItems.map((r) => {
              const canDecide = confirmer && r.state === "pending";
              const canVoid = confirmer && isCredited(r.state);
              return (
                <Tr key={r.id} onClick={() => onOpen(r.id)}>
                  <Td muted>{formatDate(r.date)}</Td>
                  <Td>
                    <p className="max-w-56 truncate font-medium">{r.customerName}</p>
                    <p className="max-w-56 truncate text-caption text-muted-foreground">
                      {r.reference ? `Ref ${r.reference}` : r.note || "No reference"}
                    </p>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <UserAvatar name={r.receivedByName} size="sm" />
                      <span className="min-w-0">
                        <span className="block max-w-40 truncate">{r.receivedByName}</span>
                        <span className="block text-caption text-muted-foreground">
                          {r.receivedByRole === "storekeeper"
                            ? "Warehouse"
                            : r.receivedByRole === "sales_rep"
                              ? "Sales rep"
                              : `Company account${r.repName !== "—" ? ` · ${r.repName}` : ""}`}
                        </span>
                      </span>
                    </span>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`size-2 rounded-full ${r.method === "cash" ? "bg-chart-cash" : "bg-chart-transfer"}`}
                      />
                      {r.method === "cash" ? "Cash" : "Transfer"}
                    </span>
                  </Td>
                  <Td
                    numeric
                    className={`font-semibold ${r.state === "declined" || r.state === "voided" ? "text-muted-foreground line-through" : ""}`}
                  >
                    {formatNaira(r.amount)}
                  </Td>
                  <Td>
                    <StatusBadge tone={moneyStateTone[r.state]}>
                      {moneyStateLabel[r.state]}
                    </StatusBadge>
                  </Td>
                  <TdActions>
                    <div className="flex items-center justify-end gap-1.5">
                      {canDecide && (
                        <>
                          <Button
                            size="sm"
                            className="h-8"
                            onClick={() => onAction(r.id, "confirm")}
                          >
                            Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-8 text-destructive"
                            onClick={() => onAction(r.id, "decline")}
                          >
                            Decline
                          </Button>
                        </>
                      )}
                      <RowActions
                        label={`Actions for payment from ${r.customerName}`}
                        actions={[
                          { label: "View details", icon: Eye, onSelect: () => onOpen(r.id) },
                          ...(canVoid
                            ? [
                                {
                                  label: "Void payment",
                                  icon: Ban,
                                  onSelect: () => onAction(r.id, "void"),
                                  danger: true,
                                },
                              ]
                            : []),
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
                title={filtering ? "No payments match" : "No customer payments in this period"}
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
    </div>
  );
}
