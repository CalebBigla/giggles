-- Sales trigger: same rules as before, plus storekeeper sales from their own branch stock.
CREATE OR REPLACE FUNCTION public.process_sale_inventory()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_role TEXT := public.get_user_role();
BEGIN
  IF NEW.status = 'completed'
     AND (TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.status <> 'completed')) THEN
    IF auth.uid() IS NULL OR NEW.tenant_id IS DISTINCT FROM public.get_user_tenant_id() THEN
      RAISE EXCEPTION 'Not authorized to complete this sale.' USING ERRCODE = '42501';
    END IF;
    NEW.quantity_from_rep_stock := 0;

    IF NEW.exchange_id IS NOT NULL THEN
      IF v_role IS DISTINCT FROM 'storekeeper' OR NEW.branch_id IS DISTINCT FROM public.get_user_branch_id() THEN
        RAISE EXCEPTION 'Not authorized to complete this sale.' USING ERRCODE = '42501';
      END IF;
      PERFORM app_private.apply_stock(
        NEW.tenant_id, NEW.branch_id, NEW.product_id, -NEW.quantity,
        'exchange_issue', 'sale', NEW.id::TEXT, auth.uid(), 'Replacement for exchange ' || NEW.exchange_id);
      RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.status = 'pending' THEN
      IF v_role IS DISTINCT FROM 'storekeeper' OR NEW.branch_id IS DISTINCT FROM public.get_user_branch_id()
         OR pg_catalog.current_setting('app.fulfilling_order', TRUE) IS DISTINCT FROM NEW.order_id::TEXT THEN
        RAISE EXCEPTION 'Not authorized to complete this sale.' USING ERRCODE = '42501';
      END IF;
      PERFORM app_private.apply_stock(
        NEW.tenant_id, NEW.branch_id, NEW.product_id, -NEW.quantity,
        CASE WHEN NEW.is_promo THEN 'promo' ELSE 'sale' END, 'sale', NEW.id::TEXT, auth.uid(),
        'Order ' || COALESCE((SELECT code FROM public.customer_orders WHERE id = NEW.order_id), '') || ' for '
          || app_private.full_name(NEW.sales_rep_id));
      RETURN NEW;
    END IF;

    IF v_role IS DISTINCT FROM 'owner'
       AND NOT (v_role = 'manager' AND NEW.branch_id = public.get_user_branch_id()
                AND NEW.customer_id IS NULL AND NEW.sales_rep_id = auth.uid())
       AND NOT (v_role = 'storekeeper' AND NEW.branch_id = public.get_user_branch_id()
                AND NEW.sales_rep_id = auth.uid()
                AND pg_catalog.current_setting('app.warehouse_sale', TRUE) = 'on') THEN
      RAISE EXCEPTION 'Not authorized to complete this sale.' USING ERRCODE = '42501';
    END IF;
    PERFORM app_private.apply_stock(
      NEW.tenant_id, NEW.branch_id, NEW.product_id, -NEW.quantity,
      CASE WHEN NEW.is_promo THEN 'promo' ELSE 'sale' END, 'sale', NEW.id::TEXT, NEW.sales_rep_id);
  ELSIF TG_OP = 'INSERT' THEN
    NEW.quantity_from_rep_stock := 0;
  END IF;
  RETURN NEW;
END;
$function$;

-- Storekeeper sale from central stock: to a branch customer or a walk-in buyer.
-- p_items: [{ product_id, quantity }] at list price (no discounts or promo here).
CREATE OR REPLACE FUNCTION public.record_warehouse_sale(
  p_sale_date DATE, p_customer_id UUID, p_walk_in_name TEXT, p_walk_in_phone TEXT, p_items JSONB,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS SETOF public.sales
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_warehouse_sale');
  v_customer public.customers;
  v_order UUID := gen_random_uuid();
  v_item JSONB;
  v_product public.products;
  v_qty INTEGER;
  v_row public.sales;
  v_rows JSONB := '[]'::JSONB;
  v_total NUMERIC := 0;
BEGIN
  IF v_prior IS NOT NULL THEN
    RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_prior);
    RETURN;
  END IF;
  IF v_actor.role <> 'storekeeper' OR v_actor.branch_id IS NULL THEN PERFORM app_private.deny('Only the storekeeper records warehouse sales'); END IF;
  IF p_sale_date IS NULL OR p_sale_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid sale date (not in the future)', 'saleDate');
  END IF;
  IF p_customer_id IS NOT NULL THEN
    SELECT * INTO v_customer FROM public.customers
     WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id AND branch_id = v_actor.branch_id;
    IF NOT FOUND OR v_customer.status <> 'active' THEN PERFORM app_private.fail('Choose an active customer', 'customerId'); END IF;
  ELSIF TRIM(COALESCE(p_walk_in_name, '')) = '' THEN
    PERFORM app_private.fail('Choose a customer or enter the buyer''s name', 'customerId');
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' OR pg_catalog.jsonb_array_length(p_items) = 0 THEN
    PERFORM app_private.fail('Add at least one product', 'items');
  END IF;

  PERFORM pg_catalog.set_config('app.warehouse_sale', 'on', TRUE);
  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM public.products
     WHERE id = NULLIF(v_item ->> 'product_id', '')::UUID AND tenant_id = v_actor.tenant_id;
    IF NOT FOUND THEN PERFORM app_private.fail('Select a product for every item', 'items'); END IF;
    IF v_product.status <> 'active' OR v_product.product_type = 'promo' THEN
      PERFORM app_private.fail(v_product.name || ' cannot be sold here', 'items');
    END IF;
    v_qty := (v_item ->> 'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 OR (v_item ->> 'quantity')::NUMERIC <> v_qty THEN
      PERFORM app_private.fail('Enter a whole quantity above zero for ' || v_product.name, 'items');
    END IF;
    INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, customer_id, order_id, quantity, unit_price,
                              sale_date, walk_in_name, walk_in_phone, status, discount_type, discount_value, discount_amount, is_promo)
    VALUES (v_actor.tenant_id, 'SAL-' || gen_random_uuid()::TEXT, v_actor.branch_id, v_actor.id, v_product.id,
            v_customer.id, v_order, v_qty, v_product.unit_price, p_sale_date,
            CASE WHEN v_customer.id IS NULL THEN TRIM(p_walk_in_name) END,
            CASE WHEN v_customer.id IS NULL THEN NULLIF(TRIM(p_walk_in_phone), '') END,
            'completed', NULL, NULL, 0, FALSE)
    RETURNING * INTO v_row;
    v_total := v_total + v_row.quantity * v_row.unit_price;
    v_rows := v_rows || pg_catalog.to_jsonb(v_row);
  END LOOP;
  PERFORM pg_catalog.set_config('app.warehouse_sale', 'off', TRUE);

  PERFORM app_private.audit(v_actor, 'Warehouse sale recorded', COALESCE(v_customer.name, TRIM(p_walk_in_name)), 'sale', v_order::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_actor.branch_id, 'customerId', v_customer.id, 'total', v_total));
  PERFORM app_private.remember(p_idempotency_key, 'record_warehouse_sale', v_rows);
  RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_rows);
END;
$$;

-- Storekeeper takes a customer payment; it waits for manager (cash) or owner (transfer).
CREATE OR REPLACE FUNCTION public.record_warehouse_payment(
  p_customer_id UUID, p_amount NUMERIC, p_method TEXT, p_reference TEXT, p_payment_date DATE, p_note TEXT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.customer_payments
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_customer public.customers;
  v_manager UUID;
  v_row public.customer_payments;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_warehouse_payment');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.customer_payments, v_prior); END IF;
  IF v_actor.role <> 'storekeeper' OR v_actor.branch_id IS NULL THEN PERFORM app_private.deny('Only the storekeeper records warehouse payments'); END IF;
  SELECT * INTO v_customer FROM public.customers
   WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id AND branch_id = v_actor.branch_id;
  IF NOT FOUND THEN PERFORM app_private.fail('Choose a customer', 'customerId'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN PERFORM app_private.fail('Amount must be greater than zero', 'amount'); END IF;
  IF p_method NOT IN ('cash', 'transfer') THEN PERFORM app_private.fail('Choose a method', 'method'); END IF;
  IF p_method = 'transfer' AND TRIM(COALESCE(p_reference, '')) = '' THEN PERFORM app_private.fail('A transfer reference is required', 'reference'); END IF;
  IF p_payment_date IS NULL OR p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid date (not in the future)', 'paymentDate');
  END IF;
  SELECT manager_id INTO v_manager FROM public.branches WHERE id = v_actor.branch_id;
  IF v_manager IS NULL THEN PERFORM app_private.fail('A branch manager must be assigned first'); END IF;

  INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference,
                                        received_by, order_id, payment_date, status, submitted_at, note)
  VALUES (v_actor.tenant_id, v_customer.id, v_actor.branch_id, v_manager, p_amount, p_method, NULLIF(TRIM(p_reference), ''),
          v_actor.id, NULL, p_payment_date, 'submitted', pg_catalog.now(), NULLIF(TRIM(p_note), ''))
  RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_manager, 'payment_submitted', 'customer_payment', v_row.id::TEXT,
    'Warehouse payment from ' || v_customer.name || ' awaits confirmation');
  PERFORM app_private.audit(v_actor, 'Warehouse payment recorded', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method));
  PERFORM app_private.remember(p_idempotency_key, 'record_warehouse_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;

-- Shared scope for the two reports: owner sees the business, a manager their branch.
CREATE OR REPLACE FUNCTION app_private.report_branch_scope(p_actor public.users)
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_actor.role = 'owner' THEN RETURN NULL; END IF;
  IF p_actor.role = 'manager' AND p_actor.branch_id IS NOT NULL THEN RETURN p_actor.branch_id; END IF;
  PERFORM app_private.deny('Reports are for the Owner and managers');
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_sales_report(
  p_from DATE, p_to DATE, p_product_id UUID DEFAULT NULL, p_category TEXT DEFAULT NULL, p_channel TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_branch UUID := app_private.report_branch_scope(v_actor);
BEGIN
  RETURN (
    WITH s AS (
      SELECT s.sale_date, s.quantity, s.quantity_returned,
             (s.quantity - s.quantity_returned) * s.unit_price - s.discount_amount AS value,
             COALESCE(c.channel, 'walk_in') AS channel, s.sales_rep_id, p.id AS product_id, p.category
        FROM public.sales s
        JOIN public.products p ON p.id = s.product_id
        LEFT JOIN public.customers c ON c.id = s.customer_id
       WHERE s.tenant_id = v_actor.tenant_id AND s.status = 'completed' AND NOT s.is_promo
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
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_product_report(
  p_from DATE, p_to DATE, p_product_id UUID DEFAULT NULL, p_category TEXT DEFAULT NULL, p_channel TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_branch UUID := app_private.report_branch_scope(v_actor);
BEGIN
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'productId', p.id, 'name', p.name, 'sku', p.sku, 'category', p.category,
      'unitsSold', COALESCE(sold.units, 0), 'valueSold', COALESCE(sold.value, 0),
      'stockIn', COALESCE(mv.stock_in, 0), 'stockOut', COALESCE(mv.stock_out, 0),
      'onHand', COALESCE(inv.on_hand, 0)) ORDER BY COALESCE(sold.value, 0) DESC, p.name)
      FROM public.products p
      LEFT JOIN LATERAL (
        SELECT SUM(s.quantity - s.quantity_returned) units,
               SUM((s.quantity - s.quantity_returned) * s.unit_price - s.discount_amount) value
          FROM public.sales s LEFT JOIN public.customers c ON c.id = s.customer_id
         WHERE s.product_id = p.id AND s.status = 'completed' AND NOT s.is_promo
           AND s.sale_date BETWEEN p_from AND p_to
           AND (v_branch IS NULL OR s.branch_id = v_branch)
           AND (p_channel IS NULL OR COALESCE(c.channel, 'walk_in') = p_channel)
      ) sold ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(GREATEST(m.quantity, 0)) stock_in, SUM(GREATEST(-m.quantity, 0)) stock_out
          FROM public.inventory_movements m
         WHERE m.product_id = p.id AND (v_branch IS NULL OR m.branch_id = v_branch)
           AND m.created_at::DATE BETWEEN p_from AND p_to
      ) mv ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(i.quantity_on_hand) on_hand FROM public.inventory_records i
         WHERE i.product_id = p.id AND (v_branch IS NULL OR i.branch_id = v_branch)
      ) inv ON TRUE
     WHERE p.tenant_id = v_actor.tenant_id
       AND (p_product_id IS NULL OR p.id = p_product_id)
       AND (p_category IS NULL OR p.category = p_category)
  ), '[]'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_warehouse_sale(DATE, UUID, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_warehouse_sale(DATE, UUID, TEXT, TEXT, JSONB, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.record_warehouse_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_warehouse_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_sales_report(DATE, DATE, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_report(DATE, DATE, UUID, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_product_report(DATE, DATE, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_product_report(DATE, DATE, UUID, TEXT, TEXT) TO authenticated;