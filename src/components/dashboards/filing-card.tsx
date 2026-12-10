import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CalendarClock } from "lucide-react";

import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import type { Db } from "@/data/mock-db";
import { usePayrollLines, usePayrollRuns } from "@/hooks/use-payroll";
import { useExpenseTax, useProductCosts, useTaxSettings, useTaxYearInputs } from "@/hooks/use-tax";
import { formatCompactNaira, formatDate } from "@/lib/format";
import { buildTaxPack } from "@/lib/tax";

/**
 * The Money desk's view of tax (Phase 3d): what is due next, and how ready the year's
 * filing is, from the same pack as the Tax & filing page.
 */
export function FilingCard({ db, className = "" }: { db: Db; className?: string }) {
  const today = db.tenant.referenceDate;
  const settings = useTaxSettings();
  const yearEnd = settings.data?.yearEndMonth ?? 12;
  const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) > yearEnd ? 1 : 0);
  const inputs = useTaxYearInputs(year);
  const expenseTax = useExpenseTax();
  const costs = useProductCosts();
  const runs = usePayrollRuns();
  const lines = usePayrollLines();
  const pack = useMemo(
    () =>
      settings.data && inputs.data && expenseTax.data && costs.data
        ? buildTaxPack({
            db,
            year,
            settings: settings.data,
            inputs: inputs.data,
            expenseTax: expenseTax.data,
            costs: costs.data,
            runs: runs.data ?? [],
            lines: lines.data ?? [],
            today,
          })
        : null,
    [
      db,
      year,
      settings.data,
      inputs.data,
      expenseTax.data,
      costs.data,
      runs.data,
      lines.data,
      today,
    ],
  );
  const next = (pack?.calendar ?? [])
    .filter((f) => f.state === "overdue" || f.due >= today)
    .slice(0, 5);
  const gaps = pack
    ? [
        !pack.settings.tin && "company TIN",
        !pack.settings.updatedAt && "tax rates not confirmed",
        pack.expenses.unclassified > 0 &&
          `${pack.expenses.unclassified} expense${pack.expenses.unclassified === 1 ? "" : "s"} to classify`,
      ].filter(Boolean)
    : [];

  return (
    <section
      className={`flex min-w-0 flex-col rounded-[14px] border border-border bg-card shadow-panel ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate text-section font-semibold">Tax & filing</h2>
          <p className="mt-0.5 truncate text-caption text-muted-foreground">
            {pack
              ? `Year ${year} · company tax ${formatCompactNaira(pack.computation.taxPayable)} · VAT ${formatCompactNaira(pack.vat.net)} · PAYE ${formatCompactNaira(pack.payroll.paye)}`
              : "Loading…"}
          </p>
        </div>
        <Link
          to={"/tax" as never}
          aria-label="Open Tax & filing"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowUpRight className="size-4" />
        </Link>
      </div>
      <div className="flex-1 px-3 pb-4 sm:px-4">
        {next.length ? (
          <ul className="divide-y divide-border">
            {next.map((f) => (
              <li key={f.key} className="flex items-center gap-3 px-2 py-2.5 text-label">
                <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {f.title} · {f.period}
                  </span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {f.authority} · by {formatDate(f.due)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {f.amount > 0 && (
                    <span className="block font-semibold tabular-nums">
                      {formatCompactNaira(f.amount)}
                    </span>
                  )}
                  {f.state === "overdue" ? (
                    <StatusBadge tone="danger">Past due</StatusBadge>
                  ) : f.state === "due_soon" ? (
                    <StatusBadge tone="warning">Due soon</StatusBadge>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex min-h-24 items-center justify-center text-caption text-muted-foreground">
            Nothing due soon.
          </p>
        )}
        {gaps.length > 0 && (
          <p className="mx-2 mt-2 rounded-lg bg-warning-soft px-3 py-2 text-caption">
            Before filing: {gaps.join(", ")}.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2 px-2">
          <Button asChild size="sm" variant="secondary">
            <Link to={"/tax" as never}>Open tax pack</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link to={"/payroll" as never}>Payroll</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
