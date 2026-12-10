// Phase 3d/3e checks (migration 0067): tax settings, expense tax, staff pay, payroll
// (Accountant prepares → Owner approves → paid → payslip), unallocated transfers and
// bulk confirm. The PAYE figures are worked by hand in the comments, and
// tests/tax-payroll.test.ts checks the screen's calculation against the same numbers.
module.exports = async function taxPayroll(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => {
    if (cond) passed++;
    else failures.push(`${name}${detail ? " — " + detail : ""}`);
  };
  const DENY = "42501";
  async function as(userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE authenticated`);
        await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (e) {
      return { error: { message: e.message, code: e.code, hint: e.hint } };
    }
  }
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const denied = (name, r) => check(name, r.error?.code === DENY, r.error ? `${r.error.code} ${r.error.message}` : "was allowed");
  const failsOn = (name, r, hint) => check(name, !!r.error && r.error.code !== DENY && (!hint || r.error.hint === hint),
    r.error ? `${r.error.hint ?? ""} ${r.error.message}` : "was allowed");
  const allowed = (name, r) => { check(name, !r.error, r.error?.message); return r.rows?.[0]; };
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
  const eqn = (name, a, b) => check(name, close(a, b), `${a} ≠ ${b}`);

  const ACC = "00000000-0000-0000-0000-0000000a3c01"; // the Accountant from phase3.test.cjs
  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner])).tenant_id;
  // phase3.test.cjs ends with the Accountant switched off; switch them back on.
  await db.query(`UPDATE public.users SET status = 'active' WHERE id = $1`, [ACC]);

  // ---- 1. Tax settings ----
  check("settings: every business has a row",
    (await one(`SELECT count(*)::int n FROM public.tax_settings WHERE tenant_id IN ($1,$2)`, [tenantA, ID.tenantB])).n === 2);
  denied("settings: a rep cannot change them", await as(ID.repA1, `SELECT public.save_tax_settings('{"vatRate": 5}')`));
  denied("settings: a manager cannot change them", await as(ID.mgrA1, `SELECT public.save_tax_settings('{"vatRate": 5}')`));
  failsOn("settings: bands must go up", await as(ACC,
    `SELECT public.save_tax_settings('{"payeBands": [{"upTo": 500, "rate": 0}, {"upTo": 400, "rate": 10}, {"upTo": null, "rate": 20}]}')`), "payeBands");
  failsOn("settings: the last band has no limit", await as(ACC,
    `SELECT public.save_tax_settings('{"payeBands": [{"upTo": 500, "rate": 0}]}')`), "payeBands");
  const saved = allowed("settings: the Accountant saves them", await as(ACC,
    `SELECT * FROM public.save_tax_settings('{"tin": "12345678-0001", "vatRate": 7.5, "payeState": "Lagos"}')`));
  check("settings: saved", saved?.tin === "12345678-0001" && close(saved?.vat_rate, 7.5));
  const repSees = await as(ID.repA1, `SELECT count(*)::int n FROM public.tax_settings`);
  check("settings: a rep reads nothing", repSees.rows?.[0]?.n === 0, JSON.stringify(repSees));
  const accSees = await as(ACC, `SELECT count(*)::int n FROM public.tax_settings`);
  check("settings: the Accountant reads only their business", accSees.rows?.[0]?.n === 1, JSON.stringify(accSees));
  failsOn("year inputs: no negative amounts", await as(ACC,
    `SELECT public.save_tax_year_inputs(2026, -1, 0, 0, 0, 0, 0, null)`));
  allowed("year inputs: saved", await as(ACC, `SELECT public.save_tax_year_inputs(2026, 5000000, 400000, 0, 0, 0, 0, 'Van')`));

  // ---- 2. Staff pay (NHF per employee, on by default) ----
  const profile = JSON.stringify({ basic: 200000, housing: 100000, transport: 50000, otherAllowances: 50000,
    annualRent: 1200000, tin: "TIN-REP", pensionPfa: "Stanbic IBTC Pension", rsaPin: "PEN100000000001",
    bankName: "Access Bank", accountNumber: "0123456789" });
  denied("pay: a rep cannot set pay", await as(ID.repA1, `SELECT public.save_employee_pay($1, $2::jsonb)`, [ID.repA1, profile]));
  denied("pay: a manager cannot set pay", await as(ID.mgrA1, `SELECT public.save_employee_pay($1, $2::jsonb)`, [ID.repA1, profile]));
  failsOn("pay: basic salary is required", await as(ACC, `SELECT public.save_employee_pay($1, '{"basic": 0}')`, [ID.repA1]), "basic");
  failsOn("pay: account number is 10 digits", await as(ACC,
    `SELECT public.save_employee_pay($1, '{"basic": 1000, "accountNumber": "12"}')`, [ID.repA1]), "accountNumber");
  const pay = allowed("pay: the Accountant sets the rep's pay", await as(ACC,
    `SELECT * FROM public.save_employee_pay($1, $2::jsonb)`, [ID.repA1, profile]));
  check("pay: NHF is on by default", pay?.nhf_enabled === true && pay?.pension_enabled === true);
  allowed("pay: storekeeper without NHF", await as(ACC, `SELECT public.save_employee_pay($1, $2::jsonb)`,
    [ID.skA1, JSON.stringify({ ...JSON.parse(profile), nhfEnabled: false, accountNumber: "" })]));
  allowed("pay: a low earner", await as(ACC, `SELECT public.save_employee_pay($1, '{"basic": 60000}')`, [ID.repA2]));
  failsOn("pay: not another business's staff", await as(ACC, `SELECT public.save_employee_pay($1, '{"basic": 1000}')`, [ID.repB1]));
  const own = await as(ID.repA1, `SELECT user_id FROM public.employee_pay`);
  check("pay: a rep reads only their own pay", own.rows?.length === 1 && own.rows[0].user_id === ID.repA1, JSON.stringify(own));
  const mgr = await as(ID.mgrA1, `SELECT count(*)::int n FROM public.employee_pay`);
  check("pay: a manager reads nobody's pay", mgr.rows?.[0]?.n === 0, JSON.stringify(mgr));

  // ---- 3. Payroll run ----
  const period = (await one(`SELECT date_trunc('month', CURRENT_DATE)::date::text p`)).p;
  denied("run: a rep cannot prepare payroll", await as(ID.repA1, `SELECT public.prepare_payroll_run($1::date, null)`, [period]));
  const run = allowed("run: the Accountant prepares it", await as(ACC, `SELECT * FROM public.prepare_payroll_run($1::date, null)`, [period]));
  check("run: three staff, draft", run?.employees === 3 && run?.status === "draft", JSON.stringify(run));
  const line = (uid) => one(`SELECT * FROM public.payroll_lines WHERE run_id = $1 AND user_id = $2`, [run?.id, uid]);
  // Rep: gross 400,000. Pension 8% × 350,000 = 28,000. NHF 2.5% × 200,000 = 5,000.
  // Rent relief min(20% × 1,200,000, 500,000) = 240,000. Chargeable 4,800,000 − 396,000 − 240,000 = 4,164,000.
  // Tax 0 + 15% × 2,200,000 + 18% × 1,164,000 = 539,520 a year → 44,960 a month. Net 322,040.
  const rep = await line(ID.repA1);
  eqn("PAYE: rep gross", rep.gross, 400000);
  eqn("PAYE: rep pension", rep.pension_employee, 28000);
  eqn("PAYE: rep NHF", rep.nhf, 5000);
  eqn("PAYE: rep rent relief", rep.rent_relief, 240000);
  eqn("PAYE: rep chargeable", rep.annual_chargeable, 4164000);
  eqn("PAYE: rep yearly tax", rep.annual_tax, 539520);
  eqn("PAYE: rep monthly PAYE", rep.paye, 44960);
  eqn("PAYE: rep net pay", rep.net, 322040);
  eqn("PAYE: employer pension 10%", rep.pension_employer, 35000);
  eqn("PAYE: NSITF 1%", rep.nsitf, 4000);
  eqn("PAYE: ITF 1%", rep.itf, 4000);
  // Storekeeper, NHF off: chargeable 4,224,000 → 550,320 a year → 45,860; net 326,140.
  const sk = await line(ID.skA1);
  check("PAYE: NHF off means no NHF", close(sk.nhf, 0) && sk.nhf_enabled === false);
  eqn("PAYE: storekeeper monthly PAYE", sk.paye, 45860);
  eqn("PAYE: storekeeper net pay", sk.net, 326140);
  // Minimum wage or less: no PAYE. 60,000 − 4,800 pension − 1,500 NHF = 53,700.
  const low = await line(ID.repA2);
  eqn("PAYE: minimum wage earner pays none", low.paye, 0);
  eqn("PAYE: minimum wage earner net", low.net, 53700);
  eqn("run: totals add up", run?.net, 322040 + 326140 + 53700);

  const again = allowed("run: preparing again works it out again", await as(ACC, `SELECT * FROM public.prepare_payroll_run($1::date, null)`, [period]));
  check("run: still one run, no duplicate lines", again?.id === run?.id &&
    (await one(`SELECT count(*)::int n FROM public.payroll_lines WHERE run_id = $1`, [run?.id])).n === 3);
  const before = await as(ID.repA1, `SELECT count(*)::int n FROM public.payroll_lines`);
  check("payslip: hidden before it is paid", before.rows?.[0]?.n === 0, JSON.stringify(before));

  denied("approve: the Accountant cannot approve", await as(ACC, `SELECT public.approve_payroll_run($1)`, [run?.id]));
  failsOn("pay: not before approval", await as(ACC, `SELECT public.mark_payroll_paid($1, CURRENT_DATE, 'BATCH-1')`, [run?.id]));
  allowed("submit: the Accountant submits it", await as(ACC, `SELECT public.submit_payroll_run($1)`, [run?.id]));
  check("submit: the Owner is asked",
    (await one(`SELECT count(*)::int n FROM public.notifications WHERE recipient_id = $1 AND type = 'payroll_submitted'`, [ID.owner])).n === 1);
  denied("approve: a manager cannot approve", await as(ID.mgrA1, `SELECT public.approve_payroll_run($1)`, [run?.id]));
  allowed("approve: the Owner approves", await as(ID.owner, `SELECT public.approve_payroll_run($1)`, [run?.id]));
  check("approve: the Accountant is told",
    (await one(`SELECT count(*)::int n FROM public.notifications WHERE recipient_id = $1 AND type = 'payroll_approved'`, [ACC])).n === 1);
  failsOn("pay: not a future date", await as(ACC, `SELECT public.mark_payroll_paid($1, CURRENT_DATE + 3, 'BATCH-1')`, [run?.id]), "paymentDate");
  allowed("pay: the Accountant marks it paid", await as(ACC, `SELECT public.mark_payroll_paid($1, CURRENT_DATE, 'BATCH-1')`, [run?.id]));
  check("payslip: each employee is told",
    (await one(`SELECT count(*)::int n FROM public.notifications WHERE type = 'payslip_ready' AND entity_id = $1`, [run?.id])).n === 3);
  const mine = await as(ID.repA1, `SELECT user_id, net FROM public.payroll_lines`);
  check("payslip: the rep reads only their own", mine.rows?.length === 1 && mine.rows[0].user_id === ID.repA1, JSON.stringify(mine));
  const runSeen = await as(ID.repA1, `SELECT count(*)::int n FROM public.payroll_runs`);
  check("payslip: the rep reads the paid run", runSeen.rows?.[0]?.n === 1, JSON.stringify(runSeen));
  failsOn("run: a paid month cannot be prepared again", await as(ACC, `SELECT public.prepare_payroll_run($1::date, null)`, [period]), "period");
  denied("void: the Accountant cannot void a paid run", await as(ACC, `SELECT public.void_payroll_run($1, 'Wrong rates')`, [run?.id]));
  failsOn("void: needs a reason", await as(ID.owner, `SELECT public.void_payroll_run($1, '')`, [run?.id]), "reason");
  allowed("void: the Owner voids it with a reason", await as(ID.owner, `SELECT public.void_payroll_run($1, 'Wrong rates')`, [run?.id]));
  const redo = allowed("run: after voiding, the month can be prepared again",
    await as(ACC, `SELECT * FROM public.prepare_payroll_run($1::date, null)`, [period]));
  check("run: the voided run is kept", redo?.id !== run?.id &&
    (await one(`SELECT status FROM public.payroll_runs WHERE id = $1`, [run?.id])).status === "voided");
  check("audit: salaries stay out of the audit log",
    !(await db.query(`SELECT metadata::text m FROM public.activities WHERE action = 'Staff pay updated'`)).rows.some((r) => r.m.includes("200000")));

  // ---- 4. Expense tax ----
  const exp = await one(
    `INSERT INTO public.expenses (id, tenant_id, branch_id, owner_id, category, amount, expense_date, description)
     VALUES ('EXP-TAX-1', $1, $2, $3, 'logistics', 107500, CURRENT_DATE, 'Haulage') RETURNING id`, [tenantA, ID.brA1, ID.owner]);
  denied("expense tax: a manager cannot classify", await as(ID.mgrA1,
    `SELECT public.classify_expense_tax($1, 7500, 5, 'Haulers Ltd', null, true)`, [exp.id]));
  failsOn("expense tax: VAT below the amount", await as(ACC,
    `SELECT public.classify_expense_tax($1, 107500, 0, null, null, true)`, [exp.id]), "vatAmount");
  failsOn("expense tax: WHT needs a payee", await as(ACC,
    `SELECT public.classify_expense_tax($1, 7500, 5, '', null, true)`, [exp.id]), "payeeName");
  const tax = allowed("expense tax: classified", await as(ACC,
    `SELECT * FROM public.classify_expense_tax($1, 7500, 5, 'Haulers Ltd', '998877-0001', true)`, [exp.id]));
  eqn("expense tax: WHT is 5% of the amount before VAT", tax?.wht_amount, 5000);

  // ---- 5. Unallocated transfers ----
  const cust = await one(`SELECT id FROM public.customers WHERE tenant_id = $1 ORDER BY created_at LIMIT 1`, [tenantA]);
  const bal = async () => Number((await one(`SELECT public.get_customer_balance($1) b`, [cust.id])).b);
  denied("unallocated: a rep cannot record one", await as(ID.repA1,
    `SELECT public.record_unallocated_transfer(5000, CURRENT_DATE, 'A. Buyer', 'NIP-1', null, null)`));
  failsOn("unallocated: needs a reference", await as(ACC,
    `SELECT public.record_unallocated_transfer(5000, CURRENT_DATE, 'A. Buyer', '', null, null)`), "reference");
  const ut = allowed("unallocated: recorded", await as(ACC,
    `SELECT * FROM public.record_unallocated_transfer(5000, CURRENT_DATE, 'A. Buyer', 'NIP-1', null, null)`));
  const b0 = await bal();
  allowed("unallocated: matched to a customer", await as(ACC, `SELECT public.match_unallocated_transfer($1, $2)`, [ut?.id, cust.id]));
  eqn("unallocated: the customer's debt goes down", await bal(), b0 - 5000);
  const matched = await one(`SELECT status, payment_id FROM public.unallocated_transfers WHERE id = $1`, [ut?.id]);
  check("unallocated: marked matched with its payment", matched.status === "matched" && !!matched.payment_id);
  failsOn("unallocated: not matched twice", await as(ACC, `SELECT public.match_unallocated_transfer($1, $2)`, [ut?.id, cust.id]));
  const ut2 = allowed("unallocated: another one", await as(ACC,
    `SELECT * FROM public.record_unallocated_transfer(900, CURRENT_DATE, null, 'NIP-2', null, null)`));
  failsOn("unallocated: void needs a reason", await as(ACC, `SELECT public.void_unallocated_transfer($1, '')`, [ut2?.id]), "reason");
  allowed("unallocated: voided", await as(ACC, `SELECT public.void_unallocated_transfer($1, 'Bank reversed it')`, [ut2?.id]));

  // ---- 6. Product costs for cost of sales ----
  const costs = await as(ACC, `SELECT count(*)::int n FROM public.get_product_costs()`);
  check("costs: the Accountant reads cost prices", !costs.error && costs.rows[0].n > 0, JSON.stringify(costs));
  denied("costs: a manager still cannot", await as(ID.mgrA1, `SELECT * FROM public.get_product_costs()`));
  denied("costs: a rep still cannot", await as(ID.repA1, `SELECT * FROM public.get_product_costs()`));

  // ---- 7. Bulk confirm ----
  const waiting = async (amount) => (await one(
    `INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference, received_by,
                                           payment_date, status, submitted_at)
     VALUES ($1, $2, $3, $4, $5, 'transfer', 'BULK', $6, CURRENT_DATE, 'submitted', now()) RETURNING id`,
    [tenantA, cust.id, ID.brA1, ID.mgrA1, amount, ID.skA1])).id;
  const p1 = await waiting(1000);
  const p2 = await waiting(2000);
  denied("bulk: a rep cannot confirm", await as(ID.repA1, `SELECT public.confirm_money_batch($1, null, null)`, [[p1, p2]]));
  const confirmedP1 = await one(`SELECT id FROM public.customer_payments WHERE status = 'confirmed' AND tenant_id = $1 LIMIT 1`, [tenantA]);
  failsOn("bulk: one bad item stops the whole batch", await as(ACC,
    `SELECT public.confirm_money_batch($1, null, null)`, [[p1, confirmedP1.id]]));
  check("bulk: nothing was confirmed", (await one(`SELECT status FROM public.customer_payments WHERE id = $1`, [p1])).status === "submitted");
  const b1 = await bal();
  const bulk = allowed("bulk: the Accountant confirms two at once", await as(ACC, `SELECT public.confirm_money_batch($1, null, null) r`, [[p1, p2]]));
  check("bulk: count and total", bulk?.r?.count === 2 && close(bulk?.r?.total, 3000), JSON.stringify(bulk));
  eqn("bulk: the debt goes down by both", await bal(), b1 - 3000);

  console.log(`Tax and payroll tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  taxPayroll.result = { passed, failed: failures.length };
};
