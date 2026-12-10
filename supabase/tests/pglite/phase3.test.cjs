// Phase 3a checks (migration 0063): the Accountant role and the money chain.
// Only the Accountant or the Owner confirms, declines or voids money; managers,
// storekeepers and reps cannot. Money waiting for confirmation notifies the
// Accountant (the Owner when there is none). Only the Owner invites or assigns an
// Accountant. The Accountant reads the whole business but cannot write directly.
module.exports = async function phase3(db, { ID }) {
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
      return { error: { message: e.message, code: e.code } };
    }
  }
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const denied = (name, r) => check(name, r.error?.code === DENY, r.error ? `${r.error.code} ${r.error.message}` : "was allowed");
  const allowed = (name, r) => {
    check(name, !r.error, r.error?.message);
    return r.rows?.[0];
  };
  const noteCount = async (recipient, entityId) =>
    Number(
      (
        await one(
          `SELECT count(*) n FROM public.notifications WHERE recipient_id = $1 AND entity_id = $2 AND type = 'payment_awaiting_confirmation'`,
          [recipient, String(entityId)],
        )
      ).n,
    );

  const tenantA = (await one(`SELECT tenant_id FROM public.users WHERE id = $1`, [ID.owner])).tenant_id;
  const whCustomer = await one(
    `SELECT id FROM public.customers WHERE tenant_id = $1 AND branch_id = $2 AND status = 'active' ORDER BY created_at LIMIT 1`,
    [tenantA, ID.brA1],
  );
  if (!whCustomer) throw new Error("phase3: no active customer in branch A1 to record a warehouse payment against");

  // ---- 1. Without an Accountant, money waiting goes to the Owner ----
  const p0 = allowed(
    "no accountant yet: storekeeper records a warehouse payment",
    await as(ID.skA1, `SELECT * FROM public.record_warehouse_payment($1,1500,'cash',null,CURRENT_DATE,null,null)`, [whCustomer.id]),
  );
  check("no accountant yet: the Owner is told", (await noteCount(ID.owner, p0.id)) === 1);
  check("no accountant yet: the manager is not asked", (await noteCount(ID.mgrA1, p0.id)) === 0);

  // ---- 2. Only the Owner invites or assigns an Accountant ----
  const mgrInv = await as(ID.mgrA1, `SELECT public.create_team_invite('Ada','Acc','ada@acc.test',null,'accountant',null) r`);
  denied("a manager cannot invite an accountant", mgrInv);
  const repInv = await as(ID.repA1, `SELECT public.create_team_invite('Ada','Acc','ada2@acc.test',null,'accountant',null) r`);
  denied("a rep cannot invite an accountant", repInv);
  const ownerInv = await as(ID.owner, `SELECT public.create_team_invite('Nnaemaka','Accounts','nnaemaka@acc.test',null,'accountant',null) r`);
  check("the Owner can invite an accountant", !ownerInv.error, ownerInv.error?.message);
  const invRow = ownerInv.rows
    ? await one(`SELECT role FROM public.team_invites WHERE id = $1`, [ownerInv.rows[0].r.id])
    : null;
  check("the invite is for the accountant role", invRow?.role === "accountant", JSON.stringify(invRow));
  const mgrAssign = await as(ID.mgrA1, `SELECT public.update_team_member($1,'Rita','Rep','accountant',$2,'active')`, [
    ID.repA1,
    ID.brA1,
  ]);
  check("a manager cannot make someone an accountant", !!mgrAssign.error, "was allowed");
  check("the rep is still a rep", (await one(`SELECT role FROM public.users WHERE id = $1`, [ID.repA1])).role === "sales_rep");

  // An active accountant in business A (created directly, as the demo seed does).
  const ACC = "00000000-0000-0000-0000-0000000a3c01";
  const trig = (await one(`SELECT tgenabled FROM pg_trigger WHERE tgname = 'on_auth_user_created'`)).tgenabled;
  await db.exec(`ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created`);
  await db.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'nnaemaka@a.test')`, [ACC]);
  if (trig !== "D") await db.exec(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created`);
  await db.query(
    `INSERT INTO public.users (id, tenant_id, first_name, last_name, email, role, status, branch_id)
     VALUES ($1, $2, 'Nnaemaka', 'Accounts', 'nnaemaka@a.test', 'accountant', 'active', $3)`,
    [ACC, tenantA, ID.brA1],
  );

  // ---- 3. Money waiting goes to the Accountant ----
  // Fixture: the rep has collected 5,000 from a customer, so there is money to hand in.
  await db.query(
    `INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, received_by,
                                           payment_date, status, submitted_at, confirmed_by, confirmed_at)
     VALUES ($1,$2,$3,$4,5000,'cash',$5,CURRENT_DATE,'confirmed',now(),$5,now())`,
    [tenantA, whCustomer.id, ID.brA1, ID.mgrA1, ID.repA1],
  );
  const cashIn = allowed(
    "a rep hands in cash",
    await as(ID.repA1, `SELECT * FROM public.submit_payment(CURRENT_DATE,1000,0,null,null,null)`),
  );
  check("rep pay-in waits for confirmation", cashIn?.status === "submitted", cashIn?.status);
  check("the Accountant is told about the pay-in", (await noteCount(ACC, cashIn.id)) === 1);
  check("the Owner is not told when there is an Accountant", (await noteCount(ID.owner, cashIn.id)) === 0);
  check("the manager is not asked about the pay-in", (await noteCount(ID.mgrA1, cashIn.id)) === 0);
  const wh = allowed(
    "storekeeper records a warehouse transfer",
    await as(ID.skA1, `SELECT * FROM public.record_warehouse_payment($1,2500,'transfer','TRF-P3-1',CURRENT_DATE,null,null)`, [
      whCustomer.id,
    ]),
  );
  check("the Accountant is told about the warehouse payment", (await noteCount(ACC, wh.id)) === 1);

  // ---- 4. Nobody else confirms, declines or voids ----
  for (const [who, id] of [
    ["manager", ID.mgrA1],
    ["storekeeper", ID.skA1],
    ["rep", ID.repA1],
    ["other branch's manager", ID.mgrA2],
    ["other business's manager", ID.mgrB1],
  ]) {
    denied(`${who} cannot confirm a pay-in`, await as(id, `SELECT public.confirm_payment($1)`, [cashIn.id]));
    denied(`${who} cannot decline a pay-in`, await as(id, `SELECT public.decline_payment($1,'x')`, [cashIn.id]));
    denied(`${who} cannot confirm a customer payment`, await as(id, `SELECT public.confirm_customer_payment($1)`, [wh.id]));
    denied(`${who} cannot decline a customer payment`, await as(id, `SELECT public.decline_customer_payment($1,'x')`, [wh.id]));
  }
  denied("manager has no acknowledge step (pay-in)", await as(ID.mgrA1, `SELECT public.acknowledge_payment($1,null,null)`, [cashIn.id]));
  denied(
    "manager has no acknowledge step (customer payment)",
    await as(ID.mgrA1, `SELECT public.acknowledge_customer_payment($1,null,null)`, [wh.id]),
  );

  // ---- 5. The Accountant confirms, declines and voids ----
  const c1 = allowed("the Accountant confirms the pay-in", await as(ACC, `SELECT * FROM public.confirm_payment($1)`, [cashIn.id]));
  check("pay-in confirmed by the Accountant", c1?.status === "confirmed" && c1?.confirmed_by === ACC, JSON.stringify(c1));
  check(
    "confirming twice is refused",
    !!(await as(ACC, `SELECT public.confirm_payment($1)`, [cashIn.id])).error,
  );
  check(
    "a confirmed pay-in cannot be declined",
    !!(await as(ACC, `SELECT public.decline_payment($1,'x')`, [cashIn.id])).error,
  );
  denied("a manager cannot void", await as(ID.mgrA1, `SELECT public.void_payment($1,'x')`, [cashIn.id]));
  check("void needs a reason", !!(await as(ACC, `SELECT public.void_payment($1,'')`, [cashIn.id])).error);
  const v1 = allowed("the Accountant voids a confirmed pay-in", await as(ACC, `SELECT * FROM public.void_payment($1,'Counted twice')`, [cashIn.id]));
  check("pay-in is void (declined, reason kept)", v1?.status === "declined" && /^Voided: Counted twice/.test(v1?.decline_reason ?? ""), JSON.stringify(v1));

  check("a reason is needed to decline", !!(await as(ACC, `SELECT public.decline_customer_payment($1,'')`, [wh.id])).error);
  allowed("the Accountant declines the warehouse transfer", await as(ACC, `SELECT * FROM public.decline_customer_payment($1,'No such transfer')`, [wh.id]));
  check("warehouse transfer is declined", (await one(`SELECT status FROM public.customer_payments WHERE id = $1`, [wh.id])).status === "declined");
  const c2 = allowed("the Accountant confirms the earlier warehouse cash", await as(ACC, `SELECT * FROM public.confirm_customer_payment($1)`, [p0.id]));
  check("warehouse cash confirmed by the Accountant", c2?.status === "confirmed" && c2?.confirmed_by === ACC, JSON.stringify(c2));
  allowed("the Accountant voids confirmed warehouse cash", await as(ACC, `SELECT * FROM public.void_customer_payment($1,'Wrong customer')`, [p0.id]));
  denied("a storekeeper cannot void", await as(ID.skA1, `SELECT public.void_customer_payment($1,'x')`, [p0.id]));

  // The Owner still can.
  const ownerPay = allowed("a rep hands in cash again", await as(ID.repA1, `SELECT * FROM public.submit_payment(CURRENT_DATE,500,0,null,null,null)`));
  const oc = allowed("the Owner can still confirm", await as(ID.owner, `SELECT * FROM public.confirm_payment($1)`, [ownerPay.id]));
  check("confirmed by the Owner", oc?.confirmed_by === ID.owner);

  // ---- 6. The Accountant reads the whole business ----
  const readCount = async (userId, table) => {
    const r = await as(userId, `SELECT count(*)::int n FROM public.${table}`);
    return r.error ? -1 : r.rows[0].n;
  };
  for (const t of [
    "payments",
    "customer_payments",
    "manager_remittances",
    "expenses",
    "customers",
    "customer_orders",
    "sales",
    "inventory_movements",
    "inventory_records",
    "products",
    "branches",
  ]) {
    const total = Number((await one(`SELECT count(*) n FROM public.${t} WHERE tenant_id = $1`, [tenantA])).n);
    const seen = await readCount(ACC, t);
    check(`accountant reads every ${t} row in the business`, seen === total, `saw ${seen} of ${total}`);
  }
  const otherBiz = Number((await one(`SELECT count(*) n FROM public.branches WHERE tenant_id <> $1`, [tenantA])).n);
  check("there is another business to hide", otherBiz > 0);
  const leaked = await as(ACC, `SELECT count(*)::int n FROM public.branches WHERE tenant_id <> $1`, [tenantA]);
  check("accountant sees nothing of another business", leaked.rows?.[0]?.n === 0, JSON.stringify(leaked));
  const leakedPay = await as(ACC, `SELECT count(*)::int n FROM public.customer_payments WHERE tenant_id <> $1`, [tenantA]);
  check("accountant sees no other business's payments", leakedPay.rows?.[0]?.n === 0);
  const ten = await as(ACC, `SELECT count(*)::int n FROM public.tenants`);
  check("accountant reads only their own business record", ten.rows?.[0]?.n === 1, JSON.stringify(ten));
  const orders = await as(ACC, `SELECT count(*)::int n FROM public.get_customer_orders()`);
  check("accountant can list orders", !orders.error, orders.error?.message);

  // ---- 7. The Accountant cannot write directly ----
  const upd = await as(ACC, `UPDATE public.payments SET status = 'confirmed' WHERE id = $1 RETURNING id`, [ownerPay.id]);
  check("accountant cannot update payments directly", !!upd.error || upd.rows.length === 0);
  const upd2 = await as(ACC, `UPDATE public.customers SET name = 'X' WHERE tenant_id = $1 RETURNING id`, [tenantA]);
  check("accountant cannot edit customers directly", !!upd2.error || upd2.rows.length === 0);
  const del = await as(ACC, `DELETE FROM public.sales WHERE tenant_id = $1 RETURNING id`, [tenantA]);
  check("accountant cannot delete sales", !!del.error || del.rows.length === 0);
  const ins = await as(
    ACC,
    `INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, received_by, payment_date, status)
     VALUES ($1,$2,$3,$4,1,'cash',$5,CURRENT_DATE,'confirmed') RETURNING id`,
    [tenantA, whCustomer.id, ID.brA1, ID.mgrA1, ACC],
  );
  check("accountant cannot insert payments directly", !!ins.error);
  denied("accountant cannot record a warehouse payment", await as(ACC, `SELECT public.record_warehouse_payment($1,10,'cash',null,CURRENT_DATE,null,null)`, [whCustomer.id]));
  check("accountant cannot hand in a rep pay-in", !!(await as(ACC, `SELECT public.submit_payment(CURRENT_DATE,10,0,null,null,null)`)).error);
  check("accountant cannot invite staff", !!(await as(ACC, `SELECT public.create_team_invite('Z','Z','z@a.test',null,'sales_rep',null)`)).error);

  // ---- 8. Reps still cannot write sales directly ----
  const prod = await one(`SELECT id FROM public.products WHERE tenant_id = $1 LIMIT 1`, [tenantA]);
  const repSale = await as(
    ID.repA1,
    `INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, quantity, unit_price, sale_date, walk_in_name)
     VALUES ($1,'S-P3',$2,$3,$4,1,1000,CURRENT_DATE,'W') RETURNING id`,
    [tenantA, ID.brA1, ID.repA1, prod.id],
  );
  check("a rep cannot insert a sale directly", !!repSale.error);
  const repEdit = await as(ID.repA1, `UPDATE public.sales SET unit_price = 1 WHERE sales_rep_id = $1 RETURNING id`, [ID.repA1]);
  check("a rep cannot edit a sale directly", !!repEdit.error || repEdit.rows.length === 0);

  // ---- 8b. Work chain: a storekeeper's stock request goes to the manager, not the Accountant ----
  const stockReq = await as(
    ID.skA1,
    `SELECT * FROM public.add_stock($1,$2,5,'Phase 3 delivery',null,'2028-01-01',false,null,null)`,
    [ID.brA1, prod.id],
  );
  check("storekeeper's stock addition waits for approval", !stockReq.error && stockReq.rows[0]?.status === "pending", stockReq.error?.message ?? JSON.stringify(stockReq.rows?.[0]));
  if (!stockReq.error) {
    const reqId = stockReq.rows[0].id;
    const told = Number((await one(`SELECT count(*) n FROM public.notifications WHERE recipient_id = $1 AND entity_id = $2`, [ID.mgrA1, String(reqId)])).n);
    check("the branch manager is told about the stock request", told >= 1, `got ${told}`);
    const accTold = Number((await one(`SELECT count(*) n FROM public.notifications WHERE recipient_id = $1 AND entity_id = $2`, [ACC, String(reqId)])).n);
    check("the Accountant is not asked about stock", accTold === 0);
    check("the Accountant cannot approve stock", !!(await as(ACC, `SELECT * FROM public.approve_requests(ARRAY[$1]::uuid[])`, [reqId])).error);
    check("the manager approves the stock request", !(await as(ID.mgrA1, `SELECT * FROM public.approve_requests(ARRAY[$1]::uuid[])`, [reqId])).error);
  }

  // ---- 9. Reports: the Accountant sees the whole business, the rep does not ----
  check(
    "accountant report scope is the whole business",
    (await one(`SELECT app_private.report_branch_scope(u) s FROM public.users u WHERE id = $1`, [ACC])).s === null,
  );
  check(
    "manager report scope stays their branch",
    (await one(`SELECT app_private.report_branch_scope(u) s FROM public.users u WHERE id = $1`, [ID.mgrA1])).s === ID.brA1,
  );

  // Leave the shared fixture as other suites expect: switch the Accountant off.
  await db.query(`UPDATE public.users SET status = 'inactive' WHERE id = $1`, [ACC]);

  console.log(`Phase 3 tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  phase3.result = { passed, failed: failures.length };
};
