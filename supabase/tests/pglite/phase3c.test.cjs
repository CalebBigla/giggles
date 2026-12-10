// Phase 3c checks (migration 0065): confirmed sales.
// A rep's collection and a walk-in sale wait for the Accountant (or Owner). Only on
// confirmation does the customer's debt drop, or the walk-in count as a sale. The
// Accountant records money that lands in the company account against a customer.
module.exports = async function phase3c(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => {
    if (cond) passed++;
    else { failures.push(`${name}${detail ? " — " + detail : ""}`); if (process.env.PH3_DEBUG) console.log("FAIL " + failures.at(-1)); }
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
  const failsOn = (name, r, hint) => check(name, !!r.error && r.error.code !== DENY && (!hint || r.error.hint === hint), r.error ? `${r.error.hint ?? ""} ${r.error.message}` : "was allowed");
  const allowed = (name, r) => {
    check(name, !r.error, r.error?.message);
    return r.rows;
  };
  const notes = async (recipient, entityId, type) =>
    Number((await one(
      `SELECT count(*) n FROM public.notifications WHERE recipient_id = $1 AND entity_id = $2 AND type = $3`,
      [recipient, String(entityId), type],
    )).n);
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

  const ACC = "00000000-0000-0000-0000-0000000a3c01"; // created by phase3.test.cjs
  await db.query(`UPDATE public.users SET status = 'active' WHERE id = $1`, [ACC]);
  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner])).tenant_id;

  // Fixtures: a product with stock at branch A1, and one of rep A1's customers.
  const stock = await one(
    `SELECT p.id, p.unit_price FROM public.products p JOIN public.inventory_records i ON i.product_id = p.id
      WHERE p.tenant_id = $1 AND i.branch_id = $2 AND p.status = 'active' AND p.product_type <> 'promo'
        AND i.quantity_on_hand - i.quantity_reserved >= 10
      ORDER BY p.created_at LIMIT 1`,
    [tenantA, ID.brA1],
  );
  if (!stock) throw new Error("phase3c: no product with stock at branch A1");
  const cust = await one(
    `SELECT id FROM public.customers WHERE tenant_id = $1 AND assigned_rep_id = $2 AND status = 'active' ORDER BY created_at LIMIT 1`,
    [tenantA, ID.repA1],
  );
  if (!cust) throw new Error("phase3c: rep A1 has no active customer");
  const onHand = async () => Number((await one(
    `SELECT quantity_on_hand n FROM public.inventory_records WHERE branch_id = $1 AND product_id = $2`, [ID.brA1, stock.id])).n);
  const balance = async () => Number((await one(`SELECT public.get_customer_balance($1) b`, [cust.id])).b);
  const items = (qty) => JSON.stringify([{ product_id: stock.id, quantity: qty }]);
  const walkIn = (userId, qty, name = "Walk-in 3c") =>
    as(userId, `SELECT * FROM public.record_sale($1,CURRENT_DATE,null,$2,null,$3::jsonb,null)`, [ID.brA1, name, items(qty)]);

  // ---- 1. A walk-in sale waits for the Accountant ----
  const before = await onHand();
  const sale = allowed("the Owner records a walk-in sale", await walkIn(ID.owner, 2)) ?? [];
  const orderId = sale[0]?.order_id;
  check("walk-in: the goods leave stock at once (as before)", (await onHand()) === before - 2, `${before} → ${await onHand()}`);
  check("walk-in: the sale is recorded (status completed, as before)", sale[0]?.status === "completed");
  check("walk-in: its money waits for confirmation (new)", sale.every((l) => l.money_status === "pending"), JSON.stringify(sale.map((l) => l.money_status)));
  check("walk-in: the Accountant is asked to confirm", (await notes(ACC, orderId, "payment_awaiting_confirmation")) === 1);
  check("walk-in: the Owner is not asked when there is an Accountant", (await notes(ID.owner, orderId, "payment_awaiting_confirmation")) === 0);

  for (const [who, id] of [
    ["manager", ID.mgrA1],
    ["storekeeper", ID.skA1],
    ["rep", ID.repA1],
    ["other business's manager", ID.mgrB1],
  ]) {
    denied(`${who} cannot confirm walk-in takings`, await as(id, `SELECT * FROM public.confirm_walk_in_sale($1,null)`, [orderId]));
    denied(`${who} cannot decline walk-in takings`, await as(id, `SELECT * FROM public.decline_walk_in_sale($1,'x')`, [orderId]));
  }
  denied("a manager cannot mark takings confirmed directly", await as(ID.mgrA1,
    `UPDATE public.sales SET money_status = 'confirmed' WHERE order_id = $1`, [orderId]));
  failsOn("declining needs a reason", await as(ACC, `SELECT * FROM public.decline_walk_in_sale($1,'  ')`, [orderId]), "reason");

  const key = "3c3c3c3c-0000-4000-8000-000000000001";
  const confirmed = allowed("the Accountant confirms the walk-in takings",
    await as(ACC, `SELECT * FROM public.confirm_walk_in_sale($1,$2)`, [orderId, key])) ?? [];
  check("walk-in: confirmed by the Accountant", confirmed.length === sale.length
    && confirmed.every((l) => l.money_status === "confirmed" && l.money_confirmed_by === ACC && !!l.money_confirmed_at));
  const replay = allowed("confirming again with the same key replays", await as(ACC, `SELECT * FROM public.confirm_walk_in_sale($1,$2)`, [orderId, key])) ?? [];
  check("replay returns the same lines", replay.length === confirmed.length);
  failsOn("walk-in: cannot be confirmed twice", await as(ACC, `SELECT * FROM public.confirm_walk_in_sale($1,null)`, [orderId]));
  check("walk-in: the person who recorded it is told", (await notes(ID.owner, orderId, "payment_confirmed")) === 1);
  check("walk-in: confirmation is audited",
    Number((await one(`SELECT count(*) n FROM public.activities WHERE action = 'Walk-in sale confirmed' AND entity_id = $1`, [orderId])).n) === 1);

  const sale2 = allowed("a manager records a walk-in sale", await walkIn(ID.mgrA1, 1, "Walk-in decline")) ?? [];
  const order2 = sale2[0]?.order_id;
  const afterSale2 = await onHand();
  const declined = allowed("the Owner declines the takings with a reason",
    await as(ID.owner, `SELECT * FROM public.decline_walk_in_sale($1,'Cash short')`, [order2])) ?? [];
  check("walk-in: declined, with the reason kept", declined.every((l) => l.money_status === "declined" && l.money_decline_reason === "Cash short"));
  check("walk-in: a decline does not put goods back (they left)", (await onHand()) === afterSale2);
  check("walk-in: the manager who recorded it is told", (await notes(ID.mgrA1, order2, "payment_declined")) === 1);
  failsOn("walk-in: a declined sale cannot then be confirmed", await as(ACC, `SELECT * FROM public.confirm_walk_in_sale($1,null)`, [order2]));
  failsOn("walk-in: an unknown sale", await as(ACC, `SELECT * FROM public.confirm_walk_in_sale(gen_random_uuid(),null)`));

  // Counter sales: a storekeeper's sale to a walk-in buyer waits the same way.
  const report = async () => Number((await as(ID.owner,
    `SELECT public.get_sales_report(CURRENT_DATE, CURRENT_DATE, $1, null, null) r`, [stock.id])).rows?.[0]?.r?.total ?? NaN);
  const reportBefore = await report();
  const counter = allowed("the storekeeper records a counter sale to a walk-in buyer",
    await as(ID.skA1, `SELECT * FROM public.record_warehouse_sale(CURRENT_DATE,null,'Counter buyer',null,$1::jsonb,null)`, [items(1)])) ?? [];
  check("counter sale: its money waits for confirmation", counter.length === 1 && counter[0].money_status === "pending");
  check("counter sale: the Accountant is asked to confirm", (await notes(ACC, counter[0]?.order_id, "payment_awaiting_confirmation")) === 1);
  check("Sales report: a walk-in waiting for confirmation is not counted (old: it was)", close(await report(), reportBefore), `${reportBefore} → ${await report()}`);
  allowed("the Accountant confirms the counter sale", await as(ACC, `SELECT * FROM public.confirm_walk_in_sale($1,null)`, [counter[0]?.order_id]));
  check("Sales report: counted once confirmed", close(await report(), reportBefore + Number(counter[0]?.line_total)), `${reportBefore} → ${await report()}`);
  const toCustomer = allowed("the storekeeper sells to an account customer",
    await as(ID.skA1, `SELECT * FROM public.record_warehouse_sale(CURRENT_DATE,$1,null,null,$2::jsonb,null)`, [cust.id, items(1)])) ?? [];
  check("a sale to an account customer is debt, not walk-in takings", toCustomer[0]?.money_status === null);

  // ---- 2. A rep's collection waits; confirming it reduces the debt ----
  const owedBefore = await balance();
  const repBalBefore = Number((await one(`SELECT app_private.rep_balance($1,$2) n`, [tenantA, ID.repA1])).n);
  const col = (allowed("the rep records ₦3,000 cash from a customer",
    await as(ID.repA1, `SELECT * FROM public.record_customer_payment($1,3000,'cash',null,CURRENT_DATE,null,null,null)`, [cust.id])) ?? [])[0];
  // Phase 3 flow (0066): the cash stays with the rep until they remit it.
  check("collection: the cash is with the rep", col?.status === "collected" && !col?.confirmed_by);
  check("collection: the Accountant is not asked yet", (await notes(ACC, ID.repA1, "payment_awaiting_confirmation")) === 0);
  failsOn("collection: cannot be confirmed before it is remitted", await as(ACC, `SELECT public.confirm_customer_payment($1)`, [col?.id]));
  allowed("collection: the rep remits it", await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[col?.id]]));
  check("collection: the debt is unchanged while it waits (old: it dropped at once)", close(await balance(), owedBefore), `${owedBefore} → ${await balance()}`);
  check("collection: the Accountant is asked to confirm", (await notes(ACC, ID.repA1, "payment_awaiting_confirmation")) === 1);
  denied("collection: a manager cannot confirm it", await as(ID.mgrA1, `SELECT public.confirm_customer_payment($1)`, [col?.id]));
  allowed("collection: the Accountant confirms it", await as(ACC, `SELECT public.confirm_customer_payment($1)`, [col?.id]));
  check("collection: confirmed, the debt drops by ₦3,000", close(await balance(), owedBefore - 3000), `${owedBefore} → ${await balance()}`);
  check("collection: the rep is told it was confirmed", (await notes(ID.repA1, col?.id, "payment_confirmed")) === 1);
  check("collection: no hand-in is owed for it",
    close(Number((await one(`SELECT app_private.rep_balance($1,$2) n`, [tenantA, ID.repA1])).n), repBalBefore));
  check("collection: the rep can read it, confirmed",
    (await as(ID.repA1, `SELECT status FROM public.customer_payments WHERE id = $1`, [col?.id])).rows?.[0]?.status === "confirmed");

  const col2 = (allowed("the rep records another ₦1,000",
    await as(ID.repA1, `SELECT * FROM public.record_customer_payment($1,1000,'cash',null,CURRENT_DATE,null,null,null)`, [cust.id])) ?? [])[0];
  allowed("the rep remits it too", await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[col2?.id]]));
  allowed("the Accountant declines it", await as(ACC, `SELECT public.decline_customer_payment($1,'Not received')`, [col2?.id]));
  check("a declined collection leaves the debt as it was", close(await balance(), owedBefore - 3000));

  // ---- 3. The Accountant records money received in the company account ----
  for (const [who, id] of [["manager", ID.mgrA1], ["storekeeper", ID.skA1], ["rep", ID.repA1], ["other business's manager", ID.mgrB1]]) {
    denied(`${who} cannot record money received`, await as(id,
      `SELECT public.record_received_payment($1,100,'transfer','REF',CURRENT_DATE,null,null)`, [cust.id]));
  }
  failsOn("a transfer needs its bank reference", await as(ACC,
    `SELECT public.record_received_payment($1,100,'transfer',' ',CURRENT_DATE,null,null)`, [cust.id]), "reference");
  failsOn("not in the future", await as(ACC,
    `SELECT public.record_received_payment($1,100,'transfer','REF',CURRENT_DATE + 2,null,null)`, [cust.id]), "paymentDate");
  failsOn("an unknown customer", await as(ACC,
    `SELECT public.record_received_payment(gen_random_uuid(),100,'transfer','REF',CURRENT_DATE,null,null)`), "customerId");
  const otherRep = await one(`SELECT id FROM public.users WHERE tenant_id = $1 AND role = 'sales_rep' AND id <> $2 LIMIT 1`, [tenantA, ID.repA1]);
  const rkey = "3c3c3c3c-0000-4000-8000-000000000002";
  const rec = (allowed("the Accountant records a ₦2,000 transfer",
    await as(ACC, `SELECT * FROM public.record_received_payment($1,2000,'transfer','GTB-778',CURRENT_DATE,'Bank alert',$2)`, [cust.id, rkey])) ?? [])[0];
  check("received: confirmed on recording, by the Accountant", rec?.status === "confirmed" && rec?.confirmed_by === ACC && rec?.received_by === ACC);
  check("received: the debt drops by ₦2,000", close(await balance(), owedBefore - 5000));
  await as(ACC, `SELECT * FROM public.record_received_payment($1,2000,'transfer','GTB-778',CURRENT_DATE,'Bank alert',$2)`, [cust.id, rkey]);
  check("received: a repeat with the same key records once",
    Number((await one(`SELECT count(*) n FROM public.customer_payments WHERE reference = 'GTB-778'`)).n) === 1);
  check("received: the customer's rep is told", (await notes(ID.repA1, rec?.id, "payment_confirmed")) === 1);
  check("received: the rep can see it on their customer's account",
    (await as(ID.repA1, `SELECT id FROM public.customer_payments WHERE id = $1`, [rec?.id])).rows?.length === 1);
  check("received: another rep cannot see it",
    !otherRep || (await as(otherRep.id, `SELECT id FROM public.customer_payments WHERE id = $1`, [rec?.id])).rows?.length === 0);

  // Leave the shared fixture as other suites expect: switch the Accountant off.
  await db.query(`UPDATE public.users SET status = 'inactive' WHERE id = $1`, [ACC]);

  console.log(`Phase 3c tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  phase3c.result = { passed, failed: failures.length };
};
