import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Download,
  FileText,
  Landmark,
  Loader2,
  Plus,
  ReceiptText,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/kit/confirm-dialog";
import { StatusBadge } from "@/components/kit/status-badge";
import { PayProfileDialog } from "@/components/payroll/pay-profile-dialog";
import { DataGate, EmptyState, FieldError, MetricCard, UserAvatar } from "@/components/shared";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { User } from "@/data/mock-db";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import {
  useApprovePayroll,
  useMarkPayrollPaid,
  usePayProfiles,
  usePayrollLines,
  usePayrollRuns,
  usePreparePayroll,
  useSubmitPayroll,
  useVoidPayroll,
} from "@/hooks/use-payroll";
import { useTaxSettings } from "@/hooks/use-tax";
import { formatDate, formatNaira, formatNumber, roleLabel } from "@/lib/format";
import { downloadWorkbook } from "@/lib/money-export";
import {
  bankSchedule,
  computePay,
  employerCost,
  monthStart,
  nextMonth,
  periodLabel,
  payrollStatusLabel,
  payrollStatusTone,
  type PayProfile,
  type PayrollLine,
  type PayrollRun,
} from "@/lib/payroll";
import { downloadPayslip } from "@/lib/payslip-pdf";
import { useCurrentUserId } from "@/lib/session";
import { fieldErrorsFrom } from "@/lib/supabase-helpers";
import { buildPayrollWorkbook } from "@/lib/tax-export";

/*
 * Phase 3e: Payroll for the Accountant and the Owner.
 * Accountant prepares a month → submits → Owner approves → staff are paid → marked paid,
 * and each employee gets their payslip. Figures are worked out by the database
 * (migration 0067) and kept on each payslip.
 */
export function PayrollPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const userId = useCurrentUserId();
  const me = db.users.find((u) => u.id === userId);
  const isOwner = me?.role === "owner";
  const settings = useTaxSettings();
  const profiles = usePayProfiles();
  const runs = usePayrollRuns();
  const lines = usePayrollLines();
  const [tab, setTab] = useState("runs");
  const [preparing, setPreparing] = useState(false);
  const [openRunId, setOpenRunId] = useState<string | null>(null);
  const [editing, setEditing] = useState<User | null>(null);

  const today = db.tenant.referenceDate;
  const allRuns = runs.data ?? [];
  const allLines = lines.data ?? [];
  const profileOf = useMemo(
    () => new Map((profiles.data ?? []).map((p) => [p.userId, p])),
    [profiles.data],
  );
  const staff = db.users
    .filter((u) => u.tenantId === db.tenant.id && u.status === "active")
    .sort((a, b) => a.name.localeCompare(b.name));
  const onPayroll = staff.filter((u) => profileOf.get(u.id)?.active);
  const latest = allRuns.find((r) => r.status !== "voided") ?? null;
  const openRun = allRuns.find((r) => r.id === openRunId) ?? null;
  const rates = settings.data;
  const monthlyEstimate = rates
    ? onPayroll.reduce((s, u) => s + computePay(profileOf.get(u.id)!, rates).net, 0)
    : 0;
  const missing = onPayroll.filter((u) => {
    const p = profileOf.get(u.id)!;
    return !p.tin || !p.bankName || !p.accountNumber || (p.pensionEnabled && !p.rsaPin);
  });

  return (
    <AppShell
      title="Payroll"
      subtitle="Staff pay, PAYE, pension, NHF and payslips. You prepare it, the owner approves it."
      showSubtitle
      actions={
        <Button onClick={() => setPreparing(true)} disabled={!onPayroll.length}>
          <Plus />
          <span className="hidden sm:inline">Prepare payroll</span>
        </Button>
      }
    >
      <DataGate
        isLoading={
          isLoading || settings.isLoading || profiles.isLoading || runs.isLoading || lines.isLoading
        }
        error={error ?? settings.error ?? profiles.error ?? runs.error ?? lines.error}
      >
        <div className="rise-in space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <MetricCard
              icon={Users}
              tone="brand"
              label="On the payroll"
              value={formatNumber(onPayroll.length)}
              detail={`${staff.length - onPayroll.length} staff without pay set up`}
            />
            <MetricCard
              icon={Banknote}
              tone="success"
              label="Net pay a month"
              value={formatNaira(latest?.net ?? monthlyEstimate)}
              detail={
                latest
                  ? `${periodLabel(latest.period)} · ${payrollStatusLabel[latest.status]}`
                  : "Estimate from staff pay"
              }
            />
            <MetricCard
              icon={Landmark}
              tone="violet"
              label="PAYE"
              value={formatNaira(latest?.paye ?? 0)}
              detail={
                latest
                  ? `To ${rates?.payeState ?? "State"} IRS by ${formatDate(`${nextMonth(latest.period).slice(0, 8)}10`)}`
                  : "No payroll yet"
              }
            />
            <MetricCard
              icon={AlertTriangle}
              tone={missing.length ? "warning" : "success"}
              label="Missing details"
              value={formatNumber(missing.length)}
              detail="TIN, RSA PIN or bank details"
            />
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="runs">Payroll runs</TabsTrigger>
              <TabsTrigger value="staff">Staff pay</TabsTrigger>
            </TabsList>

            <TabsContent value="runs">
              <section className="rounded-[14px] border border-border bg-card shadow-panel">
                {allRuns.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-label">
                      <thead>
                        <tr className="text-left text-caption text-muted-foreground">
                          <th className="px-5 py-3 font-medium">Month</th>
                          <th className="px-3 py-3 font-medium">Status</th>
                          <th className="px-3 py-3 text-right font-medium">Staff</th>
                          <th className="px-3 py-3 text-right font-medium">Gross</th>
                          <th className="px-3 py-3 text-right font-medium">PAYE</th>
                          <th className="px-3 py-3 text-right font-medium">Pension</th>
                          <th className="px-3 py-3 text-right font-medium">NHF</th>
                          <th className="px-5 py-3 text-right font-medium">Net pay</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allRuns.map((r) => (
                          <tr
                            key={r.id}
                            className="cursor-pointer border-t border-border hover:bg-muted/50"
                            onClick={() => setOpenRunId(r.id)}
                          >
                            <td className="px-5 py-3 font-medium">{periodLabel(r.period)}</td>
                            <td className="px-3 py-3">
                              <StatusBadge tone={payrollStatusTone[r.status]}>
                                {payrollStatusLabel[r.status]}
                              </StatusBadge>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">{r.employees}</td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {formatNaira(r.gross)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {formatNaira(r.paye)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {formatNaira(r.pensionEmployee + r.pensionEmployer)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {formatNaira(r.nhf)}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">
                              {formatNaira(r.net)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    icon={ReceiptText}
                    title="No payroll yet"
                    detail={
                      onPayroll.length
                        ? "Prepare this month's payroll to work out PAYE, pension and NHF for every staff member."
                        : "Set up staff pay first, under Staff pay."
                    }
                    action={
                      onPayroll.length ? (
                        <Button onClick={() => setPreparing(true)}>Prepare payroll</Button>
                      ) : (
                        <Button variant="secondary" onClick={() => setTab("staff")}>
                          Set up staff pay
                        </Button>
                      )
                    }
                  />
                )}
              </section>
            </TabsContent>

            <TabsContent value="staff">
              <section className="rounded-[14px] border border-border bg-card shadow-panel">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-label">
                    <thead>
                      <tr className="text-left text-caption text-muted-foreground">
                        <th className="px-5 py-3 font-medium">Staff</th>
                        <th className="px-3 py-3 text-right font-medium">Gross a month</th>
                        <th className="px-3 py-3 text-right font-medium">Net a month</th>
                        <th className="px-3 py-3 font-medium">NHF</th>
                        <th className="px-3 py-3 font-medium">Pension</th>
                        <th className="px-3 py-3 font-medium">Details</th>
                        <th className="px-5 py-3 text-right font-medium">
                          <span className="sr-only">Action</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {staff.map((u) => {
                        const p = profileOf.get(u.id);
                        const f = p && rates ? computePay(p, rates) : null;
                        const gaps = p
                          ? [
                              !p.tin && "TIN",
                              p.pensionEnabled && !p.rsaPin && "RSA PIN",
                              (!p.bankName || !p.accountNumber) && "bank",
                            ].filter(Boolean)
                          : [];
                        return (
                          <tr key={u.id} className="border-t border-border">
                            <td className="px-5 py-3">
                              <span className="flex items-center gap-2.5">
                                <UserAvatar name={u.name} size="sm" />
                                <span className="min-w-0">
                                  <span className="block truncate font-medium">{u.name}</span>
                                  <span className="block text-caption text-muted-foreground">
                                    {p?.jobTitle || roleLabel[u.role]}
                                  </span>
                                </span>
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">
                              {f ? formatNaira(f.gross) : "—"}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums">
                              {f ? formatNaira(f.net) : "—"}
                            </td>
                            <td className="px-3 py-3">
                              {p ? (
                                <StatusBadge tone={p.nhfEnabled ? "success" : "neutral"}>
                                  {p.nhfEnabled ? "On" : "Off"}
                                </StatusBadge>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3 py-3">
                              {p ? (
                                <StatusBadge tone={p.pensionEnabled ? "success" : "neutral"}>
                                  {p.pensionEnabled ? "On" : "Off"}
                                </StatusBadge>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3 py-3">
                              {!p ? (
                                <span className="text-caption text-muted-foreground">
                                  Pay not set up
                                </span>
                              ) : !p.active ? (
                                <StatusBadge tone="neutral">Off the payroll</StatusBadge>
                              ) : gaps.length ? (
                                <StatusBadge tone="warning">Missing {gaps.join(", ")}</StatusBadge>
                              ) : (
                                <StatusBadge tone="success">Complete</StatusBadge>
                              )}
                            </td>
                            <td className="px-5 py-3 text-right">
                              <Button
                                size="sm"
                                variant={p ? "secondary" : "default"}
                                className="h-8"
                                onClick={() => setEditing(u)}
                              >
                                {p ? "Edit pay" : "Set up pay"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
              <p className="mt-3 text-caption text-muted-foreground">
                Salaries are seen only by you, the owner and each employee (their own). Managers do
                not see them.
              </p>
            </TabsContent>
          </Tabs>
        </div>
      </DataGate>

      <PrepareDialog
        open={preparing}
        onOpenChange={setPreparing}
        today={today}
        runs={allRuns}
        onPrepared={(id) => setOpenRunId(id)}
      />
      <RunSheet
        run={openRun}
        lines={allLines.filter((l) => l.runId === openRun?.id)}
        isOwner={isOwner}
        today={today}
        businessName={db.tenant.name}
        legalName={db.tenant.legalName}
        onClose={() => setOpenRunId(null)}
      />
      {rates && (
        <PayProfileDialog
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
          staff={editing}
          profile={editing ? (profileOf.get(editing.id) ?? null) : null}
          settings={rates}
        />
      )}
    </AppShell>
  );
}

function PrepareDialog({
  open,
  onOpenChange,
  today,
  runs,
  onPrepared,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  today: string;
  runs: PayrollRun[];
  onPrepared: (runId: string) => void;
}) {
  const prepare = usePreparePayroll();
  const key = useIdempotencyKey(open);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [error, setError] = useState("");
  const existing = runs.find((r) => r.period === `${month}-01` && r.status !== "voided");
  async function go() {
    setError("");
    try {
      const run = (await prepare.mutateAsync({
        p_period: `${month}-01`,
        p_idempotency_key: key,
      })) as { id: string; employees: number };
      toast.success(`Payroll prepared for ${periodLabel(`${month}-01`)}`, {
        description: `${run.employees} staff. Check it, then submit it to the owner.`,
      });
      onOpenChange(false);
      onPrepared(run.id);
    } catch (e) {
      const errs = fieldErrorsFrom(e, ["period"] as const);
      setError(errs.period ?? errs.form ?? "Could not prepare payroll.");
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !prepare.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Prepare payroll</DialogTitle>
          <DialogDescription>
            Works out pay, PAYE, pension and NHF for everyone on the payroll, with today's rates. A
            draft can be worked out again until you submit it.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs">Month</Label>
          <Input
            className="mt-1.5"
            type="month"
            value={month}
            max={nextMonth(monthStart(today)).slice(0, 7)}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Month"
          />
          {existing && (
            <p className="mt-2 text-caption text-muted-foreground">
              {existing.status === "draft"
                ? "There is a draft for this month. It will be worked out again."
                : `This month is already ${payrollStatusLabel[existing.status].toLowerCase()}.`}
            </p>
          )}
          <FieldError message={error} />
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={prepare.isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={() => void go()}
            disabled={prepare.isPending || !month || (!!existing && existing.status !== "draft")}
          >
            {prepare.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing?.status === "draft" ? "Work it out again" : "Prepare"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RunSheet({
  run,
  lines,
  isOwner,
  today,
  businessName,
  legalName,
  onClose,
}: {
  run: PayrollRun | null;
  lines: PayrollLine[];
  isOwner: boolean;
  today: string;
  businessName: string;
  legalName: string;
  onClose: () => void;
}) {
  const prepare = usePreparePayroll();
  const submit = useSubmitPayroll();
  const approve = useApprovePayroll();
  const markPaid = useMarkPayrollPaid();
  const voidRun = useVoidPayroll();
  const key = useIdempotencyKey(!!run);
  const [confirm, setConfirm] = useState<"submit" | "approve" | "void" | null>(null);
  const [paying, setPaying] = useState(false);
  const [payDate, setPayDate] = useState(today);
  const [payRef, setPayRef] = useState("");
  const [payError, setPayError] = useState("");
  const busy =
    prepare.isPending ||
    submit.isPending ||
    approve.isPending ||
    markPaid.isPending ||
    voidRun.isPending;
  const missingBank = bankSchedule(lines).filter((b) => b.missing);
  const cost = lines.reduce((s, l) => s + employerCost(l), 0);

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
      return false;
    }
  }
  async function exportRun() {
    if (!run) return;
    await downloadWorkbook(
      buildPayrollWorkbook(run, lines),
      `payroll-${run.period.slice(0, 7)}.xlsx`,
    );
    toast.success("Payroll schedules downloaded", {
      description: "Register, bank schedule, PAYE, pension and NHF.",
    });
  }

  return (
    <Sheet open={!!run} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        {run && (
          <>
            <SheetHeader>
              <SheetTitle>Payroll · {periodLabel(run.period)}</SheetTitle>
              <SheetDescription>
                <StatusBadge tone={payrollStatusTone[run.status]}>
                  {payrollStatusLabel[run.status]}
                </StatusBadge>
                <span className="ml-2">
                  {run.status === "paid" && run.paymentDate
                    ? `Paid ${formatDate(run.paymentDate)}${run.paymentReference ? ` · ${run.paymentReference}` : ""}`
                    : `Worked out ${formatDate(run.preparedAt.slice(0, 10))}`}
                  {run.voidReason ? ` · Voided: ${run.voidReason}` : ""}
                </span>
              </SheetDescription>
            </SheetHeader>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ["Gross", run.gross],
                  ["PAYE", run.paye],
                  ["Pension (both)", run.pensionEmployee + run.pensionEmployer],
                  ["NHF", run.nhf],
                  ["NSITF", run.nsitf],
                  ["ITF", run.itf],
                  ["Net pay", run.net],
                  ["Cost to business", cost],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-border p-3">
                  <p className="text-caption text-muted-foreground">{k}</p>
                  <p className="mt-1 font-semibold tabular-nums">{formatNaira(v)}</p>
                </div>
              ))}
            </div>

            {missingBank.length > 0 && run.status !== "paid" && run.status !== "voided" && (
              <p className="mt-4 rounded-lg border border-warning/40 bg-warning-soft p-3 text-caption">
                No bank details for {missingBank.map((b) => b.name).join(", ")}. Add them under
                Staff pay, then work the payroll out again.
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-2">
              {run.status === "draft" && (
                <>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () => prepare.mutateAsync({ p_period: run.period, p_idempotency_key: key }),
                        "Worked out again",
                      )
                    }
                  >
                    Work out again
                  </Button>
                  {isOwner ? (
                    <Button disabled={busy} onClick={() => setConfirm("approve")}>
                      Approve
                    </Button>
                  ) : (
                    <Button disabled={busy} onClick={() => setConfirm("submit")}>
                      Submit to the owner
                    </Button>
                  )}
                </>
              )}
              {run.status === "submitted" && isOwner && (
                <Button disabled={busy} onClick={() => setConfirm("approve")}>
                  Approve
                </Button>
              )}
              {run.status === "submitted" && !isOwner && (
                <p className="self-center text-caption text-muted-foreground">
                  Waiting for the owner to approve.
                </p>
              )}
              {run.status === "approved" && (
                <Button disabled={busy} onClick={() => setPaying(true)}>
                  Mark as paid
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={() => void exportRun()}>
                <Download /> Schedules (Excel)
              </Button>
              {run.status !== "voided" && (run.status !== "paid" || isOwner) && (
                <Button
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy}
                  onClick={() => setConfirm("void")}
                >
                  Void
                </Button>
              )}
            </div>

            {paying && (
              <div className="mt-4 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div>
                  <Label className="text-xs">Paid on</Label>
                  <Input
                    className="mt-1.5"
                    type="date"
                    max={today}
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    aria-label="Paid on"
                  />
                </div>
                <div>
                  <Label className="text-xs">Bank batch reference</Label>
                  <Input
                    className="mt-1.5"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    aria-label="Bank batch reference"
                  />
                </div>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    setPayError("");
                    try {
                      await markPaid.mutateAsync({
                        p_run_id: run.id,
                        p_payment_date: payDate,
                        p_reference: payRef.trim() || null,
                      });
                      toast.success("Payroll marked as paid", {
                        description: "Each employee can now see their payslip.",
                      });
                      setPaying(false);
                    } catch (e) {
                      const errs = fieldErrorsFrom(e, ["paymentDate"] as const);
                      setPayError(errs.paymentDate ?? errs.form ?? "Could not mark it paid.");
                    }
                  }}
                >
                  Confirm paid
                </Button>
                <FieldError message={payError} />
              </div>
            )}

            <div className="mt-5 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[640px] text-label">
                <thead>
                  <tr className="text-left text-caption text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">Staff</th>
                    <th className="px-3 py-2.5 text-right font-medium">Gross</th>
                    <th className="px-3 py-2.5 text-right font-medium">Pension</th>
                    <th className="px-3 py-2.5 text-right font-medium">NHF</th>
                    <th className="px-3 py-2.5 text-right font-medium">PAYE</th>
                    <th className="px-3 py-2.5 text-right font-medium">Net</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      <span className="sr-only">Payslip</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id} className="border-t border-border">
                      <td className="px-4 py-2.5">
                        <span className="block font-medium">{l.name}</span>
                        <span className="block text-caption text-muted-foreground">
                          {l.jobTitle || (roleLabel[l.role as keyof typeof roleLabel] ?? l.role)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatNaira(l.gross)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatNaira(l.pensionEmployee)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {l.nhfEnabled ? formatNaira(l.nhf) : "Off"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatNaira(l.paye)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatNaira(l.net)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8"
                          aria-label={`Payslip for ${l.name}`}
                          onClick={() =>
                            void downloadPayslip({
                              business: { name: businessName, legalName },
                              period: run.period,
                              paymentDate: run.paymentDate,
                              line: l,
                            })
                          }
                        >
                          <FileText /> Payslip
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ConfirmDialog
              open={confirm === "submit"}
              onOpenChange={(o) => !o && setConfirm(null)}
              tone="primary"
              title={`Submit ${periodLabel(run.period)} payroll to the owner?`}
              description={`${run.employees} staff, net pay ${formatNaira(run.net)}. It is worked out again with today's pay and rates first. The owner is asked to approve it.`}
              confirmLabel="Submit"
              onConfirm={() =>
                act(
                  () => submit.mutateAsync({ p_run_id: run.id }),
                  "Sent to the owner for approval",
                )
              }
            />
            <ConfirmDialog
              open={confirm === "approve"}
              onOpenChange={(o) => !o && setConfirm(null)}
              tone="primary"
              title={`Approve ${periodLabel(run.period)} payroll?`}
              description={`Net pay ${formatNaira(run.net)} to ${run.employees} staff, PAYE ${formatNaira(run.paye)}, pension ${formatNaira(run.pensionEmployee + run.pensionEmployer)}. The accountant is told to pay it.`}
              confirmLabel="Approve"
              onConfirm={() =>
                act(() => approve.mutateAsync({ p_run_id: run.id }), "Payroll approved")
              }
            />
            <ConfirmDialog
              open={confirm === "void"}
              onOpenChange={(o) => !o && setConfirm(null)}
              title={`Void ${periodLabel(run.period)} payroll?`}
              description="It is kept on record as voided, and the month can be prepared again."
              confirmLabel="Void payroll"
              reason={{ label: "Reason", required: true }}
              onConfirm={(reason) =>
                act(
                  () => voidRun.mutateAsync({ p_run_id: run.id, p_reason: reason }),
                  "Payroll voided",
                )
              }
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export type { PayProfile };
