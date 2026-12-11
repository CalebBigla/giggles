// Sales = money the Accountant confirmed (migration 0069). Walks one order through
// visit → order → fulfil → deliver → cash collected → remitted → confirmed and checks
// that get_sales_report's "confirmed" moves only at the last step, while "total"
// (goods supplied) moves at delivery, not at fulfilment.
module.exports = async function confirmedSalesReport(db, { ID }) {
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
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner]))
    .tenant_id;
  const stock = await one(
    `SELECT p.id, p.unit_price FROM public.products p JOIN public.inventory_records i ON i.product_id = p.id
      WHERE p.tenant_id = $1 AND i.branch_id = $2 AND p.status = 'active' AND p.product_type <> 'promo'
        AND i.quantity_on_hand - i.quantity_reserved >= 10
      ORDER BY p.created_at LIMIT 1`,
    [tenantA, ID.brA1],
  );
  if (!stock) throw new Error("confirmed-sales-report: no product with stock at branch A1");
  const report = async (productId = null) => {
    const r = await as(
      ID.owner,
      `SELECT public.get_sales_report(CURRENT_DATE - 1, CURRENT_DATE + 1, $1, null, null) r`,
      [productId],
    );
    if (r.error) throw new Error(r.error.message);
    return r.rows[0].r;
  };
  const repConfirmed = (r) =>
    Number(r.confirmed?.byPerson?.find((p) => p.userId === ID.repA1)?.value ?? 0);

  await db.query(
    `UPDATE public.customer_visits SET check_out_at = now() WHERE rep_id = $1 AND check_out_at IS NULL`,
    [ID.repA1],
  );
  const cust = allowed(
    "setup: a customer for rep A1",
    await as(
      ID.repA1,
      `SELECT * FROM public.create_customer('Confirm Stores','Bisi','0805 777 0401',null,'Ikeja')`,
    ),
  );
  const value = Number(stock.unit_price) * 3;
  const r0 = await report();
  check(
    "report: has a confirmed section",
    r0.confirmed && typeof r0.confirmed.total !== "undefined",
    JSON.stringify(r0.confirmed),
  );

  const visit = allowed(
    "visit: check in",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_in_visit($1,null,null,null,now(),gen_random_uuid())`,
      [cust.id],
    ),
  );
  const order = allowed(
    "order: raised",
    await as(ID.repA1, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [
      cust.id,
      JSON.stringify([{ product_id: stock.id, quantity: 3 }]),
    ]),
  );
  allowed(
    "visit: check out",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1,null,null,'order_taken',null,now(),gen_random_uuid())`,
      [visit.id],
    ),
  );
  allowed(
    "fulfil",
    await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [order.id]),
  );
  const r1 = await report();
  check(
    "fulfilled: not supplied yet (on the way)",
    close(r1.total, r0.total),
    `${r0.total} → ${r1.total}`,
  );
  check("fulfilled: not a sale", close(r1.confirmed.total, r0.confirmed.total));

  allowed(
    "deliver",
    await as(ID.repA1, `SELECT public.acknowledge_customer_order($1)`, [order.id]),
  );
  const r2 = await report();
  check(
    "delivered: counts as supplied",
    close(r2.total, Number(r0.total) + value),
    `${r0.total} → ${r2.total}`,
  );
  check(
    "delivered: still not a sale",
    close(r2.confirmed.total, r0.confirmed.total),
    `${r0.confirmed.total} → ${r2.confirmed.total}`,
  );

  const cash = allowed(
    "cash collected",
    await as(
      ID.repA1,
      `SELECT * FROM public.record_customer_payment($1,$2,'cash',null,CURRENT_DATE,null,null,null)`,
      [cust.id, value],
    ),
  );
  allowed(
    "cash remitted",
    await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[cash.id]]),
  );
  const r3 = await report();
  check("remitted: still not a sale", close(r3.confirmed.total, r0.confirmed.total));

  allowed(
    "the Accountant (Owner) confirms",
    await as(ID.owner, `SELECT public.confirm_customer_payment($1)`, [cash.id]),
  );
  const r4 = await report();
  check(
    "confirmed: now a sale",
    close(r4.confirmed.total, Number(r0.confirmed.total) + value),
    `${r0.confirmed.total} → ${r4.confirmed.total}`,
  );
  check(
    "confirmed: counts for the rep",
    close(repConfirmed(r4), repConfirmed(r0) + value),
    `${repConfirmed(r0)} → ${repConfirmed(r4)}`,
  );
  check("confirmed: supplied unchanged by the payment", close(r4.total, r2.total));

  const byProduct = await report(stock.id);
  check(
    "product filter: money is not split by product",
    byProduct.confirmed === null,
    JSON.stringify(byProduct.confirmed),
  );

  console.log(`Confirmed sales report tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  confirmedSalesReport.result = { passed, failed: failures.length };
};
