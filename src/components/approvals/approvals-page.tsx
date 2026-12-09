import { useState } from "react";
import { isEnabled, needsBranchPicker, showBranches } from "@/lib/features";
import { AlertTriangle, Check, CheckCheck, Clock, X, XCircle } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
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
import { ALL, DataGate, EmptyState, FieldError, FilterSelect, MetricCard, Panel } from "@/components/shared";
import type { ApprovalRequest } from "@/data/mock-db";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useApproveRequests, useRejectRequest } from "@/hooks/use-approvals";
import { canReviewApproval } from "@/lib/approvals";
import { fieldErrorsFrom } from "@/lib/supabase-helpers";
import { FIELD_NAMES, validateApproveRequests, validateRejectRequest } from "@/lib/validation";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import {
  approvalTypeLabel,
  describeApproval,
  isStaffSignup,
  getApprovals,
  getApprovalSummary,
} from "@/lib/approvals";
import { formatDayTime, formatNumber } from "@/lib/format";
import { ReportRequestsReview } from "@/components/approvals/report-requests-review";
import { OnboardingFormsReview } from "@/components/approvals/onboarding-forms-review";

const statusTone = {
  pending: "status-warning",
  approved: "status-success",
  rejected: "status-danger",
} as const;

export function ApprovalsPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const approveRequests = useApproveRequests();
  const rejectRequest = useRejectRequest();
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const today = db.tenant.referenceDate;
  const [type, setType] = useState(ALL);
  const [status, setStatus] = useState("pending");
  const [rejecting, setRejecting] = useState<ApprovalRequest | null>(null);
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkConfirm, setBulkConfirm] = useState(false);

  const all = getApprovals(db, scope);
  const summary = getApprovalSummary(all);
  const list = all.filter(
    (a) => (type === ALL || a.type === type) && (status === ALL || a.status === status),
  );
  const reviewer = scope.canReviewApprovals;
  const eligibleVisible = list.filter(
    (item) => item.status === "pending" && canReviewApproval(db, userId, item),
  );
  const selectedVisible = eligibleVisible.filter((item) => selectedIds.includes(item.id));
  const name = (id?: string) => db.users.find((u) => u.id === id)?.name ?? "—";
  const types =
    scope.user.role === "owner"
      ? Object.entries(approvalTypeLabel)
      : scope.user.role === "manager"
        ? Object.entries(approvalTypeLabel)
        : Object.entries(approvalTypeLabel).filter(([k]) => k !== "team_member");

  async function approve(a: ApprovalRequest) {
    const invalid = validateApproveRequests(db, userId, [a]);
    if (invalid) return void toast.error(invalid.form ?? "Could not approve");
    setBusy(a.id);
    try {
      await approveRequests.mutateAsync({ p_request_ids: [a.id] });
      toast.success(a.emergency ? "Emergency addition marked as reviewed." : isStaffSignup(a) ? "Account confirmed. They can sign in now." : "Request approved.", {
        description: describeApproval(db, a).title,
      });
    } catch (failure) {
      toast.error(fieldErrorsFrom(failure, FIELD_NAMES).form ?? "Could not approve");
    } finally {
      setBusy(null);
    }
  }
  async function reject() {
    if (!rejecting) return;
    const invalid = validateRejectRequest(db, userId, rejecting, reason);
    if (invalid) return void setReasonErr(invalid.reason ?? invalid.form);
    setBusy(rejecting.id);
    try {
      await rejectRequest.mutateAsync({ p_request_id: rejecting.id, p_reason: reason.trim() });
      toast.success(isStaffSignup(rejecting) ? "Account declined. It stays locked." : "Request rejected.", { description: describeApproval(db, rejecting).title });
      setRejecting(null);
    } catch (failure) {
      const failed = fieldErrorsFrom(failure, FIELD_NAMES);
      setReasonErr(failed.reason ?? failed.form);
    } finally {
      setBusy(null);
    }
  }
  async function approveSelected() {
    const invalid = validateApproveRequests(db, userId, selectedVisible);
    if (invalid) {
      setBulkConfirm(false);
      return void toast.error(invalid.form ?? "Could not approve selected requests");
    }
    setBusy("bulk");
    try {
      const approved = await approveRequests.mutateAsync({ p_request_ids: selectedVisible.map((item) => item.id) });
      setSelectedIds((ids) => ids.filter((id) => !selectedVisible.some((item) => item.id === id)));
      toast.success(String(approved.length) + " request" + (approved.length === 1 ? "" : "s") + " approved");
    } catch (failure) {
      toast.error(fieldErrorsFrom(failure, FIELD_NAMES).form ?? "Could not approve selected requests");
    } finally {
      setBusy(null);
      setBulkConfirm(false);
    }
  }
  const toggleSelected = (id: string, checked: boolean) =>
    setSelectedIds((ids) =>
      checked ? [...new Set([...ids, id])] : ids.filter((value) => value !== id),
    );
  const toggleVisible = (checked: boolean) =>
    setSelectedIds((ids) =>
      checked
        ? [...new Set([...ids, ...eligibleVisible.map((item) => item.id)])]
        : ids.filter((id) => !eligibleVisible.some((item) => item.id === id)),
    );

  const actions = (a: ApprovalRequest) =>
    a.status === "pending" && canReviewApproval(db, userId, a) ? (
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy === a.id}
          onClick={() => {
            setRejecting(a);
            setReason("");
            setReasonErr(undefined);
          }}
        >
          <X className="size-3.5" />
          {isStaffSignup(a) ? "Decline" : "Reject"}
        </Button>
        <Button size="sm" disabled={busy === a.id} onClick={() => void approve(a)}>
          <Check className="size-3.5" />
          {a.emergency ? "Mark reviewed" : isStaffSignup(a) ? "Confirm account" : "Approve"}
        </Button>
      </div>
    ) : null;

  return (
    <AppShell
      title="Approvals"
      subtitle={
        reviewer
          ? "Review requests that need your sign-off."
          : "Track requests you've sent for approval."
      }
    >
      <div className="mb-5">
        <h1 className="text-xl font-bold">{reviewer ? "Approvals" : "My Approval Requests"}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {scope.user.role === "owner"
            ? "New team members, stock additions and product deactivations across the organization."
            : scope.user.role === "manager"
              ? "Stock additions and product deactivations from your storekeeper, plus team members you've proposed."
              : "Stock additions and product deactivations you've sent to your manager."}
        </p>
      </div>

      <DataGate isLoading={isLoading} error={error}>
      {scope.user.role === "owner" && isEnabled("onboarding") && <OnboardingFormsReview scope={scope} />}
      {scope.user.role === "owner" && <ReportRequestsReview db={db} />}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard
          icon={Clock}
          tone="warning"
          label="Awaiting approval"
          value={formatNumber(summary.pending)}
          badge={summary.pending && reviewer ? "Action" : undefined}
        />
        <MetricCard
          icon={AlertTriangle}
          tone="warning"
          label="Emergency — review needed"
          value={formatNumber(summary.emergency)}
          detail="Stock already added"
        />
        <MetricCard
          icon={CheckCheck}
          tone="success"
          label="Approved"
          value={formatNumber(summary.approved)}
        />
        <MetricCard
          icon={XCircle}
          tone="violet"
          label="Rejected"
          value={formatNumber(summary.rejected)}
          detail="Kept in history"
        />
      </section>

      <Panel
        className="mt-4 overflow-hidden"
        title="Requests"
        subtitle={`${list.length} of ${all.length}`}
        action={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            {reviewer && eligibleVisible.length > 0 && (
              <div className="flex items-center gap-2 rounded-md border border-border px-2 text-xs">
                <input
                  aria-label="Select all eligible visible approvals"
                  type="checkbox"
                  checked={selectedVisible.length === eligibleVisible.length}
                  onChange={(event) => toggleVisible(event.target.checked)}
                />
                Select all
              </div>
            )}
            {reviewer && selectedVisible.length > 0 && (
              <Button size="sm" onClick={() => setBulkConfirm(true)}>
                <CheckCheck className="size-4" />
                Approve selected ({selectedVisible.length})
              </Button>
            )}
            <FilterSelect
              label="Type filter"
              className="w-full sm:w-44"
              value={type}
              onChange={setType}
              options={[
                { value: ALL, label: "All types" },
                ...types.map(([value, label]) => ({ value, label })),
              ]}
            />
            <FilterSelect
              label="Status filter"
              className="w-full sm:w-36"
              value={status}
              onChange={setStatus}
              options={[
                { value: ALL, label: "All statuses" },
                { value: "pending", label: "Pending" },
                { value: "approved", label: "Approved" },
                { value: "rejected", label: "Rejected" },
              ]}
            />
          </div>
        }
      >
        {list.length === 0 ? (
          <EmptyState
            title={
              status === "pending" ? "You're all caught up." : "No requests match these filters"
            }
            {...(status === "pending" ? { detail: "Nothing is waiting for approval." } : {})}
          />
        ) : (
          <div className="divide-y divide-border">
            {list.map((a) => {
              const d = describeApproval(db, a);
              return (
                <div
                  key={a.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  data-testid="approval-row"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {reviewer && a.status === "pending" && canReviewApproval(db, userId, a) && (
                      <input
                        aria-label={"Select approval " + a.id}
                        type="checkbox"
                        checked={selectedIds.includes(a.id)}
                        onChange={(event) => toggleSelected(a.id, event.target.checked)}
                        className="mt-1"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-caption font-semibold">{a.id}</span>
                        <span className="status status-brand">{approvalTypeLabel[a.type]}</span>
                        {a.emergency && <span className="status status-danger">Emergency</span>}
                        <span className={`status ${statusTone[a.status]}`}>
                          {a.status === "pending" && a.emergency
                            ? "Review needed"
                            : a.status[0]!.toUpperCase() + a.status.slice(1)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-bold">{d.title}</p>
                      <p className="text-caption text-muted-foreground">
                        {d.detail}
                        {d.detail ? " · " : ""}
                        {showBranches() && <>{db.branches.find((b) => b.id === a.branchId)?.name ?? "No branch"} · </>}by{" "}
                        {name(a.requestedBy)} · {formatDayTime(a.requestedAt, today)}
                      </p>
                      {a.emergencyReason && (
                        <p className="mt-1 text-caption">
                          <span className="text-destructive">Emergency reason: </span>
                          {a.emergencyReason}
                        </p>
                      )}
                      {a.note && (
                        <p className="mt-1 text-caption">
                          <span className="text-muted-foreground">Note: </span>
                          {a.note}
                        </p>
                      )}
                      {a.reviewedBy && (
                        <p className="mt-1 text-caption text-muted-foreground">
                          {a.status === "approved" ? "Approved" : "Rejected"} by{" "}
                          {name(a.reviewedBy)} · {formatDayTime(a.reviewedAt!, today)}
                          {a.rejectionReason ? ` — ${a.rejectionReason}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  {actions(a)}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      </DataGate>

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{rejecting && isStaffSignup(rejecting) ? `Decline ${rejecting.member?.name ?? "this account"}?` : `Reject ${rejecting?.id}?`}</DialogTitle>
            <DialogDescription className="text-xs">
              {rejecting?.emergency
                ? "The emergency stock was already added. Rejecting records your objection; make a stock adjustment if the stock should be removed."
                : rejecting && isStaffSignup(rejecting)
                  ? "Their account stays locked and they can't sign in. The manager who invited them sees your reason."
                  : "The requester will see your reason. Nothing changes in the app."}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="apr-reason" className="text-xs">
              Reason *
            </Label>
            <Textarea
              id="apr-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 text-sm"
            />
            <FieldError message={reasonErr} />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="secondary" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy === rejecting?.id}
              onClick={() => void reject()}
            >
              {rejecting && isStaffSignup(rejecting) ? "Decline account" : "Reject request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={bulkConfirm} onOpenChange={(open) => !open && setBulkConfirm(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve {selectedVisible.length} requests?</DialogTitle>
            <DialogDescription>
              Each selected pending request will be validated, updated, and recorded in the audit
              log individually.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              disabled={busy === "bulk"}
              onClick={() => setBulkConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={busy === "bulk" || !selectedVisible.length}
              onClick={() => void approveSelected()}
            >
              {busy === "bulk" ? "Approving…" : "Confirm approvals"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
