// Phase 3 flow (0066): orders are raised inside an open visit. Test setup only:
// before a test raises an order, open a visit for that rep at that customer, and
// check it out again afterwards so later visit tests start clean.
module.exports.withVisit = (db, as) => async (userId, sql, params = []) => {
  if (!/place_customer_order/.test(sql) || !params[0]) return as(userId, sql, params);
  const opened = (await db.query(
    `INSERT INTO public.customer_visits (tenant_id, branch_id, customer_id, rep_id, check_in_at, note)
     SELECT c.tenant_id, u.branch_id, c.id, u.id, now(), 'test setup' FROM public.customers c, public.users u
      WHERE c.id = $1 AND u.id = $2
        AND NOT EXISTS (SELECT 1 FROM public.customer_visits v WHERE v.rep_id = u.id AND v.check_out_at IS NULL)
     RETURNING id`, [params[0], userId])).rows[0];
  try {
    return await as(userId, sql, params);
  } finally {
    if (opened) await db.query(`UPDATE public.customer_visits SET check_out_at = now() WHERE id = $1`, [opened.id]);
  }
};
