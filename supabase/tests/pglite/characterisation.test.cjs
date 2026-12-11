// Characterisation tests (Phase 0 safety net). They lock in TODAY's figures for sales,
// payments, the customer ledger, stock and rep cash, from one fixed business story, so
// later phases can prove they did not change them by accident. When a phase changes one
// of these figures on purpose (e.g. the Phase 4 ledger fix), update the expected value
// here in the same PR and say why. Uses its own rep, customer and products so the
// figures do not depend on the other suites. See docs/LEDGER_FINDINGS.md.
module.exports = async function characterisation(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => {
    if (cond) passed++;
    else failures.push(`${name}${detail ? " — " + detail : ""}`);
  };
  const eq = (name, got, want) =>
    check(name, Number(got) === Number(want), `got ${got}, want ${want}`);
  async function asPlain(userId, sql, params = []) {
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
  const as = require("./visit-helper.cjs").withVisit(db, asPlain);
  const ok = (name, r) => {
    check(name, !r.error, r.error && `${r.error.code} ${r.error.message}`);
    return r.rows?.[0];
  };
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];

  // ---- fixture: one more rep in branch A1 (Ikeja; manager mgrA1, storekeeper skA1) ----
  const REP = "00000000-0000-0000-0000-000000000901";
  const tenant = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner]))
    .tenant_id;
  const trig = (await one(`SELECT tgenabled FROM pg_trigger WHERE tgname = 'on_auth_user_created'`))
    .tgenabled;
  await db.exec(`ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created;
    INSERT INTO auth.users (id, email) VALUES ('${REP}', 'char.rep@a.test');
    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, role, status, branch_id, manager_id)
    VALUES ('${REP}', '${tenant}', 'Chika', 'Rep', 'char.rep@a.test', 'sales_rep', 'active', '${ID.brA1}', '${ID.mgrA1}');`);
  if (trig !== "D") await db.exec(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created;`);
  const today = (await one(`SELECT app_private.today($1)::text d`, [tenant])).d;
  const period = today.slice(0, 7);

  // ---- the story ----
  const p1 = ok(
    "owner adds product P1 (₦10,000)",
    await as(
      ID.owner,
      `SELECT * FROM public.create_product('Char Jumbo M','CHAR-M','Medium','pack',10000,7800,5,null)`,
    ),
  );
  const p2 = ok(
    "owner adds product P2 (₦2,500)",
    await as(
      ID.owner,
      `SELECT * FROM public.create_product('Char Wipes','CHAR-W','Wipes','pack',2500,1750,5,null)`,
    ),
  );
  ok(
    "owner adds 100 × P1 (applied at once)",
    await as(
      ID.owner,
      `SELECT public.add_stock($1,$2,100,'Opening',null,'2028-01-31',false,null,null)`,
      [ID.brA1, p1.id],
    ),
  );
  ok(
    "owner adds 200 × P2 (applied at once)",
    await as(
      ID.owner,
      `SELECT public.add_stock($1,$2,200,'Opening',null,'2028-01-31',false,null,null)`,
      [ID.brA1, p2.id],
    ),
  );
  const c = ok(
    "rep adds customer C (general trade)",
    await as(
      REP,
      `SELECT * FROM public.create_customer('Char Baby Shop','Ada','08039990001',null,'Oshodi','general_trade')`,
    ),
  );

  const items = (lines) =>
    JSON.stringify(lines.map(([p, q]) => ({ product_id: p.id, quantity: q })));
  const o1 = ok(
    "rep raises order O1: 5 × P1, 10 × P2",
    await as(REP, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      c.id,
      items([
        [p1, 5],
        [p2, 10],
      ]),
    ]),
  );
  const pendingStock = await one(
    `SELECT quantity_on_hand oh, quantity_reserved r FROM public.inventory_records WHERE branch_id=$1 AND product_id=$2`,
    [ID.brA1, p1.id],
  );
  eq("O1 waiting: P1 still 100 on hand", pendingStock.oh, 100);
  eq("O1 waiting: 5 × P1 reserved", pendingStock.r, 5);
  eq(
    "O1 waiting: lines are 'pending', not sales",
    (
      await one(`SELECT count(*) n FROM public.sales WHERE order_id=$1 AND status='pending'`, [
        o1.id,
      ])
    ).n,
    2,
  );
  eq(
    "O1 waiting: customer has no completed sales yet",
    (
      await one(`SELECT count(*) n FROM public.sales WHERE customer_id=$1 AND status='completed'`, [
        c.id,
      ])
    ).n,
    0,
  );

  ok(
    "storekeeper fulfils O1",
    await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [o1.id]),
  );
  const o2 = ok(
    "rep raises order O2: 3 × P1",
    await as(REP, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      c.id,
      items([[p1, 3]]),
    ]),
  );
  ok(
    "storekeeper fulfils O2",
    await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [o2.id]),
  );
  ok(
    "rep acknowledges O1 (O2 stays unacknowledged)",
    await as(REP, `SELECT * FROM public.acknowledge_customer_order($1)`, [o1.id]),
  );
  const o2line = await one(`SELECT id FROM public.sales WHERE order_id=$1`, [o2.id]);
  ok(
    "manager lowers O2's P1 price to ₦9,000",
    await as(ID.mgrA1, `SELECT * FROM public.change_order_prices($1,$2::jsonb,'Bulk buyer')`, [
      o2.id,
      JSON.stringify([{ sale_id: o2line.id, unit_price: 9000 }]),
    ]),
  );
  const o3 = ok(
    "rep raises order O3: 4 × P2",
    await as(REP, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      c.id,
      items([[p2, 4]]),
    ]),
  );
  ok(
    "owner cancels O3 before fulfilment",
    await as(ID.owner, `SELECT * FROM public.cancel_customer_order($1,'Customer changed mind')`, [
      o3.id,
    ]),
  );
  ok(
    "storekeeper sells 2 × P2 at the counter to the rep's customer C",
    await as(
      ID.skA1,
      `SELECT * FROM public.record_warehouse_sale($1::date,$2,null,null,$3::jsonb,null)`,
      [today, c.id, items([[p2, 2]])],
    ),
  );
  const collected = ok(
    "rep records ₦50,000 cash from C (Phase 3c: waits for the Accountant)",
    await as(
      REP,
      `SELECT * FROM public.record_customer_payment($1,50000,'cash',null,$2::date,$3,null,null)`,
      [c.id, today, o1.id],
    ),
  );
  ok(
    "storekeeper records ₦5,000 transfer from C (waits for approval)",
    await as(
      ID.skA1,
      `SELECT * FROM public.record_warehouse_payment($1,5000,'transfer','TRF1',$2::date,null,null)`,
      [c.id, today],
    ),
  );
  // Old: the rep then paid ₦20,000 in, leaving ₦30,000 with the rep. New (Phase 3c): a
  // collection is not handed in separately; the Accountant (here the Owner) confirms it.
  const early = await as(REP, `SELECT * FROM public.submit_payment($1::date,20000,0,null,null,null)`, [today]);
  check("rep cannot hand in a collection still waiting for confirmation", !!early.error, "was allowed");
  // Phase 3 flow (0066): the cash stays with the rep until they remit it.
  check("rep's ₦50,000 is with the rep (0066)", collected.status === "collected", collected.status);
  ok(
    "rep remits the ₦50,000 to the accountant (0066)",
    await as(REP, `SELECT public.remit_cash_to_accountant($1,null)`, [[collected.id]]),
  );
  ok(
    "owner confirms the ₦50,000 collection",
    await as(ID.owner, `SELECT * FROM public.confirm_customer_payment($1)`, [collected.id]),
  );

  // ---- sales ----
  const sold = await one(
    `SELECT COALESCE(SUM(line_total),0) v, count(*) n FROM public.sales WHERE customer_id=$1 AND status='completed'`,
    [c.id],
  );
  eq("sales: customer C completed value (50,000 + 25,000 + 27,000 + 5,000)", sold.v, 107000);
  eq("sales: customer C completed lines", sold.n, 4);
  eq(
    "sales: cancelled O3 line is voided",
    (
      await one(`SELECT count(*) n FROM public.sales WHERE order_id=$1 AND status='voided'`, [
        o3.id,
      ])
    ).n,
    1,
  );
  eq(
    "sales: rep's completed sales (orders only)",
    (
      await one(
        `SELECT SUM(line_total) v FROM public.sales WHERE sales_rep_id=$1 AND status='completed'`,
        [REP],
      )
    ).v,
    102000,
  );
  eq(
    "sales: counter sale to the rep's customer is credited to the storekeeper (finding F2)",
    (
      await one(
        `SELECT SUM(line_total) v FROM public.sales WHERE sales_rep_id=$1 AND customer_id=$2 AND status='completed'`,
        [ID.skA1, c.id],
      )
    ).v,
    5000,
  );
  eq(
    "sales: unacknowledged O2 already counts as a sale (finding F3)",
    (
      await one(
        `SELECT SUM(line_total) v FROM public.sales WHERE order_id=$1 AND status='completed'`,
        [o2.id],
      )
    ).v,
    27000,
  );
  eq(
    "sales: rep_total_sales counts walk-ins only, so 0 for this rep (finding F5)",
    (await one(`SELECT app_private.rep_total_sales($1,$2,$3) v`, [tenant, REP, period])).v,
    0,
  );

  // ---- report RPCs (owner; this story's products only) ----
  const rep = (
    await as(ID.owner, `SELECT public.get_sales_report($1::date,$1::date,$2,null,null) r`, [
      today,
      p1.id,
    ])
  ).rows?.[0]?.r;
  // Changed on purpose (0069, finding F3 fixed): O2 is on the way, not delivered, so the
  // report's supplied figure leaves it out. Was 77,000 / 8 units.
  eq("report: P1 supplied value today (50,000; O2's 27,000 is still on the way)", rep?.total, 50000);
  eq("report: P1 units today (was 8)", rep?.units, 5);
  const rep2 = (
    await as(ID.owner, `SELECT public.get_sales_report($1::date,$1::date,$2,null,null) r`, [
      today,
      p2.id,
    ])
  ).rows?.[0]?.r;
  eq("report: P2 sales value today (25,000 + 5,000)", rep2?.total, 30000);
  const people = Object.fromEntries((rep2?.byPerson ?? []).map((p) => [p.userId, Number(p.value)]));
  eq("report: P2 by person, rep", people[REP], 25000);
  eq("report: P2 by person, storekeeper", people[ID.skA1], 5000);
  const prod = (
    await as(ID.owner, `SELECT public.get_product_report($1::date,$1::date,$2,null,null) r`, [
      today,
      p1.id,
    ])
  ).rows?.[0]?.r?.[0];
  eq("product report: P1 units sold", prod?.unitsSold, 8);
  eq("product report: P1 value sold", prod?.valueSold, 77000);
  eq("product report: P1 on hand", prod?.onHand, 92);
  eq("product report: P1 stock in", prod?.stockIn, 100);
  eq("product report: P1 stock out", prod?.stockOut, 8);

  // ---- customer ledger and payments ----
  const pay = await one(
    `SELECT
      COALESCE(SUM(amount) FILTER (WHERE status='confirmed'),0) confirmed,
      COALESCE(SUM(amount) FILTER (WHERE status<>'declined'),0) not_declined,
      COALESCE(SUM(amount) FILTER (WHERE status='submitted'),0) waiting
    FROM public.customer_payments WHERE customer_id=$1`,
    [c.id],
  );
  eq("payments: confirmed (rep cash, once the Owner confirmed it)", pay.confirmed, 50000);
  eq("payments: warehouse transfer still waiting", pay.waiting, 5000);
  // Two balance rules in the app today (finding F1). Customer page: debits − confirmed payments.
  eq(
    "ledger: customer page balance owed (107,000 − 50,000)",
    Number(sold.v) - Number(pay.confirmed),
    57000,
  );
  // Dashboards (customerBalances): debits − payments not declined.
  eq(
    "ledger: dashboard balance owed (107,000 − 55,000)",
    Number(sold.v) - Number(pay.not_declined),
    52000,
  );

  // ---- rep cash ----
  // Old: collected 50,000, paid in 20,000, 30,000 still with the rep. New (Phase 3c): the
  // collection was confirmed by the Owner, so nothing is left for a hand-in.
  eq(
    "rep cash: collected under the old flow (Phase 3c: none)",
    (await one(`SELECT app_private.rep_collected($1,$2) v`, [tenant, REP])).v,
    0,
  );
  eq(
    "rep cash: paid in",
    (await one(`SELECT app_private.rep_paid_in($1,$2) v`, [tenant, REP])).v,
    0,
  );
  eq(
    "rep cash: still to hand in",
    (await one(`SELECT app_private.rep_balance($1,$2) v`, [tenant, REP])).v,
    0,
  );

  // ---- stock ----
  const st = async (p) =>
    one(
      `SELECT quantity_on_hand oh, quantity_reserved r FROM public.inventory_records WHERE branch_id=$1 AND product_id=$2`,
      [ID.brA1, p.id],
    );
  const s1 = await st(p1),
    s2 = await st(p2);
  eq("stock: P1 on hand (100 − 5 − 3)", s1.oh, 92);
  eq("stock: P1 reserved", s1.r, 0);
  eq("stock: P2 on hand (200 − 10 − 2; O3 cancelled)", s2.oh, 188);
  eq("stock: P2 reserved after O3 cancelled", s2.r, 0);
  const mv = await one(
    `SELECT COALESCE(SUM(quantity) FILTER (WHERE type='sale'),0) sale, COALESCE(SUM(quantity) FILTER (WHERE type='stock_added'),0) added
    FROM public.inventory_movements WHERE product_id=$1`,
    [p2.id],
  );
  eq("stock: P2 movements, added", mv.added, 200);
  eq("stock: P2 movements, sold", mv.sale, -12);

  // ---- targets ----
  ok(
    "owner sets the rep's target this month (₦200,000)",
    await as(ID.owner, `SELECT * FROM public.create_target($1,$2,200000)`, [REP, period]),
  );
  eq(
    "target: stored amount",
    (await one(`SELECT amount FROM public.targets WHERE user_id=$1 AND month=$2`, [REP, period]))
      .amount,
    200000,
  );

  console.log(`\nCharacterisation tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
