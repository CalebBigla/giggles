// Giggles ERP rules: customer channel, team invites, visits, storekeeper sales and
// payments, report scope. Runs after the RPC tests and uses their fixture.
module.exports = async function giggles(db, { ID, tenantA }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => { if (cond) passed++; else failures.push(`${name}${detail ? " — " + detail : ""}`); };
  async function as(userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE authenticated`);
        await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (e) { return { error: { message: e.message, code: e.code, hint: e.hint } }; }
  }
  const ok = (name, r) => { check(name, !r.error, r.error && `${r.error.code} ${r.error.message}`); return r.rows?.[0]; };
  const err = (name, r, { code, hint } = {}) => check(name, !!r.error && (!code || r.error.code === code) && (!hint || r.error.hint === hint),
    r.error ? `${r.error.code} [${r.error.hint}] ${r.error.message}` : "expected an error");
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const DENY = { code: "42501" };
  await db.exec(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created;`);

  // Channel
  const mt = ok("channel: rep adds a modern-trade customer", await as(ID.repA1,
    `SELECT * FROM public.create_customer('Sahad Stores','Ada','08030000001',null,'Lagos','modern_trade')`));
  check("channel: saved", mt?.channel === "modern_trade");
  err("channel: required", await as(ID.repA1,
    `SELECT * FROM public.create_customer('No Channel','A','08030000002',null,'L','')`), { hint: "channel" });
  const wh = ok("channel: storekeeper adds a warehouse customer", await as(ID.skA1,
    `SELECT * FROM public.create_customer('Balogun Shop','B','08030000003',null,'Lagos','general_trade')`));
  check("storekeeper customer has no rep", wh && wh.assigned_rep_id === null);
  err("channel: manager cannot add customers", await as(ID.mgrA1,
    `SELECT * FROM public.create_customer('X','B','08030000004',null,'L','general_trade')`), DENY);
  ok("channel: storekeeper edits own warehouse customer", await as(ID.skA1,
    `SELECT * FROM public.update_customer($1,'Balogun Shop','B','08030000003',null,'Lagos','modern_trade')`, [wh.id]));
  err("channel: storekeeper cannot edit a rep's customer", await as(ID.skA1,
    `SELECT * FROM public.update_customer($1,'Sahad','A','08030000001',null,'L','general_trade')`, [mt.id]), DENY);

  // Categories
  err("category: non-Giggles category refused", await as(ID.owner,
    `SELECT public.create_product('Rice','rice-x','Food','Bag',1,1,1,null)`), { hint: "category" });
  const dia = ok("category: Giggles category accepted", await as(ID.owner,
    `SELECT * FROM public.create_product('Giggles Medium 40','gig-m40','Medium','Pack',5000,3500,5,null)`));

  // Invites
  const inv = ok("invite: owner invites a storekeeper", await as(ID.owner,
    `SELECT public.create_team_invite('Kemi','Store','kemi@a.test','0803','storekeeper',null) r`))?.r;
  err("invite: manager cannot invite a manager", await as(ID.mgrA1,
    `SELECT public.create_team_invite('M','M','m2@a.test',null,'manager',null)`), DENY);
  err("invite: rep cannot invite", await as(ID.repA1,
    `SELECT public.create_team_invite('M','M','m3@a.test',null,'sales_rep',null)`), DENY);
  const badSignup = await db.query(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ('kemi@a.test', $1) RETURNING id`,
    [JSON.stringify({ team_invite_id: inv.id, team_invite_token_hash: "wrong" })]).catch((e) => ({ error: e }));
  check("invite: wrong token refused", !!badSignup.error);
  const good = await db.query(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ('kemi@a.test', $1) RETURNING id`,
    [JSON.stringify({ team_invite_id: inv.id, team_invite_token_hash: inv.tokenHash })]);
  const prof = await one(`SELECT role, status FROM public.users WHERE id=$1`, [good.rows[0].id]);
  check("invite: account active with invited role", prof?.role === "storekeeper" && prof?.status === "active", JSON.stringify(prof));
  const reuse = await db.query(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ('kemi@a.test', $1)`,
    [JSON.stringify({ team_invite_id: inv.id, team_invite_token_hash: inv.tokenHash })]).catch((e) => ({ error: e }));
  check("invite: cannot be reused", !!reuse.error);
  const plain = await db.query(`INSERT INTO auth.users (email) VALUES ('stranger@x.test')`).catch((e) => ({ error: e }));
  check("signup without invite still closed", !!plain.error);

  // Visits
  const v = ok("visit: rep checks in at own customer", await as(ID.repA1,
    `SELECT * FROM public.check_in_visit($1,6.5,3.3,10,null,null)`, [mt.id]));
  err("visit: second open visit refused", await as(ID.repA1, `SELECT * FROM public.check_in_visit($1,6.5,3.3,10,null,null)`, [mt.id]));
  err("visit: storekeeper cannot check in", await as(ID.skA1, `SELECT * FROM public.check_in_visit($1,0,0,0,null,null)`, [wh.id]), DENY);
  err("visit: other rep cannot check out", await as(ID.repA2,
    `SELECT * FROM public.check_out_visit($1,0,0,'no_order',null,null,null)`, [v.id]), DENY);
  const out = ok("visit: rep checks out with outcome", await as(ID.repA1,
    `SELECT * FROM public.check_out_visit($1,6.5,3.3,'order_taken','ok',null,null)`, [v.id]));
  check("visit: outcome stored", out?.outcome === "order_taken" && out?.check_out_at);
  const mgrSees = await as(ID.mgrA1, `SELECT count(*)::int n FROM public.customer_visits WHERE note IS DISTINCT FROM 'test setup'`);
  check("visit: manager sees visits", mgrSees.rows?.[0]?.n === 1);
  const otherRep = await as(ID.repA2, `SELECT count(*)::int n FROM public.customer_visits WHERE note IS DISTINCT FROM 'test setup'`);
  check("visit: other rep sees none", otherRep.rows?.[0]?.n === 0);

  // Storekeeper warehouse sale and payment
  ok("setup: stock", await as(ID.owner, `SELECT public.add_stock($1,$2,50,null,null,'2028-01-01',false,null,null)`, [ID.brA1, dia.id]));
  const before = (await one(`SELECT quantity_on_hand q FROM public.inventory_records WHERE branch_id=$1 AND product_id=$2`, [ID.brA1, dia.id])).q;
  const items = JSON.stringify([{ product_id: dia.id, quantity: 4 }]);
  const key = "00000000-0000-0000-0000-00000000aa01";
  const sale = await as(ID.skA1, `SELECT * FROM public.record_warehouse_sale(CURRENT_DATE,$1,null,null,$2::jsonb,$3)`, [wh.id, items, key]);
  check("warehouse sale: storekeeper records", !sale.error, sale.error?.message);
  check("warehouse sale: storekeeper is the seller", sale.rows?.[0]?.sales_rep_id === ID.skA1);
  await as(ID.skA1, `SELECT * FROM public.record_warehouse_sale(CURRENT_DATE,$1,null,null,$2::jsonb,$3)`, [wh.id, items, key]);
  const after = (await one(`SELECT quantity_on_hand q FROM public.inventory_records WHERE branch_id=$1 AND product_id=$2`, [ID.brA1, dia.id])).q;
  check("warehouse sale: stock down once (retry replayed)", before - after === 4, `${before} -> ${after}`);
  err("warehouse sale: rep refused", await as(ID.repA1, `SELECT * FROM public.record_warehouse_sale(CURRENT_DATE,null,'W',null,$1::jsonb,null)`, [items]), DENY);
  const direct = await as(ID.skA1, `INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, quantity, unit_price, sale_date, walk_in_name, status)
     VALUES ($1,'SAL-sk-direct',$2,$3,$4,1,5000,CURRENT_DATE,'W','completed')`, [tenantA, ID.brA1, ID.skA1, dia.id]);
  check("warehouse sale: direct insert still refused", !!direct.error);
  const pay = ok("warehouse payment: storekeeper records", await as(ID.skA1,
    `SELECT * FROM public.record_warehouse_payment($1,20000,'cash',null,CURRENT_DATE,null,null)`, [wh.id]));
  check("warehouse payment: waits for confirmation", pay?.status === "submitted");
  err("warehouse payment: manager can no longer confirm cash", await as(ID.mgrA1, `SELECT * FROM public.confirm_customer_payment($1)`, [pay.id]), DENY);
  ok("warehouse payment: owner confirms cash", await as(ID.owner, `SELECT * FROM public.confirm_customer_payment($1)`, [pay.id]));

  // Reports
  const rep = ok("sales report: owner", await as(ID.owner, `SELECT public.get_sales_report(CURRENT_DATE - 1, CURRENT_DATE, null, 'Medium', null) r`))?.r;
  check("sales report: category filter totals", Number(rep?.total) === 20000, JSON.stringify(rep));
  check("sales report: by person includes storekeeper", rep?.byPerson?.some((p) => p.role === "storekeeper"));
  const ch = ok("sales report: channel filter", await as(ID.owner, `SELECT public.get_sales_report(CURRENT_DATE - 1, CURRENT_DATE, null, null, 'general_trade') r`))?.r;
  check("sales report: modern-trade sale excluded from general trade", !ch?.byChannel?.some((c) => c.channel === "modern_trade"));
  const prodRep = ok("product report: owner", await as(ID.owner, `SELECT public.get_product_report(CURRENT_DATE - 1, CURRENT_DATE, $1, null, null) r`, [dia.id]))?.r;
  check("product report: units sold and stock", prodRep?.[0]?.unitsSold === 4 && prodRep?.[0]?.stockIn === 50, JSON.stringify(prodRep));
  err("reports: rep refused", await as(ID.repA1, `SELECT public.get_sales_report(CURRENT_DATE, CURRENT_DATE, null, null, null)`), DENY);

  console.log(`\nGiggles tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
