// End-to-end walk of brief 4.1, one order, each step done by the person who does it
// in the field, with the Accountant (not the Owner) confirming:
//   1. rep checks in → raises the order → checks out
//   2. storekeeper fulfils (on the way: not owed, not supplied)
//   3. rep taps Delivered → owed; the Accountant is told; Sales do not move
//   4. rep records the cash → "with the rep"; Sales do not move
//   5. rep remits → the Accountant is told it waits for confirmation
//   6. the Accountant confirms → owed clears, Sales rise (for the rep too), the rep is told
// After each step it keeps a copy of the tenant's rows in fullFlow.snapshots, so the
// same data can be fed to the screens' own calculations.
module.exports = async function fullFlow(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => {
    if (cond) passed++;
    else failures.push(`${name}${detail ? " — " + detail : ""}`);
  };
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
  const allowed = (name, r) => {
    check(name, !r.error, r.error?.message);
    return r.rows?.[0];
  };
  const refused = (name, r) => check(name, !!r.error, "it was allowed");
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

  const ACC = "00000000-0000-0000-0000-0000000a3c01"; // the Accountant from phase3.test.cjs
  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner]))
    .tenant_id;
  const accBefore = await one(`SELECT status FROM public.users WHERE id = $1`, [ACC]);
  if (!accBefore)
    throw new Error("full-flow: the Accountant test user is missing (phase3.test.cjs)");
  await db.query(`UPDATE public.users SET status = 'active' WHERE id = $1`, [ACC]);
  await db.query(
    `UPDATE public.customer_visits SET check_out_at = now() WHERE rep_id = $1 AND check_out_at IS NULL`,
    [ID.repA1],
  );

  const stock = await one(
    `SELECT p.id, p.unit_price FROM public.products p JOIN public.inventory_records i ON i.product_id = p.id
      WHERE p.tenant_id = $1 AND i.branch_id = $2 AND p.status = 'active' AND p.product_type <> 'promo'
        AND i.quantity_on_hand - i.quantity_reserved >= 10
      ORDER BY p.created_at LIMIT 1`,
    [tenantA, ID.brA1],
  );
  if (!stock) throw new Error("full-flow: no product with stock at branch A1");
  const value = Number(stock.unit_price) * 2;

  const report = async () => {
    const r = await as(
      ACC,
      `SELECT public.get_sales_report(CURRENT_DATE - 1, CURRENT_DATE + 1, null, null, null) r`,
    );
    if (r.error) throw new Error(r.error.message);
    return r.rows[0].r;
  };
  const repSales = (r) =>
    Number(r.confirmed?.byPerson?.find((p) => p.userId === ID.repA1)?.value ?? 0);
  const owed = async (customerId) =>
    Number((await one(`SELECT public.get_customer_balance($1) b`, [customerId])).b);
  const notes = async (to, type, entityId = null) =>
    (
      await one(
        `SELECT count(*)::int n FROM public.notifications
          WHERE recipient_id = $1 AND type = $2 AND ($3::text IS NULL OR entity_id = $3::text)`,
        [to, type, entityId],
      )
    ).n;

  const snapshots = {};
  const snap = async (step) => {
    const q = async (sql) => (await db.query(sql, [tenantA])).rows;
    snapshots[step] = {
      tenant: (await db.query(`SELECT * FROM public.tenants WHERE id = $1`, [tenantA])).rows[0],
      users: await q(`SELECT * FROM public.users WHERE tenant_id = $1`),
      branches: await q(`SELECT * FROM public.branches WHERE tenant_id = $1`),
      products: await q(`SELECT * FROM public.products WHERE tenant_id = $1`),
      customers: await q(`SELECT * FROM public.customers WHERE tenant_id = $1`),
      sales: await q(`SELECT * FROM public.sales WHERE tenant_id = $1`),
      customerPayments: await q(`SELECT * FROM public.customer_payments WHERE tenant_id = $1`),
    };
  };

  const base = await report();
  const cust = allowed(
    "setup: the rep adds a customer",
    await as(
      ID.repA1,
      `SELECT * FROM public.create_customer('Flow Stores','Ada','0805 777 0501',null,'Ikeja')`,
    ),
  );
  const items = JSON.stringify([{ product_id: stock.id, quantity: 2 }]);
  snapshots.ids = { customerId: cust.id, repId: ID.repA1, accId: ACC, value, tenantId: tenantA };

  // 1. Visit: check in, order, check out.
  refused(
    "1. an order outside a visit is refused",
    await as(ID.repA1, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      cust.id,
      items,
    ]),
  );
  const visit = allowed(
    "1. rep checks in",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_in_visit($1,null,null,null,now(),gen_random_uuid())`,
      [cust.id],
    ),
  );
  const order = allowed(
    "1. rep raises the order inside the visit",
    await as(ID.repA1, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      cust.id,
      items,
    ]),
  );
  check(
    "1. the order is tied to the visit",
    (await one(`SELECT visit_id FROM public.customer_orders WHERE id = $1`, [order.id]))
      .visit_id === visit.id,
  );
  const out = allowed(
    "1. rep checks out",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1,null,null,'order_taken',null,now(),gen_random_uuid())`,
      [visit.id],
    ),
  );
  check(
    "1. visit closed with 'order taken'",
    !!out?.check_out_at && out?.outcome === "order_taken",
    JSON.stringify(out),
  );
  check("1. nothing owed yet", close(await owed(cust.id), 0));
  await snap("1_ordered");

  // 2. Storekeeper fulfils.
  refused(
    "2. the rep cannot fulfil",
    await as(ID.repA1, `SELECT * FROM public.fulfil_customer_order($1)`, [order.id]),
  );
  allowed(
    "2. storekeeper fulfils",
    await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [order.id]),
  );
  const lines2 = (
    await db.query(`SELECT status, awaiting_delivery FROM public.sales WHERE order_id = $1`, [
      order.id,
    ])
  ).rows;
  check(
    "2. lines are on the way",
    lines2.length > 0 && lines2.every((l) => l.status === "completed" && l.awaiting_delivery),
  );
  check(
    "2. the rep is told it is ready",
    (await notes(ID.repA1, "order_fulfilled", order.id)) === 1,
  );
  check("2. still nothing owed", close(await owed(cust.id), 0));
  const r2 = await report();
  check("2. not supplied yet", close(r2.total, base.total), `${base.total} → ${r2.total}`);
  check("2. not a sale", close(r2.confirmed.total, base.confirmed.total));
  await snap("2_fulfilled");

  // 3. Rep taps Delivered.
  allowed(
    "3. rep taps Delivered",
    await as(ID.repA1, `SELECT public.acknowledge_customer_order($1)`, [order.id]),
  );
  const o3 = await one(`SELECT status FROM public.customer_orders WHERE id = $1`, [order.id]);
  const lines3 = (
    await db.query(`SELECT awaiting_delivery, delivered_at FROM public.sales WHERE order_id = $1`, [
      order.id,
    ])
  ).rows;
  check("3. order delivered", o3.status === "acknowledged", o3.status);
  check(
    "3. lines delivered",
    lines3.every((l) => !l.awaiting_delivery && l.delivered_at),
  );
  check("3. the customer now owes it", close(await owed(cust.id), value), `${await owed(cust.id)}`);
  check(
    "3. the Accountant is told it was delivered",
    (await notes(ACC, "order_delivered", order.id)) === 1,
  );
  const r3 = await report();
  check(
    "3. counts as supplied",
    close(r3.total, Number(base.total) + value),
    `${base.total} → ${r3.total}`,
  );
  check("3. Sales do not move", close(r3.confirmed.total, base.confirmed.total));
  check("3. the rep's Sales do not move", close(repSales(r3), repSales(base)));
  await snap("3_delivered");

  // 4. Rep records the cash.
  const awaitingBefore = await notes(ACC, "payment_awaiting_confirmation");
  const cash = allowed(
    "4. rep records the cash collected",
    await as(
      ID.repA1,
      `SELECT * FROM public.record_customer_payment($1,$2,'cash',null,CURRENT_DATE,null,null,null)`,
      [cust.id, value],
    ),
  );
  check("4. the cash is with the rep", cash?.status === "collected", cash?.status);
  refused(
    "4. the Accountant cannot confirm cash the rep still holds",
    await as(ACC, `SELECT public.confirm_customer_payment($1)`, [cash.id]),
  );
  check("4. still owed until confirmed", close(await owed(cust.id), value));
  const r4 = await report();
  check("4. Sales do not move", close(r4.confirmed.total, base.confirmed.total));
  await snap("4_collected");

  // 5. Rep remits.
  allowed(
    "5. rep remits the cash",
    await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[cash.id]]),
  );
  const p5 = await one(`SELECT status FROM public.customer_payments WHERE id = $1`, [cash.id]);
  check("5. waiting for the Accountant", p5.status === "submitted", p5.status);
  check(
    "5. the Accountant is told",
    (await notes(ACC, "payment_awaiting_confirmation")) === awaitingBefore + 1,
  );
  check("5. still owed until confirmed", close(await owed(cust.id), value));
  const r5 = await report();
  check("5. Sales do not move", close(r5.confirmed.total, base.confirmed.total));
  await snap("5_remitted");

  // 6. The Accountant confirms.
  refused(
    "6. the rep cannot confirm their own cash",
    await as(ID.repA1, `SELECT public.confirm_customer_payment($1)`, [cash.id]),
  );
  refused(
    "6. the manager cannot confirm it",
    await as(ID.mgrA1, `SELECT public.confirm_customer_payment($1)`, [cash.id]),
  );
  const done = allowed(
    "6. the Accountant confirms",
    await as(ACC, `SELECT * FROM public.confirm_customer_payment($1)`, [cash.id]),
  );
  check(
    "6. confirmed by the Accountant",
    done?.status === "confirmed" && done?.confirmed_by === ACC,
    JSON.stringify(done),
  );
  check("6. nothing owed now", close(await owed(cust.id), 0), `${await owed(cust.id)}`);
  check("6. the rep is told", (await notes(ID.repA1, "payment_confirmed", cash.id)) === 1);
  const r6 = await report();
  check(
    "6. Sales rise by the order",
    close(r6.confirmed.total, Number(base.confirmed.total) + value),
    `${base.confirmed.total} → ${r6.confirmed.total}`,
  );
  check(
    "6. the rep's Sales rise",
    close(repSales(r6), repSales(base) + value),
    `${repSales(base)} → ${repSales(r6)}`,
  );
  check("6. supplied unchanged by the payment", close(r6.total, r3.total));
  refused(
    "6. it cannot be confirmed twice",
    await as(ACC, `SELECT public.confirm_customer_payment($1)`, [cash.id]),
  );
  await snap("6_confirmed");

  await db.query(`UPDATE public.users SET status = $2 WHERE id = $1`, [ACC, accBefore.status]);
  fullFlow.snapshots = snapshots;
  console.log(`Full flow tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  fullFlow.result = { passed, failed: failures.length };
};
