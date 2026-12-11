-- Sales = money the Accountant confirmed (brief 4.2), in the reports too.
--
-- get_sales_report counted every completed order line as "sales", so a delivery showed
-- up as a sale at once, before the Accountant confirmed any money. It now returns:
--   * total / units / byDay / byChannel / byPerson: goods SUPPLIED (unchanged keys, so
--     older screens keep working), now leaving out lines still on the way (0066);
--   * confirmed: { total, byDay, byChannel, byPerson } — CONFIRMED SALES:
--       - customer payments the Accountant or Owner confirmed (not a rep confirming
--         their own old-flow collection), by payment date, counted for the rep who
--         collected it or else the customer's rep;
--       - walk-in / counter takings the Accountant confirmed, for whoever recorded them.
--     Money is not split by product, so with a product or category filter
--     "confirmed" is null and screens say so.
-- Nothing else changes.

CREATE OR REPLACE FUNCTION public.get_sales_report(
  p_from DATE, p_to DATE, p_product_id UUID DEFAULT NULL, p_category TEXT DEFAULT NULL, p_channel TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_branch UUID := app_private.report_branch_scope(v_actor);
  v_supplied JSONB;
  v_confirmed JSONB;
BEGIN
  WITH s AS (
    SELECT s.sale_date, s.quantity, s.quantity_returned,
           (s.quantity - s.quantity_returned) * s.unit_price - s.discount_amount AS value,
           COALESCE(c.channel, 'walk_in') AS channel, s.sales_rep_id, p.id AS product_id, p.category
      FROM public.sales s
      JOIN public.products p ON p.id = s.product_id
      LEFT JOIN public.customers c ON c.id = s.customer_id
     WHERE s.tenant_id = v_actor.tenant_id AND s.status = 'completed' AND NOT s.is_promo
       AND (s.money_status IS NULL OR s.money_status = 'confirmed')
       AND NOT s.awaiting_delivery
       AND s.sale_date BETWEEN p_from AND p_to
       AND (v_branch IS NULL OR s.branch_id = v_branch)
       AND (p_product_id IS NULL OR s.product_id = p_product_id)
       AND (p_category IS NULL OR p.category = p_category)
       AND (p_channel IS NULL OR COALESCE(c.channel, 'walk_in') = p_channel)
  )
  SELECT pg_catalog.jsonb_build_object(
    'total', COALESCE((SELECT SUM(value) FROM s), 0),
    'units', COALESCE((SELECT SUM(quantity - quantity_returned) FROM s), 0),
    'byDay', COALESCE((SELECT jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d)
                         FROM (SELECT sale_date d, SUM(value) v FROM s GROUP BY 1) x), '[]'::jsonb),
    'byChannel', COALESCE((SELECT jsonb_agg(jsonb_build_object('channel', ch, 'value', v, 'units', u) ORDER BY v DESC)
                         FROM (SELECT channel ch, SUM(value) v, SUM(quantity - quantity_returned) u FROM s GROUP BY 1) x), '[]'::jsonb),
    'byPerson', COALESCE((SELECT jsonb_agg(jsonb_build_object('userId', x.id, 'name', app_private.full_name(x.id), 'role', u.role, 'value', x.v, 'units', x.q) ORDER BY x.v DESC)
                         FROM (SELECT sales_rep_id id, SUM(value) v, SUM(quantity - quantity_returned) q FROM s GROUP BY 1) x
                         JOIN public.users u ON u.id = x.id), '[]'::jsonb)
  ) INTO v_supplied;

  IF p_product_id IS NULL AND p_category IS NULL THEN
    WITH m AS (
      -- Customer money the Accountant or Owner confirmed.
      SELECT cp.payment_date AS d, cp.amount AS value, c.channel AS channel,
             CASE WHEN ru.role = 'sales_rep' THEN cp.received_by ELSE c.assigned_rep_id END AS person
        FROM public.customer_payments cp
        JOIN public.customers c ON c.id = cp.customer_id
        LEFT JOIN public.users ru ON ru.id = cp.received_by
       WHERE cp.tenant_id = v_actor.tenant_id AND cp.status = 'confirmed'
         AND (cp.confirmed_by IS NULL OR cp.confirmed_by <> cp.received_by OR ru.role IN ('owner', 'accountant'))
         AND cp.payment_date BETWEEN p_from AND p_to
         AND (v_branch IS NULL OR cp.branch_id = v_branch)
         AND (p_channel IS NULL OR c.channel = p_channel)
      UNION ALL
      -- Walk-in and counter takings the Accountant confirmed.
      SELECT s.sale_date, (s.quantity - s.quantity_returned) * s.unit_price - s.discount_amount, 'walk_in', s.sales_rep_id
        FROM public.sales s
       WHERE s.tenant_id = v_actor.tenant_id AND s.customer_id IS NULL AND s.status = 'completed' AND NOT s.is_promo
         AND s.money_status = 'confirmed'
         AND s.sale_date BETWEEN p_from AND p_to
         AND (v_branch IS NULL OR s.branch_id = v_branch)
         AND (p_channel IS NULL OR p_channel = 'walk_in')
    )
    SELECT pg_catalog.jsonb_build_object(
      'total', COALESCE((SELECT SUM(value) FROM m), 0),
      'byDay', COALESCE((SELECT jsonb_agg(jsonb_build_object('date', d, 'value', v) ORDER BY d)
                           FROM (SELECT d, SUM(value) v FROM m GROUP BY 1) x), '[]'::jsonb),
      'byChannel', COALESCE((SELECT jsonb_agg(jsonb_build_object('channel', ch, 'value', v) ORDER BY v DESC)
                           FROM (SELECT channel ch, SUM(value) v FROM m GROUP BY 1) x), '[]'::jsonb),
      'byPerson', COALESCE((SELECT jsonb_agg(jsonb_build_object('userId', x.id, 'name', app_private.full_name(x.id), 'role', u.role, 'value', x.v) ORDER BY x.v DESC)
                           FROM (SELECT person id, SUM(value) v FROM m WHERE person IS NOT NULL GROUP BY 1) x
                           JOIN public.users u ON u.id = x.id), '[]'::jsonb)
    ) INTO v_confirmed;
  END IF;

  RETURN v_supplied || pg_catalog.jsonb_build_object('confirmed', v_confirmed);
END;
$$;
