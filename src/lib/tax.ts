/**
 * Phase 3d: the yearly tax pack, from the books. Pure functions, so the Tax page, the
 * Excel pack and the tests show the same figures.
 *
 * Authorities (Nigeria, from 1 January 2026):
 *   - Nigeria Revenue Service (NRS, formerly FIRS): company income tax (CIT),
 *     development levy, VAT and WHT deducted by a company.
 *   - State Internal Revenue Service (the state the staff live in): PAYE monthly and the
 *     yearly employer return (Form H1).
 *   - PFA/PFC (pension), Federal Mortgage Bank (NHF), NSITF and ITF.
 * Every rate is a setting; the defaults follow the Nigeria Tax Act 2025 and the
 * Accountant confirms them before filing.
 */
import type { Db, Expense, ExpenseCategory } from "@/data/mock-db";
import { countsAsSale, keptQuantity, saleTotal } from "@/lib/calculations";
import { addDays } from "@/lib/dates";
import {
  DEFAULT_PAYROLL_RATES,
  nextMonth,
  periodLabel,
  r2,
  type PayrollLine,
  type PayrollRates,
  type PayrollRun,
} from "@/lib/payroll";

export type TaxSettings = PayrollRates & {
  tin: string | null;
  rcNumber: string | null;
  taxOffice: string | null;
  payeState: string;
  yearEndMonth: number;
  vatRegistered: boolean;
  pricesIncludeVat: boolean;
  vatRate: number;
  smallTurnoverLimit: number;
  smallAssetsLimit: number;
  citRate: number;
  devLevyRate: number;
  updatedAt: string | null;
};

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  ...DEFAULT_PAYROLL_RATES,
  tin: null,
  rcNumber: null,
  taxOffice: null,
  payeState: "Lagos",
  yearEndMonth: 12,
  vatRegistered: true,
  pricesIncludeVat: true,
  vatRate: 7.5,
  smallTurnoverLimit: 100_000_000,
  smallAssetsLimit: 250_000_000,
  citRate: 30,
  devLevyRate: 4,
  updatedAt: null,
};

export type TaxYearInputs = {
  year: number;
  fixedAssets: number;
  capitalAllowances: number;
  otherIncome: number;
  addbacks: number;
  otherDeductions: number;
  whtCredits: number;
  note: string | null;
};
export const emptyYearInputs = (year: number): TaxYearInputs => ({
  year,
  fixedAssets: 0,
  capitalAllowances: 0,
  otherIncome: 0,
  addbacks: 0,
  otherDeductions: 0,
  whtCredits: 0,
  note: null,
});

export type ExpenseTax = {
  expenseId: string;
  vatAmount: number;
  whtRate: number;
  whtAmount: number;
  payeeName: string | null;
  payeeTin: string | null;
  deductible: boolean;
};

/** Common WHT rates the Accountant picks from (Deduction of Tax at Source Regulations 2024). */
export const WHT_RATE_OPTIONS = [
  { rate: 0, label: "No WHT" },
  { rate: 2, label: "2% · supply of goods, construction" },
  { rate: 5, label: "5% · services, rent, commission, management" },
  { rate: 10, label: "10% · professional fees, directors' fees, royalties" },
] as const;

// ---------- the financial year ----------

/** The months of financial year `year`, which ends in `yearEndMonth` of that year. */
export function financialYear(year: number, yearEndMonth: number) {
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const m = yearEndMonth - i;
    const y = m <= 0 ? year - 1 : year;
    const mm = m <= 0 ? m + 12 : m;
    months.push(`${y}-${String(mm).padStart(2, "0")}-01`);
  }
  const last = months[11]!;
  return { from: months[0]!, to: addDays(nextMonth(last), -1), months };
}
const monthKey = (date: string) => `${date.slice(0, 7)}-01`;

/** The day `day` of the month after `period` ("2026-12-01", 21 → "2027-01-21"). */
export const dueNextMonth = (period: string, day: number) =>
  `${nextMonth(period).slice(0, 8)}${String(day).padStart(2, "0")}`;

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  transport: "Transport",
  logistics: "Logistics and haulage",
  office: "Office and admin",
  communication: "Communication",
  maintenance: "Repairs and maintenance",
  other: "Other expenses",
};

// ---------- sales, VAT ----------

export type MonthVat = {
  period: string;
  label: string;
  salesGross: number;
  salesNet: number;
  outputVat: number;
  purchases: number;
  inputVat: number;
  netVat: number;
  due: string;
};

/** Split a sales value into net and VAT according to the settings. */
export function splitVat(
  gross: number,
  s: Pick<TaxSettings, "vatRegistered" | "pricesIncludeVat" | "vatRate">,
) {
  if (!s.vatRegistered || s.vatRate <= 0) return { net: gross, vat: 0 };
  if (s.pricesIncludeVat) {
    const net = r2(gross / (1 + s.vatRate / 100));
    return { net, vat: r2(gross - net) };
  }
  return { net: gross, vat: r2((gross * s.vatRate) / 100) };
}

export type TaxPackInput = {
  db: Db;
  year: number;
  settings: TaxSettings;
  inputs: TaxYearInputs;
  expenseTax: Map<string, ExpenseTax>;
  /** Product cost prices (Owner and Accountant only); missing = not set. */
  costs: Map<string, number | null>;
  runs: PayrollRun[];
  lines: PayrollLine[];
  today: string;
};

const sum = <T>(rows: T[], f: (r: T) => number) => r2(rows.reduce((s, r) => s + f(r), 0));

export function buildTaxPack(input: TaxPackInput) {
  const { db, year, settings: s, inputs, expenseTax, costs, today } = input;
  const fy = financialYear(year, s.yearEndMonth);
  const inFy = (d: string) => d >= fy.from && d <= fy.to;

  // Sales: everything that counts as supplied (delivered customer goods, confirmed walk-ins).
  const sales = db.sales.filter(
    (x) => x.tenantId === db.tenant.id && countsAsSale(x) && inFy(x.saleDate),
  );
  const products = new Map(db.products.map((p) => [p.id, p]));
  let missingCost = 0;
  const costOf = (productId: string) => {
    const c = costs.get(productId) ?? products.get(productId)?.unitCost ?? null;
    if (c == null) missingCost++;
    return c ?? 0;
  };
  const costOfSales = r2(sales.reduce((t, x) => t + keptQuantity(x) * costOf(x.productId), 0));
  const salesGross = sum(sales, saleTotal);
  const { net: revenue, vat: outputVat } = splitVat(salesGross, s);

  // Expenses recorded in the year, with the Accountant's tax classification.
  const expenses = db.expenses.filter(
    (e) => e.tenantId === db.tenant.id && e.status === "recorded" && inFy(e.expenseDate),
  );
  const taxOf = (e: Expense) => expenseTax.get(e.id);
  const inputVatOf = (e: Expense) => (s.vatRegistered ? (taxOf(e)?.vatAmount ?? 0) : 0);
  const expenseNet = (e: Expense) => r2(e.amount - inputVatOf(e));
  const byCategory = (Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((c) => {
    const rows = expenses.filter((e) => e.category === c);
    return {
      category: c,
      label: EXPENSE_CATEGORY_LABEL[c],
      amount: sum(rows, expenseNet),
      count: rows.length,
    };
  });
  const operatingExpenses = sum(expenses, expenseNet);
  const nonDeductible = sum(
    expenses.filter((e) => taxOf(e)?.deductible === false),
    expenseNet,
  );
  const unclassified = expenses.filter((e) => !taxOf(e)).length;

  // Payroll: paid runs in the year.
  const runs = input.runs.filter((r) => r.status === "paid" && inFy(r.period));
  const runIds = new Set(runs.map((r) => r.id));
  const lines = input.lines.filter((l) => runIds.has(l.runId));
  const payroll = {
    gross: sum(runs, (r) => r.gross),
    pensionEmployer: sum(runs, (r) => r.pensionEmployer),
    nsitf: sum(runs, (r) => r.nsitf),
    itf: sum(runs, (r) => r.itf),
    paye: sum(runs, (r) => r.paye),
    pensionEmployee: sum(runs, (r) => r.pensionEmployee),
    nhf: sum(runs, (r) => r.nhf),
    net: sum(runs, (r) => r.net),
  };
  const staffCosts = r2(payroll.gross + payroll.pensionEmployer + payroll.nsitf + payroll.itf);

  // Income statement and company income tax.
  const grossProfit = r2(revenue - costOfSales);
  const profitBeforeTax = r2(grossProfit + inputs.otherIncome - operatingExpenses - staffCosts);
  const addbacks = r2(nonDeductible + inputs.addbacks);
  const adjustedProfit = r2(profitBeforeTax + addbacks - inputs.otherDeductions);
  const assessableProfit = Math.max(adjustedProfit, 0);
  const totalProfit = Math.max(r2(assessableProfit - inputs.capitalAllowances), 0);
  const turnover = r2(revenue + inputs.otherIncome);
  const small = turnover <= s.smallTurnoverLimit && inputs.fixedAssets <= s.smallAssetsLimit;
  const cit = small ? 0 : r2((totalProfit * s.citRate) / 100);
  const devLevy = small ? 0 : r2((assessableProfit * s.devLevyRate) / 100);
  const taxDue = r2(cit + devLevy);
  const taxPayable = Math.max(r2(taxDue - inputs.whtCredits), 0);

  // VAT by month.
  const vatMonths: MonthVat[] = fy.months.map((period) => {
    const monthSales = sales.filter((x) => monthKey(x.saleDate) === period);
    const g = sum(monthSales, saleTotal);
    const split = splitVat(g, s);
    const monthExp = expenses.filter((e) => monthKey(e.expenseDate) === period);
    const inputVat = sum(monthExp, inputVatOf);
    return {
      period,
      label: periodLabel(period),
      salesGross: g,
      salesNet: split.net,
      outputVat: split.vat,
      purchases: sum(monthExp, expenseNet),
      inputVat,
      netVat: r2(split.vat - inputVat),
      due: dueNextMonth(period, 21),
    };
  });

  // WHT deducted from suppliers.
  const wht = expenses
    .filter((e) => (taxOf(e)?.whtRate ?? 0) > 0)
    .map((e) => {
      const t = taxOf(e)!;
      return {
        expenseId: e.id,
        date: e.expenseDate,
        period: monthKey(e.expenseDate),
        payee: t.payeeName ?? "",
        tin: t.payeeTin ?? "",
        nature: `${EXPENSE_CATEGORY_LABEL[e.category]} · ${e.description}`,
        gross: expenseNet(e),
        rate: t.whtRate,
        wht: t.whtAmount,
        due: dueNextMonth(monthKey(e.expenseDate), 21),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  // Payroll by month and the yearly employer return (Form H1).
  const payrollMonths = fy.months.map((period) => {
    const run =
      runs.find((r) => r.period === period) ??
      input.runs.find((r) => r.period === period && r.status !== "voided");
    const paid = run?.status === "paid";
    return {
      period,
      label: periodLabel(period),
      status: run?.status ?? null,
      employees: paid ? run.employees : 0,
      gross: paid ? run.gross : 0,
      paye: paid ? run.paye : 0,
      pensionEmployee: paid ? run.pensionEmployee : 0,
      pensionEmployer: paid ? run.pensionEmployer : 0,
      nhf: paid ? run.nhf : 0,
      nsitf: paid ? run.nsitf : 0,
      itf: paid ? run.itf : 0,
      payeDue: dueNextMonth(period, 10),
      pensionDue: run?.paymentDate ? addWorkingDays(run.paymentDate, 7) : dueNextMonth(period, 10),
      nhfDue: addDays(nextMonth(nextMonth(period)), -1),
    };
  });
  const h1 = [...new Set(lines.map((l) => l.userId))].map((userId) => {
    const mine = lines.filter((l) => l.userId === userId);
    const last = mine[mine.length - 1]!;
    return {
      userId,
      name: last.name,
      tin: last.tin ?? "",
      jobTitle: last.jobTitle ?? "",
      months: mine.length,
      gross: sum(mine, (l) => l.gross),
      pension: sum(mine, (l) => l.pensionEmployee),
      nhf: sum(mine, (l) => l.nhf),
      rentRelief: r2(Math.max(...mine.map((l) => l.rentRelief))),
      otherReliefs: r2(Math.max(...mine.map((l) => l.otherReliefs))),
      paye: sum(mine, (l) => l.paye),
    };
  });

  const calendar = filingCalendar({
    year,
    fy,
    vatMonths,
    wht,
    payrollMonths,
    taxPayable,
    payroll,
    settings: s,
    today,
  });

  return {
    year,
    fy,
    settings: s,
    inputs,
    sales: { count: sales.length, gross: salesGross, revenue, outputVat, costOfSales, missingCost },
    expenses: { rows: expenses, byCategory, total: operatingExpenses, nonDeductible, unclassified },
    payroll: { ...payroll, staffCosts, runs: runs.length },
    statement: {
      revenue,
      otherIncome: inputs.otherIncome,
      costOfSales,
      grossProfit,
      operatingExpenses,
      staffCosts,
      profitBeforeTax,
    },
    computation: {
      profitBeforeTax,
      nonDeductible,
      otherAddbacks: inputs.addbacks,
      otherDeductions: inputs.otherDeductions,
      adjustedProfit,
      assessableProfit,
      capitalAllowances: inputs.capitalAllowances,
      totalProfit,
      turnover,
      fixedAssets: inputs.fixedAssets,
      small,
      citRate: small ? 0 : s.citRate,
      cit,
      devLevyRate: small ? 0 : s.devLevyRate,
      devLevy,
      taxDue,
      whtCredits: inputs.whtCredits,
      taxPayable,
      returnDue: citReturnDue(fy.to),
    },
    vat: {
      months: vatMonths,
      output: sum(vatMonths, (m) => m.outputVat),
      input: sum(vatMonths, (m) => m.inputVat),
      net: sum(vatMonths, (m) => m.netVat),
    },
    wht: { rows: wht, total: sum(wht, (w) => w.wht) },
    payrollMonths,
    h1,
    calendar,
  };
}
export type TaxPack = ReturnType<typeof buildTaxPack>;

/** CIT return: six months after the year end. */
export function citReturnDue(yearEnd: string) {
  let first = `${yearEnd.slice(0, 7)}-01`;
  for (let i = 0; i < 7; i++) first = nextMonth(first);
  return addDays(first, -1);
}

/** Working days after a date (Monday to Friday; public holidays are not counted). */
export function addWorkingDays(date: string, days: number) {
  let d = date;
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return d;
}

export type FilingItem = {
  key: string;
  title: string;
  authority: string;
  period: string;
  due: string;
  amount: number;
  state: "overdue" | "due_soon" | "upcoming" | "nil";
};

function filingCalendar(a: {
  year: number;
  fy: ReturnType<typeof financialYear>;
  vatMonths: MonthVat[];
  wht: { period: string; wht: number }[];
  payrollMonths: {
    period: string;
    label: string;
    paye: number;
    pensionEmployee: number;
    pensionEmployer: number;
    nhf: number;
    nsitf: number;
    payeDue: string;
    pensionDue: string;
    nhfDue: string;
  }[];
  taxPayable: number;
  payroll: { itf: number };
  settings: TaxSettings;
  today: string;
}): FilingItem[] {
  const state = (due: string, amount: number): FilingItem["state"] =>
    due < a.today
      ? "overdue"
      : due <= addDays(a.today, 14)
        ? "due_soon"
        : amount > 0
          ? "upcoming"
          : "nil";
  const items: FilingItem[] = [];
  for (const m of a.vatMonths) {
    if (a.settings.vatRegistered)
      items.push({
        key: `vat-${m.period}`,
        title: "VAT return",
        authority: "NRS (formerly FIRS)",
        period: m.label,
        due: m.due,
        amount: Math.max(m.netVat, 0),
        state: state(m.due, m.netVat),
      });
    const wht = a.wht.filter((w) => w.period === m.period).reduce((s, w) => s + w.wht, 0);
    if (wht > 0)
      items.push({
        key: `wht-${m.period}`,
        title: "WHT remittance",
        authority: "NRS (formerly FIRS)",
        period: m.label,
        due: dueNextMonth(m.period, 21),
        amount: r2(wht),
        state: state(dueNextMonth(m.period, 21), wht),
      });
  }
  for (const p of a.payrollMonths) {
    if (p.paye > 0)
      items.push({
        key: `paye-${p.period}`,
        title: "PAYE remittance",
        authority: `${a.settings.payeState} State IRS`,
        period: p.label,
        due: p.payeDue,
        amount: p.paye,
        state: state(p.payeDue, p.paye),
      });
    const pension = r2(p.pensionEmployee + p.pensionEmployer);
    if (pension > 0)
      items.push({
        key: `pension-${p.period}`,
        title: "Pension remittance",
        authority: "Each employee's PFA",
        period: p.label,
        due: p.pensionDue,
        amount: pension,
        state: state(p.pensionDue, pension),
      });
    if (p.nhf > 0)
      items.push({
        key: `nhf-${p.period}`,
        title: "NHF remittance",
        authority: "Federal Mortgage Bank",
        period: p.label,
        due: p.nhfDue,
        amount: p.nhf,
        state: state(p.nhfDue, p.nhf),
      });
    if (p.nsitf > 0) {
      const due = addDays(nextMonth(nextMonth(p.period)), -1);
      items.push({
        key: `nsitf-${p.period}`,
        title: "NSITF contribution",
        authority: "NSITF",
        period: p.label,
        due,
        amount: p.nsitf,
        state: state(due, p.nsitf),
      });
    }
  }
  const h1Due = `${a.year + 1}-01-31`;
  items.push({
    key: "h1",
    title: "Employer's annual PAYE return (Form H1)",
    authority: `${a.settings.payeState} State IRS`,
    period: `Year ${a.year}`,
    due: h1Due,
    amount: 0,
    state: state(h1Due, 1),
  });
  if (a.payroll.itf > 0) {
    const due = `${a.year + 1}-04-01`;
    items.push({
      key: "itf",
      title: "ITF contribution (1% of payroll)",
      authority: "Industrial Training Fund",
      period: `Year ${a.year}`,
      due,
      amount: a.payroll.itf,
      state: state(due, a.payroll.itf),
    });
  }
  const citDue = citReturnDue(a.fy.to);
  items.push({
    key: "cit",
    title: "Company income tax return and development levy",
    authority: "NRS (formerly FIRS)",
    period: `Year ended ${a.fy.to}`,
    due: citDue,
    amount: a.taxPayable,
    state: state(citDue, 1),
  });
  return items.sort((x, y) => x.due.localeCompare(y.due));
}
