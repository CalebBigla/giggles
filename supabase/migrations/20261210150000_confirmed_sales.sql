-- Phase 3c: confirmed sales. Money counts only once the Accountant (or Owner) confirms it.
--
-- 1. A rep's customer collection now waits for confirmation (status 'submitted')
--    instead of being credited at once. The customer's debt drops, and the money
--    counts as the rep's sales, only when the Accountant or Owner confirms it
--    (confirm_customer_payment, unchanged). Collections recorded before this
--    migration keep their status; they are still settled through rep hand-ins.
-- 2. Walk-in sales wait for confirmation too. The goods leave stock at once (as
--    before), but the sale carries money_status 'pending' until the Accountant or
--    Owner confirms the takings (confirm_walk_in_sale) or declines them with a reason
--    (decline_walk_in_sale). Only confirmed walk-ins count as sales in the app.
--    Walk-ins recorded before this migration have money_status NULL: they count as
--    they always did.
-- 3. The Accountant or Owner records money that lands in the company account against
--    a customer (record_received_payment). It is confirmed on recording, because the
--    person confirming money is the one recording it, and the customer's rep is told.
--
-- 4. A rep reads the payments on their own customers' accounts (read only).
-- 5. Storekeeper counter sales to walk-in buyers wait the same way, and the Sales
--    report counts walk-in takings only once confirmed.
--
-- Nothing is deleted; every change is audited and idempotent where it writes.

-- ----------------------------------------------------------------------------
-- 1. Walk-in money status on sales lines
-- ----------------------------------------------------------------------------
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS money_status TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS money_confirmed_at TIMESTAMPTZ;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS money_confirmed_by UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS money_decline_reason TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'sales_money_status_check') THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_money_status_check
      CHECK (money_status IS NULL OR money_status IN ('pending', 'confirmed', 'declined'));
  END IF;
END;
$$;
COMMENT ON COLUMN public.sales.money_status IS
  'Walk-in takings: pending until the Accountant or Owner confirms (confirmed) or declines them. NULL = not a walk-in, or recorded before Phase 3c';
COMMENT ON COLUMN public.sales.money_confirmed_at IS 'When the walk-in takings were confirmed or declined';
COMMENT ON COLUMN public.sales.money_confirmed_by IS 'The Accountant or Owner who confirmed or declined the walk-in takings';
COMMENT ON COLUMN public.sales.money_decline_reason IS 'Why the walk-in takings were declined';
CREATE INDEX IF NOT EXISTS idx_sales_money_pending ON public.sales (tenant_id, money_status) WHERE money_status = 'pending';

-- Walk-in sales notify the Accountant (and their recorder) under their own entity type.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_entity_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_entity_type_check
  CHECK (entity_type IN ('payment', 'customer_payment', 'onboarding', 'stock_request', 'approval_request', 'report_request',
                         'stock_exchange', 'customer_order', 'walk_in_sale'));

-- The new columns are written only by the RPCs below (the 0046 column grant predates them).
REVOKE INSERT (money_status, money_confirmed_at, money_confirmed_by, money_decline_reason) ON public.sales FROM authenticated;
REVOKE UPDATE (money_status, money_confirmed_at, money_confirmed_by, money_decline_reason) ON public.sales FROM authenticated;

-- ----------------------------------------------------------------------------
-- 2. Walk-in sales wait for the Accountant (body as 0048, plus money_status)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_sale(
  p_branch_id UUID,
  p_sale_date DATE,
  p_customer_id UUID,
  p_walk_in_name TEXT,
  p_walk_in_phone TEXT,
  p_items JSONB,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS SETOF public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_sale');
  v_branch public.branches;
  v_order UUID := gen_random_uuid();
  v_item JSONB;
  v_product public.products;
  v_is_promo BOOLEAN;
  v_qty INTEGER;
  v_gross NUMERIC;
  v_type TEXT;
  v_value NUMERIC;
  v_amount NUMERIC;
  v_paid_lines INTEGER := 0;
  v_total NUMERIC := 0;
  v_row public.sales;
  v_rows JSONB := '[]'::JSONB;
BEGIN
  IF v_prior IS NOT NULL THEN
    RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_prior);
    RETURN;
  END IF;
  IF v_actor.role = 'sales_rep' THEN
    PERFORM app_private.deny('Raise an order from the customer''s order book. Walk-in sales are recorded by the Owner or a manager.');
  END IF;
  IF v_actor.role NOT IN ('owner', 'manager') THEN PERFORM app_private.deny('You cannot record sales'); END IF;

  SELECT * INTO v_branch FROM public.branches WHERE id = p_branch_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND OR v_branch.status <> 'active' THEN PERFORM app_private.fail('Choose an active branch', 'branchId'); END IF;
  IF v_actor.role = 'manager' AND v_branch.id IS DISTINCT FROM v_actor.branch_id THEN
    PERFORM app_private.fail('You can only record sales for your own branch', 'branchId');
  END IF;
  IF p_sale_date IS NULL OR p_sale_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid sale date (not in the future)', 'saleDate');
  END IF;
  IF p_customer_id IS NOT NULL THEN
    PERFORM app_private.fail('Customer orders are raised by the customer''s sales rep from their order book', 'customerId');
  END IF;
  IF TRIM(COALESCE(p_walk_in_name, '')) = '' THEN
    PERFORM app_private.fail('Enter the walk-in customer''s name', 'walkInName');
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' OR pg_catalog.jsonb_array_length(p_items) = 0 THEN
    PERFORM app_private.fail('Add at least one product', 'items');
  END IF;

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM public.products
     WHERE id = NULLIF(v_item ->> 'product_id', '')::UUID AND tenant_id = v_actor.tenant_id;
    IF NOT FOUND THEN PERFORM app_private.fail('Select a product for every item', 'items'); END IF;
    IF v_product.status <> 'active' THEN PERFORM app_private.fail(v_product.name || ' is inactive', 'items'); END IF;

    v_is_promo := COALESCE((v_item ->> 'is_promo')::BOOLEAN, FALSE);
    IF v_is_promo <> (v_product.product_type = 'promo') THEN
      PERFORM app_private.fail(CASE WHEN v_is_promo
        THEN v_product.name || ' is not a promo item'
        ELSE v_product.name || ' is a promo item: add it as a promo item' END, 'items');
    END IF;

    v_qty := (v_item ->> 'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 OR (v_item ->> 'quantity')::NUMERIC <> v_qty THEN
      PERFORM app_private.fail('Enter a whole quantity above zero for ' || v_product.name, 'items');
    END IF;

    v_gross := v_qty * v_product.unit_price;
    v_type := NULLIF(v_item ->> 'discount_type', '');
    v_value := NULLIF(v_item ->> 'discount_value', '')::NUMERIC;
    IF v_value < 0 THEN PERFORM app_private.fail('A discount cannot be negative', 'items'); END IF;
    IF v_value IS NULL OR v_value = 0 THEN
      v_type := NULL;
      v_value := NULL;
    END IF;
    v_amount := 0;
    IF v_value IS NOT NULL THEN
      IF v_is_promo THEN PERFORM app_private.fail('Promo items are already free: remove the discount', 'items'); END IF;
      IF v_type = 'percent' THEN
        IF v_value > 100 THEN PERFORM app_private.fail('A discount cannot be more than 100%', 'items'); END IF;
        v_amount := ROUND(v_gross * v_value / 100, 2);
      ELSIF v_type = 'amount' THEN
        v_amount := ROUND(v_value, 2);
        IF v_amount > v_gross THEN PERFORM app_private.fail('The discount on ' || v_product.name || ' is more than the line total', 'items'); END IF;
      ELSE
        PERFORM app_private.fail('Choose a percentage or an amount for the discount', 'items');
      END IF;
    END IF;
    IF NOT v_is_promo THEN v_paid_lines := v_paid_lines + 1; END IF;

    INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, customer_id, order_id, quantity, unit_price,
                              sale_date, walk_in_name, walk_in_phone, status, discount_type, discount_value, discount_amount, is_promo,
                              money_status)
    VALUES (v_actor.tenant_id, 'SAL-' || gen_random_uuid()::TEXT, v_branch.id, v_actor.id, v_product.id, NULL, v_order,
            v_qty, v_product.unit_price, p_sale_date, TRIM(p_walk_in_name), NULLIF(TRIM(p_walk_in_phone), ''),
            'completed', v_type, v_value, v_amount, v_is_promo, 'pending')
    RETURNING * INTO v_row;
    v_total := v_total + v_gross - v_amount;
    v_rows := v_rows || pg_catalog.to_jsonb(v_row);
  END LOOP;

  IF v_paid_lines = 0 THEN PERFORM app_private.fail('Promo items go out with a sale: add a product being sold', 'items'); END IF;

  PERFORM app_private.notify_money_confirmers(v_actor.tenant_id, 'payment_awaiting_confirmation', 'walk_in_sale', v_order::TEXT,
    'Walk-in sale to ' || TRIM(p_walk_in_name) || ' (₦' || pg_catalog.to_char(v_total, 'FM999,999,999,990.00')
      || ') by ' || app_private.full_name(v_actor.id) || ' · awaiting your confirmation');
  PERFORM app_private.audit(v_actor, 'Walk-in sale recorded', TRIM(p_walk_in_name), 'sale', v_order::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_branch.id, 'orderId', v_order, 'amount', v_total, 'moneyStatus', 'pending'));
  PERFORM app_private.remember(p_idempotency_key, 'record_sale', v_rows);
  RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_rows);
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Confirm or decline walk-in takings (Accountant or Owner), per walk-in sale
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_walk_in_sale(p_order_id UUID, p_idempotency_key UUID DEFAULT NULL)
RETURNS SETOF public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'confirm_walk_in_sale');
  v_rows JSONB;
  v_first public.sales;
  v_total NUMERIC;
BEGIN
  IF v_prior IS NOT NULL THEN
    RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_prior);
    RETURN;
  END IF;
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can confirm money');
  END IF;
  PERFORM 1 FROM public.sales WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  SELECT * INTO v_first FROM public.sales
   WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id AND customer_id IS NULL
   ORDER BY created_at LIMIT 1;
  IF NOT FOUND THEN PERFORM app_private.fail('Walk-in sale not found'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sales WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id
                   AND money_status = 'pending') THEN
    PERFORM app_private.fail('Only walk-in sales awaiting confirmation can be confirmed');
  END IF;

  WITH done AS (
    UPDATE public.sales
       SET money_status = 'confirmed', money_confirmed_at = pg_catalog.now(), money_confirmed_by = v_actor.id,
           updated_at = pg_catalog.now()
     WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id AND money_status = 'pending'
    RETURNING *
  )
  SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(done)), SUM(CASE WHEN done.is_promo THEN 0 ELSE done.line_total END)
    INTO v_rows, v_total FROM done;

  PERFORM app_private.notify(v_first.tenant_id, v_first.sales_rep_id, 'payment_confirmed', 'walk_in_sale', p_order_id::TEXT,
    'Your walk-in sale to ' || COALESCE(v_first.walk_in_name, 'a walk-in customer') || ' was confirmed by '
      || app_private.money_confirmer_label(v_actor));
  PERFORM app_private.audit(v_actor, 'Walk-in sale confirmed', COALESCE(v_first.walk_in_name, ''), 'sale', p_order_id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_first.branch_id, 'orderId', p_order_id, 'amount', v_total,
      'confirmedByRole', v_actor.role));
  PERFORM app_private.remember(p_idempotency_key, 'confirm_walk_in_sale', v_rows);
  RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_walk_in_sale(p_order_id UUID, p_reason TEXT)
RETURNS SETOF public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_rows JSONB;
  v_first public.sales;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can decline money');
  END IF;
  PERFORM 1 FROM public.sales WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  SELECT * INTO v_first FROM public.sales
   WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id AND customer_id IS NULL
   ORDER BY created_at LIMIT 1;
  IF NOT FOUND THEN PERFORM app_private.fail('Walk-in sale not found'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sales WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id
                   AND money_status = 'pending') THEN
    PERFORM app_private.fail('Only walk-in sales awaiting confirmation can be declined');
  END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN PERFORM app_private.fail('A decline reason is required', 'reason'); END IF;

  WITH done AS (
    UPDATE public.sales
       SET money_status = 'declined', money_confirmed_at = pg_catalog.now(), money_confirmed_by = v_actor.id,
           money_decline_reason = TRIM(p_reason), updated_at = pg_catalog.now()
     WHERE order_id = p_order_id AND tenant_id = v_actor.tenant_id AND money_status = 'pending'
    RETURNING *
  )
  SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(done)) INTO v_rows FROM done;

  PERFORM app_private.notify(v_first.tenant_id, v_first.sales_rep_id, 'payment_declined', 'walk_in_sale', p_order_id::TEXT,
    'Your walk-in sale to ' || COALESCE(v_first.walk_in_name, 'a walk-in customer') || ' was declined: ' || TRIM(p_reason));
  PERFORM app_private.audit(v_actor, 'Walk-in sale declined', TRIM(p_reason), 'sale', p_order_id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_first.branch_id, 'orderId', p_order_id, 'declineReason', TRIM(p_reason)));
  RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_walk_in_sale(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decline_walk_in_sale(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_walk_in_sale(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_walk_in_sale(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. A rep's customer collection waits for the Accountant (body as 0047, but
--    status 'submitted' and the Accountant is told)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_customer_payment(
  p_customer_id UUID, p_amount NUMERIC, p_method TEXT, p_reference TEXT, p_payment_date DATE,
  p_order_id UUID, p_note TEXT, p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_customer public.customers;
  v_manager UUID;
  v_row public.customer_payments;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_customer_payment');
BEGIN
  IF v_prior IS NOT NULL THEN
    RETURN pg_catalog.jsonb_populate_record(NULL::public.customer_payments, v_prior);
  END IF;
  IF v_actor.role <> 'sales_rep' OR v_actor.branch_id IS NULL THEN
    PERFORM app_private.deny('Only sales representatives can record customer payments');
  END IF;
  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND OR v_customer.assigned_rep_id IS DISTINCT FROM v_actor.id THEN
    PERFORM app_private.fail('Choose one of your customers', 'customerId');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN PERFORM app_private.fail('Amount must be greater than zero', 'amount'); END IF;
  IF p_method NOT IN ('cash', 'transfer') THEN PERFORM app_private.fail('Choose a method', 'method'); END IF;
  IF p_method = 'transfer' AND TRIM(COALESCE(p_reference, '')) = '' THEN
    PERFORM app_private.fail('A transfer reference is required', 'reference');
  END IF;
  IF p_payment_date IS NULL OR p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid date (not in the future)', 'paymentDate');
  END IF;
  SELECT manager_id INTO v_manager FROM public.branches WHERE id = v_actor.branch_id;
  IF v_manager IS NULL THEN PERFORM app_private.fail('A branch manager must be assigned first'); END IF;

  INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference,
                                        received_by, order_id, payment_date, status, submitted_at, note)
  VALUES (v_actor.tenant_id, v_customer.id, v_actor.branch_id, v_manager, p_amount, p_method, NULLIF(TRIM(p_reference), ''),
          v_actor.id, p_order_id, p_payment_date, 'submitted', pg_catalog.now(), NULLIF(TRIM(p_note), ''))
  RETURNING * INTO v_row;

  PERFORM app_private.notify_money_confirmers(v_row.tenant_id, 'payment_awaiting_confirmation', 'customer_payment', v_row.id::TEXT,
    app_private.full_name(v_actor.id) || ' collected ₦' || pg_catalog.to_char(v_row.amount, 'FM999,999,999,990.00')
      || ' ' || v_row.method || ' from ' || v_customer.name || ' · awaiting your confirmation');
  PERFORM app_private.audit(v_actor, 'Customer payment recorded', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'salesRepId', v_actor.id,
      'managerId', v_manager, 'amount', v_row.amount, 'paymentMethod', v_row.method, 'status', v_row.status));
  PERFORM app_private.remember(p_idempotency_key, 'record_customer_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. The Accountant (or Owner) records money received in the company account
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_received_payment(
  p_customer_id UUID, p_amount NUMERIC, p_method TEXT, p_reference TEXT, p_payment_date DATE, p_note TEXT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_customer public.customers;
  v_manager UUID;
  v_row public.customer_payments;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_received_payment');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.customer_payments, v_prior); END IF;
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner records money received in the company account');
  END IF;
  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND THEN PERFORM app_private.fail('Choose a customer', 'customerId'); END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN PERFORM app_private.fail('Amount must be greater than zero', 'amount'); END IF;
  IF p_method NOT IN ('cash', 'transfer') THEN PERFORM app_private.fail('Choose a method', 'method'); END IF;
  IF p_method = 'transfer' AND TRIM(COALESCE(p_reference, '')) = '' THEN
    PERFORM app_private.fail('A bank reference is required for a transfer', 'reference');
  END IF;
  IF p_payment_date IS NULL OR p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid date (not in the future)', 'paymentDate');
  END IF;
  SELECT COALESCE(b.manager_id, (SELECT u.id FROM public.users u WHERE u.tenant_id = v_actor.tenant_id AND u.role = 'owner'
                                  ORDER BY u.created_at LIMIT 1))
    INTO v_manager FROM public.branches b WHERE b.id = v_customer.branch_id;
  IF v_manager IS NULL THEN PERFORM app_private.fail('The customer''s branch is missing'); END IF;

  INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference,
                                        received_by, order_id, payment_date, status, submitted_at, note,
                                        confirmed_at, confirmed_by)
  VALUES (v_actor.tenant_id, v_customer.id, v_customer.branch_id, v_manager, p_amount, p_method, NULLIF(TRIM(p_reference), ''),
          v_actor.id, NULL, p_payment_date, 'confirmed', pg_catalog.now(), NULLIF(TRIM(p_note), ''),
          pg_catalog.now(), v_actor.id)
  RETURNING * INTO v_row;

  IF v_customer.assigned_rep_id IS NOT NULL THEN
    PERFORM app_private.notify(v_row.tenant_id, v_customer.assigned_rep_id, 'payment_confirmed', 'customer_payment', v_row.id::TEXT,
      v_customer.name || ' paid ₦' || pg_catalog.to_char(v_row.amount, 'FM999,999,999,990.00') || ' by ' || v_row.method
        || ', confirmed by ' || app_private.money_confirmer_label(v_actor));
  END IF;
  PERFORM app_private.audit(v_actor, 'Customer payment received', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method, 'reference', v_row.reference, 'confirmedByRole', v_actor.role));
  PERFORM app_private.remember(p_idempotency_key, 'record_received_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.record_received_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_received_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. A rep reads the payments on their own customers' accounts (read only), so they
--    see money the Accountant recorded or confirmed for those customers.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS customer_payments_rep_customers ON public.customer_payments;
CREATE POLICY customer_payments_rep_customers ON public.customer_payments AS PERMISSIVE
  FOR SELECT TO authenticated
  USING (public.get_user_role() = 'sales_rep'
         AND tenant_id = public.get_user_tenant_id()
         AND EXISTS (SELECT 1 FROM public.customers c
                      WHERE c.id = customer_payments.customer_id AND c.assigned_rep_id = (SELECT auth.uid())));

-- ----------------------------------------------------------------------------
-- 7. Storekeeper counter sales to a walk-in buyer wait for the Accountant too
--    (body as 0055, plus money_status and the notice). Sales to an account customer
--    are debt, as before.
-- ----------------------------------------------------------------------------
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
                              sale_date, walk_in_name, walk_in_phone, status, discount_type, discount_value, discount_amount, is_promo,
                              money_status)
    VALUES (v_actor.tenant_id, 'SAL-' || gen_random_uuid()::TEXT, v_actor.branch_id, v_actor.id, v_product.id,
            v_customer.id, v_order, v_qty, v_product.unit_price, p_sale_date,
            CASE WHEN v_customer.id IS NULL THEN TRIM(p_walk_in_name) END,
            CASE WHEN v_customer.id IS NULL THEN NULLIF(TRIM(p_walk_in_phone), '') END,
            'completed', NULL, NULL, 0, FALSE, CASE WHEN v_customer.id IS NULL THEN 'pending' END)
    RETURNING * INTO v_row;
    v_total := v_total + v_row.quantity * v_row.unit_price;
    v_rows := v_rows || pg_catalog.to_jsonb(v_row);
  END LOOP;
  PERFORM pg_catalog.set_config('app.warehouse_sale', 'off', TRUE);

  IF v_customer.id IS NULL THEN
    PERFORM app_private.notify_money_confirmers(v_actor.tenant_id, 'payment_awaiting_confirmation', 'walk_in_sale', v_order::TEXT,
      'Counter sale to ' || TRIM(p_walk_in_name) || ' (₦' || pg_catalog.to_char(v_total, 'FM999,999,999,990.00')
        || ') by ' || app_private.full_name(v_actor.id) || ' · awaiting your confirmation');
  END IF;
  PERFORM app_private.audit(v_actor, 'Warehouse sale recorded', COALESCE(v_customer.name, TRIM(p_walk_in_name)), 'sale', v_order::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_actor.branch_id, 'customerId', v_customer.id, 'total', v_total));
  PERFORM app_private.remember(p_idempotency_key, 'record_warehouse_sale', v_rows);
  RETURN QUERY SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.sales, v_rows);
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. The Sales report counts walk-in takings only once confirmed (body as 0055,
--    plus one condition). Product reports count goods out, so they are unchanged.
-- ----------------------------------------------------------------------------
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
         AND (s.money_status IS NULL OR s.money_status = 'confirmed')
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
