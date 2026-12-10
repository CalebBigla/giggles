import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Download,
  Landmark,
  Loader2,
  Percent,
  Receipt,
  Scale,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/kit/status-badge";
import { DataGate, FilterSelect, MetricCard } from "@/components/shared";
import { ExpenseTaxDialog, TaxSettingsForm, YearInputsForm } from "@/components/tax/tax-forms";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Expense } from "@/data/mock-db";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { usePayrollLines, usePayrollRuns } from "@/hooks/use-payroll";
import { useExpenseTax, useProductCosts, useTaxSettings, useTaxYearInputs } from "@/hooks/use-tax";
import { formatDate, formatNaira } from "@/lib/format";
import { downloadWorkbook } from "@/lib/money-export";
import { buildTaxPack, EXPENSE_CATEGORY_LABEL, type FilingItem } from "@/lib/tax";
import { buildTaxWorkbook } from "@/lib/tax-export";

/*
 * Phase 3d: Tax & filing for the Accountant (and the Owner). Everything the yearly
 * filing needs, from the books: the filing calendar, the company income tax
 * computation, monthly VAT, WHT, PAYE and the statutory schedules, and one Excel pack
 * laid out like the NRS (FIRS) and State IRS schedules.
 */

const stateLabel: Record<FilingItem["state"], string> = {
  overdue: "Past due date",
  due_soon: "Due soon",
  upcoming: "Upcoming",
  nil: "Nothing to pay",
};
const stateTone: Record<FilingItem["state"], "danger" | "warning" | "info" | "neutral"> = {
  overdue: "danger",
  due_soon: "warning",
  upcoming: "info",
  nil: "neutral",
};

function Panel({
  title,
  meta,
  action,
  children,
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[14px] border border-border bg-card shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div>
          <h2 className="text-section font-semibold">{title}</h2>
          {meta && <p className="mt-0.5 text-caption text-muted-foreground">{meta}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </section>
  );
}

/** Two-column money statement. A line with `bold` is a subtotal. */
function Statement({
  rows,
}: {
  rows: {
    label: string;
    value: number | string;
    bold?: boolean;
    indent?: boolean;
    negative?: boolean;
  }[];
}) {
  return (
    <table className="w-full text-label">
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={r.bold ? "border-t border-border font-semibold" : ""}>
            <td className={`py-2 pr-4 ${r.indent ? "pl-4 text-muted-foreground" : ""}`}>
              {r.label}
            </td>
            <td className="py-2 text-right tabular-nums">
              {typeof r.value === "number"
                ? r.negative && r.value > 0
                  ? `(${formatNaira(r.value)})`
                  : formatNaira(r.value)
                : r.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Table({ head, rows, foot }: { head: string[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-label">
        <thead>
          <tr className="text-left text-caption text-muted-foreground">
            {head.map((h, i) => (
              <th
                key={h}
                className={`py-2 font-medium ${i === 0 ? "pr-3" : "px-3"} ${i > 0 ? "text-right" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((c, j) => (
                <td
                  key={j}
                  className={`py-2.5 ${j === 0 ? "pr-3" : "px-3 text-right tabular-nums"}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="border-t-2 border-border font-semibold">
              {foot.map((c, j) => (
                <td
                  key={j}
                  className={`py-2.5 ${j === 0 ? "pr-3" : "px-3 text-right tabular-nums"}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function TaxPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const today = db.tenant.referenceDate;
  const settings = useTaxSettings();
  const s = settings.data;
  const yearEnd = s?.yearEndMonth ?? 12;
  const currentYear = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) > yearEnd ? 1 : 0);
  const [year, setYear] = useState(currentYear);
  const inputs = useTaxYearInputs(year);
  const expenseTax = useExpenseTax();
  const costs = useProductCosts();
  const runs = usePayrollRuns();
  const lines = usePayrollLines();
  const [tab, setTab] = useState("filing");
  const [classifying, setClassifying] = useState<Expense | null>(null);
  const [exporting, setExporting] = useState(false);

  const loading =
    isLoading ||
    settings.isLoading ||
    inputs.isLoading ||
    expenseTax.isLoading ||
    costs.isLoading ||
    runs.isLoading ||
    lines.isLoading;
  const pack = useMemo(
    () =>
      s && inputs.data && expenseTax.data && costs.data
        ? buildTaxPack({
            db,
            year,
            settings: s,
            inputs: inputs.data,
            expenseTax: expenseTax.data,
            costs: costs.data,
            runs: runs.data ?? [],
            lines: lines.data ?? [],
            today,
          })
        : null,
    [db, year, s, inputs.data, expenseTax.data, costs.data, runs.data, lines.data, today],
  );

  async function exportPack() {
    if (!pack || !expenseTax.data) return;
    setExporting(true);
    try {
      await downloadWorkbook(
        buildTaxWorkbook(db, pack, expenseTax.data, lines.data ?? [], runs.data ?? []),
        `tax-pack-${year}.xlsx`,
      );
      toast.success(`Tax pack for ${year} downloaded`, {
        description:
          "Company details, income statement, CIT computation, VAT, expenses, WHT, PAYE, Form H1, pension, NHF, NSITF/ITF and the filing calendar.",
      });
    } catch {
      toast.error("Could not create the Excel file. Try again.");
    } finally {
      setExporting(false);
    }
  }

  const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1].filter(
    (y) => y >= 2026 || y === currentYear - 1,
  );

  return (
    <AppShell
      title="Tax & filing"
      subtitle="Company income tax, VAT, WHT, PAYE and the statutory schedules, from the books."
      showSubtitle
      actions={
        <Button variant="secondary" onClick={() => void exportPack()} disabled={!pack || exporting}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          <span className="hidden sm:inline">Yearly tax pack (Excel)</span>
        </Button>
      }
      filterBar={
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Financial year"
            value={String(year)}
            onChange={(v) => setYear(Number(v))}
            options={years.map((y) => ({ value: String(y), label: `Year ${y}` }))}
            className="w-36"
          />
          {pack && (
            <span className="text-caption text-muted-foreground">
              {formatDate(pack.fy.from)} to {formatDate(pack.fy.to)}
            </span>
          )}
        </div>
      }
    >
      <DataGate
        isLoading={loading}
        error={
          error ??
          settings.error ??
          inputs.error ??
          expenseTax.error ??
          costs.error ??
          runs.error ??
          lines.error
        }
      >
        {pack && s && (
          <div className="rise-in space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <MetricCard
                icon={Scale}
                tone="brand"
                label="Company tax payable"
                value={formatNaira(pack.computation.taxPayable)}
                detail={
                  pack.computation.small
                    ? "Small company: 0% CIT and levy"
                    : `CIT ${formatNaira(pack.computation.cit)} · levy ${formatNaira(pack.computation.devLevy)}`
                }
              />
              <MetricCard
                icon={Percent}
                tone="violet"
                label="VAT for the year"
                value={formatNaira(pack.vat.net)}
                detail={
                  s.vatRegistered
                    ? `Output ${formatNaira(pack.vat.output)} · input ${formatNaira(pack.vat.input)}`
                    : "Not registered for VAT"
                }
              />
              <MetricCard
                icon={Landmark}
                tone="success"
                label="PAYE deducted"
                value={formatNaira(pack.payroll.paye)}
                detail={`${pack.payroll.runs} paid payroll${pack.payroll.runs === 1 ? "" : "s"} · ${s.payeState} IRS`}
              />
              <MetricCard
                icon={Receipt}
                tone="warning"
                label="WHT deducted"
                value={formatNaira(pack.wht.total)}
                detail={`${pack.wht.rows.length} payment${pack.wht.rows.length === 1 ? "" : "s"} to suppliers`}
              />
            </div>

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="mb-4 flex h-auto flex-wrap justify-start">
                <TabsTrigger value="filing">Filing</TabsTrigger>
                <TabsTrigger value="cit">Company tax</TabsTrigger>
                <TabsTrigger value="vat">VAT</TabsTrigger>
                <TabsTrigger value="expenses">Expenses & WHT</TabsTrigger>
                <TabsTrigger value="payroll">PAYE & statutory</TabsTrigger>
                <TabsTrigger value="settings">Tax settings</TabsTrigger>
              </TabsList>

              {/* ---- Filing: readiness and the calendar ---- */}
              <TabsContent value="filing" className="space-y-5">
                <Panel title="Ready to file?" meta="Fix these and the pack is complete.">
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {(
                      [
                        [!!s.tin, "Company TIN entered", "settings"],
                        [!!s.updatedAt, "Tax rates confirmed in Tax settings", "settings"],
                        [
                          pack.expenses.unclassified === 0,
                          pack.expenses.unclassified
                            ? `${pack.expenses.unclassified} expense${pack.expenses.unclassified === 1 ? "" : "s"} not classified for VAT and WHT`
                            : "Every expense classified",
                          "expenses",
                        ],
                        [
                          pack.sales.missingCost === 0,
                          pack.sales.missingCost
                            ? `${pack.sales.missingCost} sale line${pack.sales.missingCost === 1 ? "" : "s"} with no cost price (cost of sales is low)`
                            : "Every product sold has a cost price",
                          null,
                        ],
                        [
                          inputs.data?.fixedAssets !== 0 || inputs.data?.capitalAllowances !== 0,
                          "Fixed assets and capital allowances entered",
                          "cit",
                        ],
                        [
                          pack.payrollMonths.every((m) => m.period > today || m.status === "paid"),
                          "Payroll paid for every month so far",
                          null,
                        ],
                      ] as const
                    ).map(([ok, label, to]) => (
                      <li
                        key={label}
                        className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-label"
                      >
                        {ok ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                        ) : (
                          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                        )}
                        <span className="flex-1">{label}</span>
                        {!ok && to && (
                          <button
                            type="button"
                            className="text-caption font-medium text-primary hover:underline"
                            onClick={() => setTab(to)}
                          >
                            Fix
                          </button>
                        )}
                        {!ok && !to && label.startsWith("Payroll") && (
                          <Link
                            to={"/payroll" as never}
                            className="text-caption font-medium text-primary hover:underline"
                          >
                            Open
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </Panel>
                <Panel
                  title="Filing calendar"
                  meta={`Returns and remittances for ${year}, by due date`}
                  action={<CalendarClock className="size-5 text-muted-foreground" />}
                >
                  <Table
                    head={["Return", "Authority", "Period", "Due by", "Amount", "Status"]}
                    rows={pack.calendar.map((f) => [
                      <span className="font-medium">{f.title}</span>,
                      <span className="text-muted-foreground">{f.authority}</span>,
                      f.period,
                      formatDate(f.due),
                      f.amount ? formatNaira(f.amount) : "—",
                      <StatusBadge tone={stateTone[f.state]}>{stateLabel[f.state]}</StatusBadge>,
                    ])}
                  />
                  <p className="mt-3 text-caption text-muted-foreground">
                    Due dates: VAT and WHT by the 21st of the next month (NRS); PAYE by the 10th
                    (State IRS); pension within 7 working days of paying salary; Form H1 by 31
                    January; CIT within six months of the year end. A return is due even when
                    nothing is payable.
                  </p>
                </Panel>
              </TabsContent>

              {/* ---- Company income tax ---- */}
              <TabsContent value="cit" className="space-y-5">
                <div className="grid gap-5 xl:grid-cols-2">
                  <Panel title="Income statement" meta={`Year ${year}, from the books`}>
                    <Statement
                      rows={[
                        {
                          label: `Revenue: goods supplied${s.vatRegistered ? ", net of VAT" : ""}`,
                          value: pack.statement.revenue,
                        },
                        { label: "Other income", value: pack.statement.otherIncome },
                        {
                          label: "Cost of sales",
                          value: pack.statement.costOfSales,
                          negative: true,
                        },
                        {
                          label: "Gross profit",
                          value: pack.statement.grossProfit + pack.statement.otherIncome,
                          bold: true,
                        },
                        ...pack.expenses.byCategory
                          .filter((c) => c.amount > 0)
                          .map((c) => ({
                            label: c.label,
                            value: c.amount,
                            indent: true,
                            negative: true,
                          })),
                        {
                          label: "Staff costs",
                          value: pack.statement.staffCosts,
                          indent: true,
                          negative: true,
                        },
                        {
                          label: "Profit before tax",
                          value: pack.statement.profitBeforeTax,
                          bold: true,
                        },
                      ]}
                    />
                    <p className="mt-3 text-caption text-muted-foreground">
                      Revenue counts goods delivered to customers and confirmed walk-in sales. Cost
                      of sales uses each product's cost price today. Staff costs include the
                      employer's pension, NSITF and ITF.
                    </p>
                  </Panel>
                  <Panel
                    title="Company income tax computation"
                    meta={`Return due ${formatDate(pack.computation.returnDue)} · NRS`}
                  >
                    <Statement
                      rows={[
                        { label: "Profit before tax", value: pack.computation.profitBeforeTax },
                        {
                          label: "Add: expenses not allowed",
                          value: pack.computation.nonDeductible,
                          indent: true,
                        },
                        {
                          label: "Add: other add-backs",
                          value: pack.computation.otherAddbacks,
                          indent: true,
                        },
                        {
                          label: "Less: other deductions",
                          value: pack.computation.otherDeductions,
                          indent: true,
                          negative: true,
                        },
                        {
                          label: "Assessable profit",
                          value: pack.computation.assessableProfit,
                          bold: true,
                        },
                        {
                          label: "Less: capital allowances",
                          value: pack.computation.capitalAllowances,
                          indent: true,
                          negative: true,
                        },
                        { label: "Total profit", value: pack.computation.totalProfit, bold: true },
                        {
                          label: pack.computation.small
                            ? "Small company (turnover and assets within limits)"
                            : "Not a small company",
                          value: pack.computation.small ? "0% CIT · no levy" : "",
                        },
                        {
                          label: `Company income tax at ${pack.computation.citRate}%`,
                          value: pack.computation.cit,
                        },
                        {
                          label: `Development levy at ${pack.computation.devLevyRate}%`,
                          value: pack.computation.devLevy,
                        },
                        {
                          label: "Less: WHT credit notes",
                          value: pack.computation.whtCredits,
                          negative: true,
                        },
                        { label: "Tax payable", value: pack.computation.taxPayable, bold: true },
                      ]}
                    />
                  </Panel>
                </div>
                <Panel
                  title="Figures the books do not hold"
                  meta={`For ${year}. Saved for this year only.`}
                >
                  {inputs.data && <YearInputsForm inputs={inputs.data} />}
                </Panel>
              </TabsContent>

              {/* ---- VAT ---- */}
              <TabsContent value="vat">
                <Panel
                  title="VAT returns by month"
                  meta={
                    s.vatRegistered
                      ? `${s.vatRate}% · prices ${s.pricesIncludeVat ? "include" : "exclude"} VAT · file by the 21st`
                      : "Not registered for VAT: switch it on in Tax settings if you are"
                  }
                >
                  <Table
                    head={[
                      "Month",
                      "Sales excl. VAT",
                      "Output VAT",
                      "Purchases",
                      "Input VAT",
                      "VAT payable",
                      "Due by",
                    ]}
                    rows={pack.vat.months.map((m) => [
                      m.label,
                      formatNaira(m.salesNet),
                      formatNaira(m.outputVat),
                      formatNaira(m.purchases),
                      formatNaira(m.inputVat),
                      formatNaira(m.netVat),
                      formatDate(m.due),
                    ])}
                    foot={[
                      "Year",
                      formatNaira(pack.vat.months.reduce((t, m) => t + m.salesNet, 0)),
                      formatNaira(pack.vat.output),
                      "",
                      formatNaira(pack.vat.input),
                      formatNaira(pack.vat.net),
                      "",
                    ]}
                  />
                </Panel>
              </TabsContent>

              {/* ---- Expenses and WHT ---- */}
              <TabsContent value="expenses" className="space-y-5">
                <Panel
                  title="Expenses for the year"
                  meta="Set input VAT, WHT and whether each is allowed for tax"
                >
                  <Table
                    head={["Expense", "Date", "Amount", "Input VAT", "WHT", "For tax", ""]}
                    rows={pack.expenses.rows
                      .slice()
                      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
                      .map((e) => {
                        const t = expenseTax.data?.get(e.id);
                        return [
                          <span>
                            <span className="block font-medium">{e.description}</span>
                            <span className="text-caption text-muted-foreground">
                              {EXPENSE_CATEGORY_LABEL[e.category]}
                            </span>
                          </span>,
                          formatDate(e.expenseDate),
                          formatNaira(e.amount),
                          t ? formatNaira(t.vatAmount) : "—",
                          t?.whtRate ? `${formatNaira(t.whtAmount)} (${t.whtRate}%)` : "—",
                          t ? (
                            <StatusBadge tone={t.deductible ? "success" : "neutral"}>
                              {t.deductible ? "Allowed" : "Not allowed"}
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="warning">Not classified</StatusBadge>
                          ),
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8"
                            onClick={() => setClassifying(e)}
                          >
                            {t ? "Edit" : "Classify"}
                          </Button>,
                        ];
                      })}
                  />
                  {!pack.expenses.rows.length && (
                    <p className="py-6 text-center text-caption text-muted-foreground">
                      No expenses recorded in {year}.
                    </p>
                  )}
                </Panel>
                <Panel
                  title="WHT schedule"
                  meta="Tax you deducted from suppliers; remit to NRS by the 21st of next month"
                >
                  <Table
                    head={["Paid to", "TIN", "Date", "Amount excl. VAT", "Rate", "WHT"]}
                    rows={pack.wht.rows.map((w) => [
                      w.payee,
                      w.tin || "—",
                      formatDate(w.date),
                      formatNaira(w.gross),
                      `${w.rate}%`,
                      formatNaira(w.wht),
                    ])}
                    foot={["Total", "", "", "", "", formatNaira(pack.wht.total)]}
                  />
                </Panel>
              </TabsContent>

              {/* ---- PAYE and statutory ---- */}
              <TabsContent value="payroll" className="space-y-5">
                <Panel title="Payroll deductions by month" meta="From paid payrolls">
                  <Table
                    head={["Month", "Staff", "Gross", "PAYE", "Pension", "NHF", "NSITF", "ITF"]}
                    rows={pack.payrollMonths.map((m) => [
                      <span>
                        <span className="block">{m.label}</span>
                        {m.status && m.status !== "paid" && (
                          <span className="text-caption text-muted-foreground">
                            Payroll not paid yet
                          </span>
                        )}
                      </span>,
                      m.employees || "—",
                      formatNaira(m.gross),
                      formatNaira(m.paye),
                      formatNaira(m.pensionEmployee + m.pensionEmployer),
                      formatNaira(m.nhf),
                      formatNaira(m.nsitf),
                      formatNaira(m.itf),
                    ])}
                    foot={[
                      "Year",
                      "",
                      formatNaira(pack.payroll.gross),
                      formatNaira(pack.payroll.paye),
                      formatNaira(pack.payroll.pensionEmployee + pack.payroll.pensionEmployer),
                      formatNaira(pack.payroll.nhf),
                      formatNaira(pack.payroll.nsitf),
                      formatNaira(pack.payroll.itf),
                    ]}
                  />
                </Panel>
                <Panel
                  title="Employer's annual return (Form H1)"
                  meta={`To ${s.payeState} State IRS by 31 January ${year + 1}`}
                >
                  <Table
                    head={[
                      "Employee",
                      "TIN",
                      "Months",
                      "Gross",
                      "Pension",
                      "NHF",
                      "Rent relief",
                      "PAYE",
                    ]}
                    rows={pack.h1.map((e) => [
                      e.name,
                      e.tin || "—",
                      e.months,
                      formatNaira(e.gross),
                      formatNaira(e.pension),
                      formatNaira(e.nhf),
                      formatNaira(e.rentRelief),
                      formatNaira(e.paye),
                    ])}
                  />
                  {!pack.h1.length && (
                    <p className="py-6 text-center text-caption text-muted-foreground">
                      No paid payroll in {year} yet.
                    </p>
                  )}
                </Panel>
              </TabsContent>

              <TabsContent value="settings">
                <TaxSettingsForm settings={s} />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </DataGate>
      <ExpenseTaxDialog
        expense={classifying}
        current={classifying ? (expenseTax.data?.get(classifying.id) ?? null) : null}
        onClose={() => setClassifying(null)}
      />
    </AppShell>
  );
}
