/**
 * Phase 3e payroll: the same calculation as app_private.fill_payroll_run (migration
 * 0067), for previews before a run is prepared and for the tests. A prepared run keeps
 * the database's figures on each payslip; this file never changes a saved payslip.
 *
 * Monthly PAYE (Nigeria Tax Act 2025, rates are settings):
 *   gross            = basic + housing + transport + other allowances
 *   pension (8%)     = of basic + housing + transport, if the employee has pension on
 *   NHF (2.5%)       = of basic, if the employee has NHF on (chosen per employee, on by default)
 *   rent relief      = 20% of yearly rent, at most ₦500,000
 *   chargeable/year  = gross × 12 − (pension + NHF) × 12 − rent relief − other reliefs
 *   PAYE             = band tax on the chargeable income ÷ 12; none at or below the minimum wage
 *   net pay          = gross − pension − NHF − PAYE
 * Employer costs: pension 10% (same base), NSITF 1% and ITF 1% of gross.
 */
export type PayeBand = { upTo: number | null; rate: number };

export type PayrollRates = {
  payeBands: PayeBand[];
  rentReliefRate: number;
  rentReliefCap: number;
  minimumWageMonthly: number;
  pensionEmployeeRate: number;
  pensionEmployerRate: number;
  nhfRate: number;
  nsitfRate: number;
  itfRate: number;
  itfApplies: boolean;
};

/** Nigeria Tax Act 2025 defaults (from 1 January 2026). The Accountant confirms them in Tax settings. */
export const DEFAULT_PAYE_BANDS: PayeBand[] = [
  { upTo: 800_000, rate: 0 },
  { upTo: 3_000_000, rate: 15 },
  { upTo: 12_000_000, rate: 18 },
  { upTo: 25_000_000, rate: 21 },
  { upTo: 50_000_000, rate: 23 },
  { upTo: null, rate: 25 },
];

export const DEFAULT_PAYROLL_RATES: PayrollRates = {
  payeBands: DEFAULT_PAYE_BANDS,
  rentReliefRate: 20,
  rentReliefCap: 500_000,
  minimumWageMonthly: 70_000,
  pensionEmployeeRate: 8,
  pensionEmployerRate: 10,
  nhfRate: 2.5,
  nsitfRate: 1,
  itfRate: 1,
  itfApplies: true,
};

/** Rounds to kobo the way Postgres ROUND(x, 2) does for positive amounts. */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Tax on a yearly chargeable income, band by band. */
export function payeAnnual(chargeable: number, bands: PayeBand[]): number {
  if (!(chargeable > 0)) return 0;
  let tax = 0;
  let lower = 0;
  for (const b of bands) {
    if (chargeable > lower)
      tax += ((Math.min(chargeable, b.upTo ?? chargeable) - lower) * b.rate) / 100;
    if (b.upTo === null || chargeable <= b.upTo) break;
    lower = b.upTo;
  }
  return r2(tax);
}

/** Which band a chargeable income ends in, for the payslip ("top rate 18%"). */
export function topRate(chargeable: number, bands: PayeBand[]): number {
  if (!(chargeable > 0)) return 0;
  return bands.find((b) => b.upTo === null || chargeable <= b.upTo)?.rate ?? 0;
}

export type PayProfile = {
  userId: string;
  active: boolean;
  basic: number;
  housing: number;
  transport: number;
  otherAllowances: number;
  pensionEnabled: boolean;
  nhfEnabled: boolean;
  annualRent: number;
  otherReliefs: number;
  employeeNumber: string | null;
  jobTitle: string | null;
  startDate: string | null;
  tin: string | null;
  pensionPfa: string | null;
  rsaPin: string | null;
  nhfNumber: string | null;
  bankName: string | null;
  accountNumber: string | null;
  updatedAt: string;
};

export type PayFigures = {
  basic: number;
  housing: number;
  transport: number;
  otherAllowances: number;
  gross: number;
  pensionEmployee: number;
  nhf: number;
  rentRelief: number;
  otherReliefs: number;
  annualChargeable: number;
  annualTax: number;
  paye: number;
  net: number;
  pensionEmployer: number;
  nsitf: number;
  itf: number;
};

type PayInputs = Pick<
  PayProfile,
  | "basic"
  | "housing"
  | "transport"
  | "otherAllowances"
  | "pensionEnabled"
  | "nhfEnabled"
  | "annualRent"
  | "otherReliefs"
>;

/** One month's pay for one employee. Matches app_private.fill_payroll_run. */
export function computePay(p: PayInputs, s: PayrollRates): PayFigures {
  const gross = p.basic + p.housing + p.transport + p.otherAllowances;
  const pensionBase = p.basic + p.housing + p.transport;
  const pensionEmployee = p.pensionEnabled ? r2((pensionBase * s.pensionEmployeeRate) / 100) : 0;
  const pensionEmployer = p.pensionEnabled ? r2((pensionBase * s.pensionEmployerRate) / 100) : 0;
  const nhf = p.nhfEnabled ? r2((p.basic * s.nhfRate) / 100) : 0;
  const rentRelief = Math.min(r2((p.annualRent * s.rentReliefRate) / 100), s.rentReliefCap);
  const annualChargeable = Math.max(
    gross * 12 - (pensionEmployee + nhf) * 12 - rentRelief - p.otherReliefs,
    0,
  );
  const annualTax = gross <= s.minimumWageMonthly ? 0 : payeAnnual(annualChargeable, s.payeBands);
  const paye = r2(annualTax / 12);
  return {
    basic: p.basic,
    housing: p.housing,
    transport: p.transport,
    otherAllowances: p.otherAllowances,
    gross,
    pensionEmployee,
    nhf,
    rentRelief,
    otherReliefs: p.otherReliefs,
    annualChargeable,
    annualTax,
    paye,
    net: r2(gross - pensionEmployee - nhf - paye),
    pensionEmployer,
    nsitf: r2((gross * s.nsitfRate) / 100),
    itf: s.itfApplies ? r2((gross * s.itfRate) / 100) : 0,
  };
}

/** What the employer pays in all for one payslip. */
export const employerCost = (f: Pick<PayFigures, "gross" | "pensionEmployer" | "nsitf" | "itf">) =>
  r2(f.gross + f.pensionEmployer + f.nsitf + f.itf);

export type PayrollStatus = "draft" | "submitted" | "approved" | "paid" | "voided";

export const payrollStatusLabel: Record<PayrollStatus, string> = {
  draft: "Draft",
  submitted: "Awaiting owner approval",
  approved: "Approved · to pay",
  paid: "Paid",
  voided: "Voided",
};
export const payrollStatusTone: Record<
  PayrollStatus,
  "neutral" | "warning" | "info" | "success" | "danger"
> = {
  draft: "neutral",
  submitted: "warning",
  approved: "info",
  paid: "success",
  voided: "danger",
};

export type PayrollRun = {
  id: string;
  period: string;
  status: PayrollStatus;
  employees: number;
  gross: number;
  paye: number;
  pensionEmployee: number;
  pensionEmployer: number;
  nhf: number;
  nsitf: number;
  itf: number;
  net: number;
  preparedBy: string | null;
  preparedAt: string;
  submittedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  paymentDate: string | null;
  paymentReference: string | null;
  voidReason: string | null;
};

export type PayrollLine = PayFigures & {
  id: string;
  runId: string;
  userId: string;
  name: string;
  role: string;
  jobTitle: string | null;
  employeeNumber: string | null;
  pensionEnabled: boolean;
  nhfEnabled: boolean;
  tin: string | null;
  pensionPfa: string | null;
  rsaPin: string | null;
  nhfNumber: string | null;
  bankName: string | null;
  accountNumber: string | null;
};

/** "2026-12-01" → "December 2026". */
export function periodLabel(period: string) {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** First day of the month of a date. */
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** A month after a period start ("2026-12-01" → "2027-01-01"). */
export function nextMonth(period: string) {
  const [y, m] = period.split("-").map(Number);
  return m === 12 ? `${y! + 1}-01-01` : `${y}-${String(m! + 1).padStart(2, "0")}-01`;
}

/** Bank schedule rows for paying a run: who, which account, how much. */
export function bankSchedule(lines: PayrollLine[]) {
  return lines.map((l) => ({
    name: l.name,
    bank: l.bankName ?? "",
    account: l.accountNumber ?? "",
    amount: l.net,
    missing: !l.bankName || !l.accountNumber,
  }));
}
