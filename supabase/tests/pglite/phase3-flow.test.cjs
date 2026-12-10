// Phase 3 flow checks (migration 0066), agreed with Caleb on 10 Dec 2026:
// visit → order inside the visit → storekeeper fulfils (on the way) → rep taps
// Delivered (supplied: debt starts) → rep collects cash (with the rep) → rep remits
// it → the Accountant (here the Owner) confirms. Reps never record transfers.
module.exports = async function phase3Flow(db, { ID }) {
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

  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner])).tenant_id;
  const stock = await one(
    `SELECT p.id, p.unit_price FROM public.products p JOIN public.inventory_records i ON i.product_id = p.id
      WHERE p.tenant_id = $1 AND i.branch_id = $2 AND p.status = 'active' AND p.product_type <> 'promo'
        AND i.quantity_on_hand - i.quantity_reserved >= 10
      ORDER BY p.created_at LIMIT 1`, [tenantA, ID.brA1]);
  if (!stock) throw new Error("phase3-flow: no product with stock at branch A1");
  const cust = allowed("setup: a new customer for rep A1",
    await as(ID.repA1, `SELECT * FROM public.create_customer('Flow Stores','Ada','0805 777 0300',null,'Yaba')`));
  const items = JSON.stringify([{ product_id: stock.id, quantity: 2 }]);
  const balance = async () => Number((await one(`SELECT public.get_customer_balance($1) b`, [cust.id])).b);
  // No open visit for rep A1 from earlier suites.
  await db.query(`UPDATE public.customer_visits SET check_out_at = now() WHERE rep_id = $1 AND check_out_at IS NULL`, [ID.repA1]);

  // ---- 1. An order is raised inside a visit ----
  failsOn("order: refused without a visit", await as(ID.repA1,
    `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [cust.id, items]), "customerId");
  const visit = allowed("visit: the rep checks in", await as(ID.repA1,
    `SELECT * FROM public.check_in_visit($1,null,null,null,now(),gen_random_uuid())`, [cust.id]));
  const order = allowed("order: raised inside the visit", await as(ID.repA1,
    `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [cust.id, items]));
  check("order: linked to the visit", order?.visit_id === visit?.id, JSON.stringify({ order: order?.visit_id, visit: visit?.id }));
  allowed("visit: the rep checks out", await as(ID.repA1,
    `SELECT * FROM public.check_out_visit($1,null,null,'order_taken',null,now(),gen_random_uuid())`, [visit?.id]));
  failsOn("order: refused after checking out", await as(ID.repA1,
    `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [cust.id, items]), "customerId");

  // ---- 2. Fulfilled goods are on the way; the debt starts at delivery ----
  const before = await balance();
  allowed("fulfil: the storekeeper fulfils", await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [order?.id]));
  check("fulfil: not yet owed", close(await balance(), before), String(await balance()));
  denied("deliver: another rep cannot", await as(ID.repA2, `SELECT public.acknowledge_customer_order($1)`, [order?.id]));
  allowed("deliver: the rep taps Delivered", await as(ID.repA1, `SELECT public.acknowledge_customer_order($1)`, [order?.id]));
  const value = Number(stock.unit_price) * 2;
  check("deliver: now owed", close(await balance(), before + value), `${before} → ${await balance()}`);

  // ---- 3. Cash: with the rep → remitted → confirmed ----
  failsOn("cash: a rep cannot record a transfer", await as(ID.repA1,
    `SELECT public.record_customer_payment($1,100,'transfer','TRX-77',CURRENT_DATE,null,null,null)`, [cust.id]), "method");
  const cash = allowed("cash: the rep records cash collected", await as(ID.repA1,
    `SELECT * FROM public.record_customer_payment($1,$2,'cash',null,CURRENT_DATE,null,null,null)`, [cust.id, value]));
  check("cash: with the rep, the debt is unchanged", cash?.status === "collected" && close(await balance(), before + value));
  failsOn("cash: the Owner cannot confirm it before it is remitted",
    await as(ID.owner, `SELECT public.confirm_customer_payment($1)`, [cash?.id]));
  failsOn("remit: another rep cannot remit it", await as(ID.repA2, `SELECT public.remit_cash_to_accountant($1,null)`, [[cash?.id]]));
  check("remit: still with the rep", (await one(`SELECT status FROM public.customer_payments WHERE id=$1`, [cash?.id])).status === "collected");
  const remit = allowed("remit: the rep remits it", await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null) r`, [[cash?.id]]));
  check("remit: one payment, full amount", remit?.r?.count === 1 && close(remit?.r?.total, value), JSON.stringify(remit));
  failsOn("remit: not twice", await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[cash?.id]]));
  check("remit: the debt is still unchanged", close(await balance(), before + value));
  allowed("confirm: the Owner confirms it", await as(ID.owner, `SELECT public.confirm_customer_payment($1)`, [cash?.id]));
  check("confirm: the debt is settled", close(await balance(), before), String(await balance()));
  check("audit: delivered and remitted are on record",
    (await one(`SELECT count(*)::int n FROM public.activities WHERE action IN ('Order delivered','Cash remitted to the accountant','Cash collected') AND tenant_id=$1`, [tenantA])).n >= 3);

  console.log(`Phase 3 flow tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  phase3Flow.result = { passed, failed: failures.length };
};
