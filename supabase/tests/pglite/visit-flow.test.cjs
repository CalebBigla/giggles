// Visit flow checks (migration 20261211150000): both clocks on check-in and check-out,
// the "cash only" outcome, and visits left open closed at the end of their day.
module.exports = async function visitFlow(db, { ID }) {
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
  const fails = (name, r, text) =>
    check(
      name,
      !!r.error && (!text || r.error.message.includes(text)),
      r.error ? r.error.message : "was allowed",
    );

  // Start clean: no open visits for the two reps used here.
  await db.query(
    `UPDATE public.customer_visits SET check_out_at = now() WHERE check_out_at IS NULL AND rep_id IN ($1, $2)`,
    [ID.repA1, ID.repA2],
  );
  const custs = (
    await db.query(
      `SELECT id FROM public.customers WHERE assigned_rep_id = $1 AND status = 'active' ORDER BY created_at LIMIT 2`,
      [ID.repA1],
    )
  ).rows;
  check("setup: rep A1 has two customers", custs.length === 2);
  const [c1, c2] = custs.map((c) => c.id);

  // ---- 1. Both clocks ----
  const device = "2020-01-01T08:00:00Z"; // a device clock far behind
  const v = allowed(
    "check-in: with the device time",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_in_visit($1, null, null, null, $2::timestamptz, null)`,
      [c1, device],
    ),
  );
  check(
    "check-in: device time kept",
    v && new Date(v.check_in_device_at).toISOString() === new Date(device).toISOString(),
  );
  check(
    "check-in: server time kept",
    v && v.check_in_received_at && new Date(v.check_in_received_at) > new Date(device),
  );
  check("check-in: no location written", v && v.check_in_lat === null && v.check_in_lng === null);
  fails(
    "check-out: an unknown outcome is refused",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1, null, null, 'sold', null, now(), null)`,
      [v.id],
    ),
    "outcome",
  );
  const out = allowed(
    "check-out: cash only",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1, null, null, 'cash_only', 'Collected only', now(), null)`,
      [v.id],
    ),
  );
  check(
    "check-out: both clocks kept",
    out && out.check_out_device_at && out.check_out_received_at && out.outcome === "cash_only",
  );
  check("check-out: not flagged", out && out.auto_closed === false);

  // ---- 2. Left open: closed at the end of its day ----
  const stale = await one(
    `INSERT INTO public.customer_visits (tenant_id, branch_id, customer_id, rep_id, check_in_at)
     SELECT c.tenant_id, c.branch_id, c.id, $2, now() - interval '2 days' FROM public.customers c WHERE c.id = $1
     RETURNING id`,
    [c1, ID.repA1],
  );
  const again = allowed(
    "stale: the next check-in is not blocked",
    await as(ID.repA1, `SELECT * FROM public.check_in_visit($1, null, null, null, now(), null)`, [
      c2,
    ]),
  );
  const closed = await one(`SELECT * FROM public.customer_visits WHERE id = $1`, [stale.id]);
  check("stale: closed and flagged", closed.auto_closed === true && closed.check_out_at !== null);
  const sameDay = await one(
    `SELECT (check_in_at AT TIME ZONE 'Africa/Lagos')::date = (check_out_at AT TIME ZONE 'Africa/Lagos')::date ok
       FROM public.customer_visits WHERE id = $1`,
    [stale.id],
  );
  check("stale: closed on the day it started", sameDay.ok === true);
  fails(
    "stale: cannot be checked out again",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1, null, null, 'no_order', null, now(), null)`,
      [stale.id],
    ),
    "end of its day",
  );
  fails(
    "today's open visit still blocks a second check-in",
    await as(ID.repA1, `SELECT * FROM public.check_in_visit($1, null, null, null, now(), null)`, [
      c1,
    ]),
    "Check out",
  );
  allowed(
    "today's visit checks out",
    await as(
      ID.repA1,
      `SELECT * FROM public.check_out_visit($1, null, null, 'no_order', null, now(), null)`,
      [again.id],
    ),
  );

  // ---- 3. close_stale_visits(): managers for the business, reps for themselves ----
  // Rep A2 has no customers in the seed: lend them one of A1's for this check.
  const c3 = c1;
  await db.query(`UPDATE public.customers SET assigned_rep_id = $2 WHERE id = $1`, [c3, ID.repA2]);
  {
    const s2 = await one(
      `INSERT INTO public.customer_visits (tenant_id, branch_id, customer_id, rep_id, check_in_at)
       SELECT c.tenant_id, c.branch_id, c.id, $2, now() - interval '3 days' FROM public.customers c WHERE c.id = $1
       RETURNING id`,
      [c3, ID.repA2],
    );
    const rep1 = await as(ID.repA1, `SELECT public.close_stale_visits() n`);
    check(
      "close: another rep's visit is not theirs to close",
      rep1.rows?.[0]?.n === 0,
      JSON.stringify(rep1),
    );
    const sk = await as(ID.skA1, `SELECT public.close_stale_visits() n`);
    check("close: a storekeeper closes nothing", sk.rows?.[0]?.n === 0, JSON.stringify(sk));
    const mgr = await as(ID.mgrA1, `SELECT public.close_stale_visits() n`);
    check("close: the manager closes it", mgr.rows?.[0]?.n >= 1, JSON.stringify(mgr));
    check(
      "close: flagged",
      (await one(`SELECT auto_closed FROM public.customer_visits WHERE id = $1`, [s2.id]))
        .auto_closed === true,
    );
  }
  await db.query(`UPDATE public.customers SET assigned_rep_id = $2 WHERE id = $1`, [c3, ID.repA1]);

  // ---- 4. An inactive customer cannot be visited ----
  await db.query(`UPDATE public.customers SET status = 'inactive' WHERE id = $1`, [c2]);
  fails(
    "inactive customer: refused",
    await as(ID.repA1, `SELECT * FROM public.check_in_visit($1, null, null, null, now(), null)`, [
      c2,
    ]),
    "not active",
  );
  await db.query(`UPDATE public.customers SET status = 'active' WHERE id = $1`, [c2]);

  console.log(`Visit flow tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  - " + f);
  visitFlow.result = { passed, failed: failures.length };
};
