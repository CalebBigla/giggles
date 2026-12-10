/**
 * The yearly tax pack and the payroll schedules as Excel sheets, laid out like the
 * returns and schedules the Accountant files (NRS/FIRS: CIT, VAT, WHT; State IRS:
 * PAYE and Form H1; PFA: pension; FMBN: NHF; NSITF; ITF). Plain values, so they can
 * be copied onto the filing portals. Written with downloadWorkbook (SheetJS).
 */
import type { Db } from "@/data/mock-db";
import { formatDate } from "@/lib/format";
import type { Sheet } from "@/lib/money-export";
import {
  bankSchedule,
  employerCost,
  periodLabel,
  type PayrollLine,
  type PayrollRun,
} from "@/lib/payroll";
import { EXPENSE_CATEGORY_LABEL, type ExpenseTax, type TaxPack } from "@/lib/tax";

const k = (n: number) => Math.round(n * 100) / 100;

export function buildTaxWorkbook(
  db: Db,
  pack: TaxPack,
  expenseTax: Map<string, ExpenseTax>,
  lines: PayrollLine[],
  runs: PayrollRun[],
): Sheet[] {
  const s = pack.settings;
  const c = pack.computation;
  const st = pack.statement;
  const company: Sheet = {
    name: "Company details",
    rows: [
      { Item: "Company name", Value: db.tenant.legalName || db.tenant.name },
      { Item: "Trading name", Value: db.tenant.name },
      { Item: "Tax identification number (TIN)", Value: s.tin ?? "Not set" },
      { Item: "RC number", Value: s.rcNumber ?? "Not set" },
      { Item: "Tax office", Value: s.taxOffice ?? "Not set" },
      { Item: "PAYE state", Value: s.payeState },
      { Item: "Financial year", Value: `${formatDate(pack.fy.from)} to ${formatDate(pack.fy.to)}` },
      { Item: "VAT registered", Value: s.vatRegistered ? "Yes" : "No" },
      { Item: "Selling prices include VAT", Value: s.pricesIncludeVat ? "Yes" : "No" },
      { Item: "Prepared on", Value: formatDate(db.tenant.referenceDate) },
      {
        Item: "Note",
        Value:
          "Figures come from the Giggles books. Check them, and the rates in Tax settings, before you file.",
      },
    ],
  };
  const statement: Sheet = {
    name: "Income statement",
    rows: [
      { Line: "Revenue (goods supplied, net of VAT)", "Amount (₦)": k(st.revenue) },
      { Line: "Other income", "Amount (₦)": k(st.otherIncome) },
      { Line: "Cost of sales (units × cost price)", "Amount (₦)": -k(st.costOfSales) },
      { Line: "Gross profit", "Amount (₦)": k(st.grossProfit + st.otherIncome) },
      ...pack.expenses.byCategory
        .filter((x) => x.amount > 0)
        .map((x) => ({ Line: `  ${x.label}`, "Amount (₦)": -k(x.amount) })),
      {
        Line: "Staff costs (salaries, employer pension, NSITF, ITF)",
        "Amount (₦)": -k(st.staffCosts),
      },
      { Line: "Profit before tax", "Amount (₦)": k(st.profitBeforeTax) },
    ],
  };
  const computation: Sheet = {
    name: "CIT computation",
    rows: [
      { Line: "Profit before tax", "Amount (₦)": k(c.profitBeforeTax) },
      { Line: "Add: expenses not allowed for tax", "Amount (₦)": k(c.nonDeductible) },
      {
        Line: "Add: other add-backs (depreciation, fines, donations…)",
        "Amount (₦)": k(c.otherAddbacks),
      },
      { Line: "Less: other allowable deductions", "Amount (₦)": -k(c.otherDeductions) },
      { Line: "Adjusted profit", "Amount (₦)": k(c.adjustedProfit) },
      { Line: "Assessable profit", "Amount (₦)": k(c.assessableProfit) },
      { Line: "Less: capital allowances", "Amount (₦)": -k(c.capitalAllowances) },
      { Line: "Total profit", "Amount (₦)": k(c.totalProfit) },
      { Line: "Turnover", "Amount (₦)": k(c.turnover) },
      { Line: "Fixed assets", "Amount (₦)": k(c.fixedAssets) },
      {
        Line: c.small ? "Small company: CIT and development levy at 0%" : "Not a small company",
        "Amount (₦)": "",
      },
      { Line: `Company income tax at ${c.citRate}% of total profit`, "Amount (₦)": k(c.cit) },
      {
        Line: `Development levy at ${c.devLevyRate}% of assessable profit`,
        "Amount (₦)": k(c.devLevy),
      },
      { Line: "Total tax", "Amount (₦)": k(c.taxDue) },
      { Line: "Less: WHT credit notes", "Amount (₦)": -k(c.whtCredits) },
      { Line: "Tax payable", "Amount (₦)": k(c.taxPayable) },
      { Line: "Return due", "Amount (₦)": formatDate(c.returnDue) },
    ],
  };
  const vat: Sheet = {
    name: "VAT returns",
    rows: pack.vat.months.map((m) => ({
      Month: m.label,
      "Sales incl. VAT (₦)": k(m.salesGross),
      "Sales excl. VAT (₦)": k(m.salesNet),
      "Output VAT (₦)": k(m.outputVat),
      "Purchases excl. VAT (₦)": k(m.purchases),
      "Input VAT (₦)": k(m.inputVat),
      "VAT payable (₦)": k(m.netVat),
      "Due by": formatDate(m.due),
    })),
  };
  const expenses: Sheet = {
    name: "Expenses",
    rows: pack.expenses.rows.map((e) => {
      const t = expenseTax.get(e.id);
      return {
        Date: e.expenseDate,
        Reference: e.id,
        Category: EXPENSE_CATEGORY_LABEL[e.category],
        Description: e.description,
        "Amount (₦)": k(e.amount),
        "Input VAT (₦)": k(t?.vatAmount ?? 0),
        "WHT rate (%)": t?.whtRate ?? 0,
        "WHT (₦)": k(t?.whtAmount ?? 0),
        Payee: t?.payeeName ?? "",
        "Payee TIN": t?.payeeTin ?? "",
        "Allowed for tax": t ? (t.deductible ? "Yes" : "No") : "Not classified",
      };
    }),
  };
  const wht: Sheet = {
    name: "WHT schedule",
    rows: pack.wht.rows.map((w) => ({
      "Date of payment": w.date,
      "Beneficiary name": w.payee,
      "Beneficiary TIN": w.tin,
      "Nature of transaction": w.nature,
      "Amount paid excl. VAT (₦)": k(w.gross),
      "WHT rate (%)": w.rate,
      "WHT deducted (₦)": k(w.wht),
      "Remit by": formatDate(w.due),
    })),
  };
  const paidRunIds = new Set(
    runs
      .filter((r) => r.status === "paid" && r.period >= pack.fy.from && r.period <= pack.fy.to)
      .map((r) => r.id),
  );
  const yearLines = lines.filter((l) => paidRunIds.has(l.runId));
  const runPeriod = new Map(runs.map((r) => [r.id, r.period]));
  const paye: Sheet = {
    name: "PAYE monthly",
    rows: pack.payrollMonths.map((m) => ({
      Month: m.label,
      Status: m.status ?? "No payroll",
      Employees: m.employees,
      "Gross pay (₦)": k(m.gross),
      "PAYE deducted (₦)": k(m.paye),
      "Remit to State IRS by": formatDate(m.payeDue),
    })),
  };
  const h1: Sheet = {
    name: "Form H1 (annual PAYE)",
    rows: pack.h1.map((e) => ({
      "Employee name": e.name,
      TIN: e.tin,
      Designation: e.jobTitle,
      "Months worked": e.months,
      "Total gross emoluments (₦)": k(e.gross),
      "Pension (₦)": k(e.pension),
      "NHF (₦)": k(e.nhf),
      "Rent relief (₦)": k(e.rentRelief),
      "Other reliefs (₦)": k(e.otherReliefs),
      "Tax deducted (₦)": k(e.paye),
    })),
  };
  const pension: Sheet = {
    name: "Pension schedule",
    rows: yearLines
      .filter((l) => l.pensionEnabled)
      .map((l) => ({
        Month: periodLabel(runPeriod.get(l.runId) ?? ""),
        "Employee name": l.name,
        PFA: l.pensionPfa ?? "",
        "RSA PIN": l.rsaPin ?? "",
        "Employee 8% (₦)": k(l.pensionEmployee),
        "Employer 10% (₦)": k(l.pensionEmployer),
        "Total (₦)": k(l.pensionEmployee + l.pensionEmployer),
      })),
  };
  const nhf: Sheet = {
    name: "NHF schedule",
    rows: yearLines
      .filter((l) => l.nhfEnabled)
      .map((l) => ({
        Month: periodLabel(runPeriod.get(l.runId) ?? ""),
        "Employee name": l.name,
        "NHF number": l.nhfNumber ?? "",
        "Basic salary (₦)": k(l.basic),
        "NHF 2.5% (₦)": k(l.nhf),
      })),
  };
  const levies: Sheet = {
    name: "NSITF and ITF",
    rows: pack.payrollMonths.map((m) => ({
      Month: m.label,
      "Gross pay (₦)": k(m.gross),
      "NSITF (₦)": k(m.nsitf),
      "ITF (₦)": k(m.itf),
    })),
  };
  const calendar: Sheet = {
    name: "Filing calendar",
    rows: pack.calendar.map((f) => ({
      Return: f.title,
      Authority: f.authority,
      Period: f.period,
      "Due by": formatDate(f.due),
      "Amount (₦)": k(f.amount),
      Status: {
        overdue: "Past due date",
        due_soon: "Due within 14 days",
        upcoming: "Upcoming",
        nil: "Nothing to pay",
      }[f.state],
    })),
  };
  return [
    company,
    statement,
    computation,
    vat,
    expenses,
    wht,
    paye,
    h1,
    pension,
    nhf,
    levies,
    calendar,
  ];
}

/** One run: payroll register, bank schedule and the statutory schedules for the month. */
export function buildPayrollWorkbook(run: PayrollRun, lines: PayrollLine[]): Sheet[] {
  const register: Sheet = {
    name: "Payroll register",
    rows: lines.map((l) => ({
      "Staff no.": l.employeeNumber ?? "",
      Name: l.name,
      "Job title": l.jobTitle ?? "",
      "Basic (₦)": k(l.basic),
      "Housing (₦)": k(l.housing),
      "Transport (₦)": k(l.transport),
      "Other allowances (₦)": k(l.otherAllowances),
      "Gross (₦)": k(l.gross),
      "Pension 8% (₦)": k(l.pensionEmployee),
      "NHF (₦)": k(l.nhf),
      "PAYE (₦)": k(l.paye),
      "Net pay (₦)": k(l.net),
      "Employer pension (₦)": k(l.pensionEmployer),
      "NSITF (₦)": k(l.nsitf),
      "ITF (₦)": k(l.itf),
      "Cost to the business (₦)": employerCost(l),
    })),
  };
  const bank: Sheet = {
    name: "Bank schedule",
    rows: bankSchedule(lines).map((b) => ({
      Name: b.name,
      Bank: b.bank,
      "Account number": b.account,
      "Amount (₦)": k(b.amount),
      Narration: `Salary ${periodLabel(run.period)}`,
    })),
  };
  const paye: Sheet = {
    name: "PAYE schedule",
    rows: lines.map((l) => ({
      Name: l.name,
      TIN: l.tin ?? "",
      "Gross pay (₦)": k(l.gross),
      "Yearly chargeable income (₦)": k(l.annualChargeable),
      "PAYE this month (₦)": k(l.paye),
    })),
  };
  const pension: Sheet = {
    name: "Pension schedule",
    rows: lines
      .filter((l) => l.pensionEnabled)
      .map((l) => ({
        Name: l.name,
        PFA: l.pensionPfa ?? "",
        "RSA PIN": l.rsaPin ?? "",
        "Employee (₦)": k(l.pensionEmployee),
        "Employer (₦)": k(l.pensionEmployer),
        "Total (₦)": k(l.pensionEmployee + l.pensionEmployer),
      })),
  };
  const nhf: Sheet = {
    name: "NHF schedule",
    rows: lines
      .filter((l) => l.nhfEnabled)
      .map((l) => ({
        Name: l.name,
        "NHF number": l.nhfNumber ?? "",
        "Basic (₦)": k(l.basic),
        "NHF (₦)": k(l.nhf),
      })),
  };
  return [register, bank, paye, pension, nhf];
}
