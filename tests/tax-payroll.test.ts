// Phase 3d/3e: the screen's payroll and tax figures. The PAYE example is the same one
// supabase/tests/pglite/tax-payroll.test.cjs checks against the database, so the
// preview and the saved payslip agree.
import { describe, expect, test } from "bun:test";
import type { Db, Expense, Product, Sale } from "../src/data/mock-db";
import {
  computePay,
  DEFAULT_PAYROLL_RATES,
  employerCost,
  payeAnnual,
  topRate,
  type PayrollRun,
} from "../src/lib/payroll";
import {
  addWorkingDays,
  buildTaxPack,
  citReturnDue,
  DEFAULT_TAX_SETTINGS,
  dueNextMonth,
  emptyYearInputs,
  financialYear,
  splitVat,
  type ExpenseTax,
} from "../src/lib/tax";

const rep = {
  basic: 200_000,
  housing: 100_000,
  transport: 50_000,
  otherAllowances: 50_000,
  pensionEnabled: true,
  nhfEnabled: true,
  annualRent: 1_200_000,
  otherReliefs: 0,
};

describe("PAYE (Nigeria Tax Act 2025 defaults)", () => {
  test("bands: nothing on the first ₦800,000", () => {
    expect(payeAnnual(800_000, DEFAULT_PAYROLL_RATES.payeBands)).toBe(0);
    expect(payeAnnual(0, DEFAULT_PAYROLL_RATES.payeBands)).toBe(0);
  });
  test("bands: 15% then 18%", () => {
    // 0 + 15% × 2,200,000 + 18% × 1,164,000
    expect(payeAnnual(4_164_000, DEFAULT_PAYROLL_RATES.payeBands)).toBe(539_520);
    expect(topRate(4_164_000, DEFAULT_PAYROLL_RATES.payeBands)).toBe(18);
  });
  test("bands: top rate 25% above ₦50m", () => {
    // 330,000 + 1,620,000 + 2,730,000 + 5,750,000 + 25% × 10,000,000
    expect(payeAnnual(60_000_000, DEFAULT_PAYROLL_RATES.payeBands)).toBe(12_930_000);
  });
  test("the worked example matches the database payslip", () => {
    const f = computePay(rep, DEFAULT_PAYROLL_RATES);
    expect(f.gross).toBe(400_000);
    expect(f.pensionEmployee).toBe(28_000);
    expect(f.nhf).toBe(5_000);
    expect(f.rentRelief).toBe(240_000);
    expect(f.annualChargeable).toBe(4_164_000);
    expect(f.paye).toBe(44_960);
    expect(f.net).toBe(322_040);
    expect(f.pensionEmployer).toBe(35_000);
    expect(employerCost(f)).toBe(400_000 + 35_000 + 4_000 + 4_000);
  });
  test("NHF is per employee: off means no NHF and a little more PAYE", () => {
    const f = computePay({ ...rep, nhfEnabled: false }, DEFAULT_PAYROLL_RATES);
    expect(f.nhf).toBe(0);
    expect(f.paye).toBe(45_860);
    expect(f.net).toBe(326_140);
  });
  test("rent relief is capped at ₦500,000", () => {
    expect(computePay({ ...rep, annualRent: 10_000_000 }, DEFAULT_PAYROLL_RATES).rentRelief).toBe(
      500_000,
    );
  });
  test("minimum wage or less pays no PAYE", () => {
    const f = computePay(
      { ...rep, basic: 60_000, housing: 0, transport: 0, otherAllowances: 0, annualRent: 0 },
      DEFAULT_PAYROLL_RATES,
    );
    expect(f.paye).toBe(0);
    expect(f.net).toBe(53_700);
  });
});

describe("tax dates", () => {
  test("a December year end", () => {
    const fy = financialYear(2026, 12);
    expect(fy.from).toBe("2026-01-01");
    expect(fy.to).toBe("2026-12-31");
    expect(fy.months).toHaveLength(12);
  });
  test("a March year end starts in April of the year before", () => {
    const fy = financialYear(2026, 3);
    expect(fy.from).toBe("2025-04-01");
    expect(fy.to).toBe("2026-03-31");
  });
  test("returns due: VAT the 21st, PAYE the 10th, CIT six months after year end", () => {
    expect(dueNextMonth("2026-12-01", 21)).toBe("2027-01-21");
    expect(dueNextMonth("2026-03-01", 10)).toBe("2026-04-10");
    expect(citReturnDue("2026-12-31")).toBe("2027-06-30");
    expect(citReturnDue("2026-03-31")).toBe("2026-09-30");
  });
  test("pension: seven working days after salary", () => {
    expect(addWorkingDays("2026-12-25", 7)).toBe("2027-01-05"); // Friday → skips two weekends
  });
});

describe("VAT", () => {
  test("prices include VAT: 7.5% comes out of the price", () => {
    expect(splitVat(107_500, DEFAULT_TAX_SETTINGS)).toEqual({ net: 100_000, vat: 7_500 });
  });
  test("prices before VAT: 7.5% is added", () => {
    expect(splitVat(100_000, { ...DEFAULT_TAX_SETTINGS, pricesIncludeVat: false })).toEqual({
      net: 100_000,
      vat: 7_500,
    });
  });
  test("not registered: no VAT", () => {
    expect(splitVat(100_000, { ...DEFAULT_TAX_SETTINGS, vatRegistered: false })).toEqual({
      net: 100_000,
      vat: 0,
    });
  });
});

describe("the yearly tax pack", () => {
  const T = "t1";
  const sale = (o: Partial<Sale>): Sale =>
    ({
      id: Math.random().toString(36),
      tenantId: T,
      code: "S",
      branchId: "b",
      salesRepId: "r",
      productId: "p1",
      quantity: 10,
      unitPrice: 10_750,
      discountAmount: 0,
      isPromo: false,
      quantityFromRepStock: 0,
      quantityReturned: 0,
      saleDate: "2026-03-05",
      createdAt: "2026-03-05T09:00:00Z",
      status: "completed",
      customerId: "c1",
      ...o,
    }) as Sale;
  const expense = (id: string, amount: number, o: Partial<Expense> = {}): Expense =>
    ({
      id,
      tenantId: T,
      branchId: null,
      category: "logistics",
      amount,
      expenseDate: "2026-03-10",
      description: "Haulage",
      status: "recorded",
      createdAt: "",
      updatedAt: "",
      ...o,
    }) as Expense;
  const db = {
    tenant: { id: T, referenceDate: "2026-12-10" },
    products: [{ id: "p1", unitCost: null } as unknown as Product],
    sales: [
      sale({}), // ₦107,500 delivered in March
      sale({ awaitingDelivery: true }), // on the way: not a sale yet
      sale({ customerId: undefined, moneyStatus: "pending" }), // walk-in not confirmed: not counted
      sale({ saleDate: "2025-12-31" }), // last year
    ],
    expenses: [
      expense("E1", 10_750),
      expense("E2", 5_000, { status: "voided" }),
      expense("E3", 2_000, { category: "other" }),
    ],
  } as unknown as Db;
  const expenseTax = new Map<string, ExpenseTax>([
    [
      "E1",
      {
        expenseId: "E1",
        vatAmount: 750,
        whtRate: 5,
        whtAmount: 500,
        payeeName: "Haulers",
        payeeTin: "1",
        deductible: true,
      },
    ],
    [
      "E3",
      {
        expenseId: "E3",
        vatAmount: 0,
        whtRate: 0,
        whtAmount: 0,
        payeeName: null,
        payeeTin: null,
        deductible: false,
      },
    ],
  ]);
  const run: PayrollRun = {
    id: "R1",
    period: "2026-03-01",
    status: "paid",
    employees: 1,
    gross: 400_000,
    paye: 44_960,
    pensionEmployee: 28_000,
    pensionEmployer: 35_000,
    nhf: 5_000,
    nsitf: 4_000,
    itf: 4_000,
    net: 322_040,
    preparedBy: null,
    preparedAt: "",
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    paidAt: null,
    paymentDate: "2026-03-27",
    paymentReference: null,
    voidReason: null,
  };
  const pack = buildTaxPack({
    db,
    year: 2026,
    settings: DEFAULT_TAX_SETTINGS,
    inputs: { ...emptyYearInputs(2026), capitalAllowances: 0 },
    expenseTax,
    costs: new Map([["p1", 6_000]]),
    runs: [run],
    lines: [],
    today: "2026-12-10",
  });

  test("revenue counts delivered goods only, net of VAT", () => {
    expect(pack.sales.count).toBe(1);
    expect(pack.sales.revenue).toBe(100_000);
    expect(pack.sales.outputVat).toBe(7_500);
    expect(pack.sales.costOfSales).toBe(60_000);
  });
  test("expenses: voided left out, input VAT taken off, non-deductible added back", () => {
    expect(pack.expenses.total).toBe(10_000 + 2_000);
    expect(pack.computation.nonDeductible).toBe(2_000);
    expect(pack.vat.input).toBe(750);
  });
  test("staff costs include the employer's pension, NSITF and ITF", () => {
    expect(pack.payroll.staffCosts).toBe(443_000);
  });
  test("a small company pays no CIT or development levy", () => {
    expect(pack.computation.small).toBe(true);
    expect(pack.computation.taxDue).toBe(0);
  });
  test("a larger company: CIT 30% and levy 4%", () => {
    const big = buildTaxPack({
      db,
      year: 2026,
      settings: { ...DEFAULT_TAX_SETTINGS, smallTurnoverLimit: 0 },
      inputs: { ...emptyYearInputs(2026), otherIncome: 1_000_000, capitalAllowances: 50_000 },
      expenseTax,
      costs: new Map([["p1", 6_000]]),
      runs: [run],
      lines: [],
      today: "2026-12-10",
    });
    // 100,000 − 60,000 + 1,000,000 − 12,000 − 443,000 = 585,000; + 2,000 non-deductible = 587,000
    expect(big.computation.assessableProfit).toBe(587_000);
    expect(big.computation.totalProfit).toBe(537_000);
    expect(big.computation.cit).toBe(161_100);
    expect(big.computation.devLevy).toBe(23_480);
  });
  test("WHT schedule and the filing calendar", () => {
    expect(pack.wht.total).toBe(500);
    expect(pack.wht.rows[0]?.gross).toBe(10_000);
    const keys = pack.calendar.map((c) => c.key);
    expect(keys).toContain("vat-2026-03-01");
    expect(keys).toContain("paye-2026-03-01");
    expect(keys).toContain("h1");
    expect(keys).toContain("cit");
    expect(pack.calendar.find((c) => c.key === "paye-2026-03-01")?.state).toBe("overdue");
  });
});
