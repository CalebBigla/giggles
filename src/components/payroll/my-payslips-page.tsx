import { FileText, ReceiptText } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { DataGate, EmptyState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { usePayProfiles, usePayrollLines, usePayrollRuns } from "@/hooks/use-payroll";
import { formatDate, formatNaira } from "@/lib/format";
import { periodLabel } from "@/lib/payroll";
import { downloadPayslip } from "@/lib/payslip-pdf";

/** Every staff member: their own payslips (once paid) and their pay details on file. */
export function MyPayslipsPage() {
  const { user } = useAuth();
  const { db } = useLiveWorkspace();
  const runs = usePayrollRuns();
  const lines = usePayrollLines();
  const profiles = usePayProfiles();
  const mine = (lines.data ?? []).filter((l) => l.userId === user?.id);
  const runOf = new Map((runs.data ?? []).map((r) => [r.id, r]));
  const slips = mine
    .map((l) => ({ line: l, run: runOf.get(l.runId) }))
    .filter((x) => x.run?.status === "paid")
    .sort((a, b) => b.run!.period.localeCompare(a.run!.period));
  const profile = (profiles.data ?? []).find((p) => p.userId === user?.id) ?? null;

  return (
    <AppShell
      title="My payslips"
      subtitle="Your pay each month, and the details payroll holds for you."
      showSubtitle
    >
      <DataGate
        isLoading={runs.isLoading || lines.isLoading || profiles.isLoading}
        error={runs.error ?? lines.error ?? profiles.error}
      >
        <div className="rise-in grid gap-5 lg:grid-cols-12">
          <section className="rounded-[14px] border border-border bg-card shadow-panel lg:col-span-8">
            <h2 className="px-5 pb-2 pt-5 text-section font-semibold">Payslips</h2>
            {slips.length ? (
              <ul className="divide-y divide-border">
                {slips.map(({ line, run }) => (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div>
                      <p className="font-medium">{periodLabel(run!.period)}</p>
                      <p className="text-caption text-muted-foreground">
                        Gross {formatNaira(line.gross)} · PAYE {formatNaira(line.paye)} · paid{" "}
                        {run!.paymentDate ? formatDate(run!.paymentDate) : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{formatNaira(line.net)}</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8"
                        onClick={() =>
                          void downloadPayslip({
                            business: { name: db.tenant.name, legalName: db.tenant.legalName },
                            period: run!.period,
                            paymentDate: run!.paymentDate,
                            line,
                          })
                        }
                      >
                        <FileText /> PDF
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={ReceiptText}
                title="No payslips yet"
                detail="Your payslip appears here once the month's payroll is paid."
              />
            )}
          </section>
          <section className="h-fit rounded-[14px] border border-border bg-card p-5 shadow-panel lg:col-span-4">
            <h2 className="text-section font-semibold">On file</h2>
            {profile ? (
              <dl className="mt-3 space-y-2 text-label">
                {(
                  [
                    ["Tax ID (TIN)", profile.tin],
                    ["Pension administrator", profile.pensionPfa],
                    ["RSA PIN", profile.rsaPin],
                    [
                      "NHF",
                      profile.nhfEnabled
                        ? (profile.nhfNumber ?? "Deducted · number not on file")
                        : "Not deducted",
                    ],
                    ["Bank", [profile.bankName, profile.accountNumber].filter(Boolean).join(" · ")],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right">{v || "Not on file"}</dd>
                  </div>
                ))}
                <p className="pt-2 text-caption text-muted-foreground">
                  Something wrong? Tell the accountant.
                </p>
              </dl>
            ) : (
              <p className="mt-2 text-caption text-muted-foreground">
                Payroll has not set up your pay yet.
              </p>
            )}
          </section>
        </div>
      </DataGate>
    </AppShell>
  );
}
