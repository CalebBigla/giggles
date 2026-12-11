// Revised flow (migration 0070, 11 Dec 2026): a delivered order is pending payment, and
// the Accountant records the money against it, in instalments, cash or transfer. What she
// records is confirmed at once: debt and what the rep owes go down, the rep's sales rise.
module.exports = async function orderInstalments(db, { ID }) {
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
  const refused = (name, r, hint) =>
    check(
      name,
      !!r.error && (!hint || r.error.hint === hint || r.error.message.includes(hint)),
      r.error ? `${r.error.message} (${r.error.hint})` : "it was allowed",
    );
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

  const ACC = "00000000-0000-0000-0000-0000000a3c01"; // the Accountant from phase3.test.cjs
  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner]))
    .tenant_id;
  const accBefore = await one(`SELECT status FROM public.users WHERE id = $1`, [ACC]);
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
  if (!stock) throw new Error("order-instalments: no product with stock at branch A1");
  const value = Number(stock.unit_price) * 4;
  const owed = async (c) => Number((await one(`SELECT public.get_customer_balance($1) b`, [c])).b);
  const repSales = async () => {
    const r = await as(
      ACC,
      `SELECT public.get_sales_report(CURRENT_DATE - 1, CURRENT_DATE + 1, null, null, null) r`,
    );
    return Number(r.rows[0].r.confirmed?.byPerson?.find((p) => p.userId === ID.repA1)?.value ?? 0);
  };
  const pay = (who, cust, amount, method, ref, order) =>
    as(who, `SELECT * FROM public.record_received_payment($1,$2,$3,$4,CURRENT_DATE,null,null,$5)`, [
      cust,
      amount,
      method,
      ref,
      order,
    ]);

  const cust = allowed(
    "setup: customer",
    await as(
      ID.repA1,
      `SELECT * FROM public.create_customer('Instalment Stores','Uche','0805 777 0601',null,'Ikeja')`,
    ),
  );
  const other = allowed(
    "setup: another customer",
    await as(
      ID.repA1,
      `SELECT * FROM public.create_customer('Other Stores','Ngozi','0805 777 0602',null,'Ikeja')`,
    ),
  );
  const visit = allowed(
    "setup: check in",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_in_visit($1,null,null,null,now(),gen_random_uuid())`,
      [cust.id],
    ),
  );
  const order = allowed(
    "setup: order",
    await as(ID.repA1, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      cust.id,
      JSON.stringify([{ product_id: stock.id, quantity: 4 }]),
    ]),
  );
  await as(
    ID.repA1,
    `SELECT public.check_out_visit($1,null,null,'order_taken',null,now(),gen_random_uuid())`,
    [visit.id],
  );
  allowed(
    "setup: fulfilled",
    await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [order.id]),
  );

  refused(
    "not delivered yet: refused",
    await pay(ACC, cust.id, 100, "cash", null, order.id),
    "orderId",
  );
  allowed(
    "rep taps Delivered",
    await as(ID.repA1, `SELECT public.acknowledge_customer_order($1)`, [order.id]),
  );
  check("delivered: owed in full", close(await owed(cust.id), value));
  const sales0 = await repSales();

  refused("the rep cannot record it", await pay(ID.repA1, cust.id, 100, "cash", null, order.id));
  refused(
    "the storekeeper cannot record it",
    await pay(ID.skA1, cust.id, 100, "cash", null, order.id),
  );
  refused(
    "the manager cannot record it",
    await pay(ID.mgrA1, cust.id, 100, "cash", null, order.id),
  );
  refused(
    "another customer's order: refused",
    await pay(ACC, other.id, 100, "cash", null, order.id),
    "orderId",
  );
  refused(
    "more than is left: refused",
    await pay(ACC, cust.id, value + 1, "cash", null, order.id),
    "amount",
  );

  const half = Math.round(value / 2);
  const p1 = allowed(
    "instalment 1: cash the rep handed in",
    await pay(ACC, cust.id, half, "cash", null, order.id),
  );
  check(
    "instalment 1: confirmed at once, on the order",
    p1?.status === "confirmed" && p1?.confirmed_by === ACC && p1?.order_id === order.id,
    JSON.stringify(p1),
  );
  check("instalment 1: debt goes down", close(await owed(cust.id), value - half));
  check("instalment 1: counts as the rep's sale", close(await repSales(), sales0 + half));
  check(
    "instalment 1: the rep is told",
    (
      await one(
        `SELECT count(*)::int n FROM public.notifications WHERE recipient_id = $1 AND type = 'payment_confirmed' AND entity_id = $2`,
        [ID.repA1, p1.id],
      )
    ).n === 1,
  );

  refused(
    "transfer without a reference: refused",
    await pay(ACC, cust.id, value - half, "transfer", " ", order.id),
    "reference",
  );
  allowed(
    "instalment 2: the rest by transfer",
    await pay(ACC, cust.id, value - half, "transfer", "GTB-9001", order.id),
  );
  check("paid in full: nothing owed", close(await owed(cust.id), 0));
  check("paid in full: the rep's sales rose by the order", close(await repSales(), sales0 + value));
  refused(
    "paid in full: no more on it",
    await pay(ACC, cust.id, 1, "cash", null, order.id),
    "orderId",
  );
  allowed(
    "without an order it works as before",
    await as(
      ACC,
      `SELECT * FROM public.record_received_payment($1,50,'transfer','REF-1',CURRENT_DATE,null,null)`,
      [other.id],
    ),
  );

  await db.query(`UPDATE public.users SET status = $2 WHERE id = $1`, [ACC, accBefore.status]);
  console.log(`Order instalment tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  orderInstalments.result = { passed, failed: failures.length };
};
