-- Phase 3: the agreed flow (Caleb, 10 Dec 2026; brief 4.1, 4.3, 4.4)
--
-- visit → order (inside the visit) → storekeeper fulfils (on the way, not a debt)
-- → rep taps Delivered (supplied: debt + the Accountant's Pending)
-- → rep collects cash (With rep) → rep remits it (Remitted) → Accountant confirms
-- (confirmed sales; the debt goes down). Transfers go straight into the company
-- account and only the Accountant records them.
--
-- 1. customer_orders.visit_id: an order can only be raised inside the rep's open
--    visit at that customer (a trigger fills and checks it).
-- 2. sales.awaiting_delivery / delivered_at: fulfilled order lines are on the way;
--    they become supplied when the rep taps Delivered (acknowledge_customer_order).
-- 3. customer_payments status 'collected' (With rep) and remitted_at; a rep records
--    cash only, and remit_cash_to_accountant hands it over ('submitted').
-- Nothing is deleted. Existing data: lines of orders that are fulfilled but not yet
-- acknowledged become "on the way"; every other row keeps its meaning.

-- ----------------------------------------------------------------------------
-- 1. Orders are raised inside a visit
-- ----------------------------------------------------------------------------
ALTER TABLE public.customer_orders ADD COLUMN IF NOT EXISTS visit_id UUID REFERENCES public.customer_visits(id);
COMMENT ON COLUMN public.customer_orders.visit_id IS 'The visit the order was raised in (required from Phase 3; NULL on older orders)';
CREATE INDEX IF NOT EXISTS idx_customer_orders_visit ON public.customer_orders (visit_id);

CREATE OR REPLACE FUNCTION app_private.order_inside_visit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF NEW.visit_id IS NULL THEN
    SELECT id INTO NEW.visit_id FROM public.customer_visits
     WHERE rep_id = NEW.rep_id AND customer_id = NEW.customer_id AND check_out_at IS NULL
     ORDER BY check_in_at DESC LIMIT 1;
  END IF;
  IF NEW.visit_id IS NULL THEN
    PERFORM app_private.fail('Check in at this customer first. Orders are raised inside a visit', 'customerId');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.order_inside_visit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS customer_orders_inside_visit ON public.customer_orders;
CREATE TRIGGER customer_orders_inside_visit BEFORE INSERT ON public.customer_orders
  FOR EACH ROW EXECUTE FUNCTION app_private.order_inside_visit();

-- ----------------------------------------------------------------------------
-- 2. Debt starts at delivery
-- ----------------------------------------------------------------------------
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS awaiting_delivery BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
COMMENT ON COLUMN public.sales.awaiting_delivery IS
  'Order line fulfilled by the storekeeper but not yet delivered: not a debt, not supplied';
COMMENT ON COLUMN public.sales.delivered_at IS 'When the rep confirmed delivery of this order line';
CREATE INDEX IF NOT EXISTS idx_sales_awaiting_delivery ON public.sales (order_id) WHERE awaiting_delivery;
REVOKE INSERT (awaiting_delivery, delivered_at) ON public.sales FROM authenticated;
REVOKE UPDATE (awaiting_delivery, delivered_at) ON public.sales FROM authenticated;

-- Existing data: fulfilled, not yet acknowledged orders are on the way; acknowledged
-- ones were delivered when they were acknowledged.
UPDATE public.sales s SET awaiting_delivery = TRUE
  FROM public.customer_orders o
 WHERE s.order_id = o.id AND o.status = 'fulfilled' AND s.status = 'completed' AND NOT s.awaiting_delivery;
UPDATE public.sales s SET delivered_at = o.acknowledged_at
  FROM public.customer_orders o
 WHERE s.order_id = o.id AND o.status = 'acknowledged' AND s.delivered_at IS NULL;

-- Fulfilment (fulfil_customer_order marks its lines with app.fulfilling_order) puts
-- the lines on the way instead of on the customer's account.
CREATE OR REPLACE FUNCTION app_private.order_line_on_the_way()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status = 'pending' AND NEW.order_id IS NOT NULL
     AND pg_catalog.current_setting('app.fulfilling_order', TRUE) = NEW.order_id::TEXT THEN
    NEW.awaiting_delivery := TRUE;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.order_line_on_the_way() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sales_order_line_on_the_way ON public.sales;
CREATE TRIGGER sales_order_line_on_the_way BEFORE UPDATE OF status ON public.sales
  FOR EACH ROW EXECUTE FUNCTION app_private.order_line_on_the_way();

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'payment_awaiting_acknowledgement', 'payment_awaiting_confirmation',
    'payment_confirmed', 'payment_declined',
    'onboarding_submitted', 'onboarding_approved', 'onboarding_rejected',
    'guarantor_completed',
    'stock_request_submitted', 'stock_request_approved',
    'stock_request_rejected', 'stock_request_fulfilled',
    'approval_requested', 'approval_approved', 'approval_rejected',
    'report_requested', 'report_approved', 'report_rejected',
    'exchange_requested', 'exchange_approved', 'exchange_rejected', 'exchange_fulfilled',
    'order_submitted', 'order_fulfilled', 'order_cancelled', 'order_voided', 'order_price_changed',
    'order_delivered'
  ));

-- The rep taps Delivered: the lines become supplied today (debt and ageing start),
-- and the Accountant sees the value as Pending.
CREATE OR REPLACE FUNCTION public.acknowledge_customer_order(p_order_id UUID)
RETURNS public.customer_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_order public.customer_orders;
  v_today DATE := app_private.today(v_actor.tenant_id);
  v_value NUMERIC;
  v_customer TEXT;
BEGIN
  SELECT * INTO v_order FROM public.customer_orders WHERE id = p_order_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Order not found'); END IF;
  IF v_actor.role <> 'sales_rep' OR v_order.rep_id <> v_actor.id THEN
    PERFORM app_private.deny('Only the sales rep who raised the order can confirm delivery');
  END IF;
  IF v_order.status = 'acknowledged' THEN PERFORM app_private.fail(v_order.code || ' was already delivered'); END IF;
  IF v_order.status <> 'fulfilled' THEN
    PERFORM app_private.fail('You can confirm delivery once the storekeeper fulfils the order');
  END IF;

  UPDATE public.sales
     SET awaiting_delivery = FALSE, delivered_at = pg_catalog.now(), sale_date = v_today, updated_at = pg_catalog.now()
   WHERE order_id = v_order.id AND status = 'completed';
  SELECT COALESCE(SUM(quantity * unit_price - COALESCE(discount_amount, 0)), 0) INTO v_value
    FROM public.sales WHERE order_id = v_order.id AND status = 'completed' AND NOT is_promo;
  SELECT name INTO v_customer FROM public.customers WHERE id = v_order.customer_id;

  UPDATE public.customer_orders
     SET status = 'acknowledged', acknowledged_at = pg_catalog.now(), acknowledged_by = v_actor.id, updated_at = pg_catalog.now()
   WHERE id = v_order.id RETURNING * INTO v_order;

  PERFORM app_private.notify_money_confirmers(v_order.tenant_id, 'order_delivered', 'customer_order', v_order.id::TEXT,
    app_private.full_name(v_actor.id) || ' delivered ' || v_order.code || ' to ' || v_customer
      || ' · ₦' || pg_catalog.to_char(v_value, 'FM999,999,999,990.00') || ' now owed');
  PERFORM app_private.audit(v_actor, 'Order delivered', v_order.code || ' · ' || v_customer,
    'order', v_order.id::TEXT, pg_catalog.jsonb_build_object('branchId', v_order.branch_id, 'customerId', v_order.customer_id,
      'salesRepId', v_order.rep_id, 'orderId', v_order.id, 'amount', v_value));
  RETURN v_order;
END;
$$;
GRANT EXECUTE ON FUNCTION public.acknowledge_customer_order(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Cash: With rep → Remitted → Confirmed
-- ----------------------------------------------------------------------------
ALTER TABLE public.customer_payments DROP CONSTRAINT IF EXISTS customer_payments_status_check;
ALTER TABLE public.customer_payments ADD CONSTRAINT customer_payments_status_check
  CHECK (status IN ('collected', 'submitted', 'acknowledged', 'declined', 'confirmed'));
ALTER TABLE public.customer_payments ADD COLUMN IF NOT EXISTS remitted_at TIMESTAMPTZ;
COMMENT ON COLUMN public.customer_payments.remitted_at IS 'When the rep handed this cash to the Accountant';
COMMENT ON COLUMN public.customer_payments.status IS
  'collected (with the rep) → submitted (remitted, awaiting the Accountant) → confirmed, or declined';
CREATE INDEX IF NOT EXISTS idx_customer_payments_collected ON public.customer_payments (received_by) WHERE status = 'collected';

-- A rep records cash collected from one of their customers. It stays with the rep.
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
  IF p_method = 'transfer' THEN
    PERFORM app_private.fail('Transfers go straight into the company account. The accountant records them', 'method');
  END IF;
  IF p_method IS DISTINCT FROM 'cash' THEN PERFORM app_private.fail('Choose a method', 'method'); END IF;
  IF p_payment_date IS NULL OR p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid date (not in the future)', 'paymentDate');
  END IF;
  SELECT manager_id INTO v_manager FROM public.branches WHERE id = v_actor.branch_id;
  IF v_manager IS NULL THEN PERFORM app_private.fail('A branch manager must be assigned first'); END IF;

  INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference,
                                        received_by, order_id, payment_date, status, submitted_at, note)
  VALUES (v_actor.tenant_id, v_customer.id, v_actor.branch_id, v_manager, p_amount, 'cash', NULLIF(TRIM(p_reference), ''),
          v_actor.id, p_order_id, p_payment_date, 'collected', pg_catalog.now(), NULLIF(TRIM(p_note), ''))
  RETURNING * INTO v_row;

  PERFORM app_private.audit(v_actor, 'Cash collected', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'salesRepId', v_actor.id,
      'managerId', v_manager, 'amount', v_row.amount, 'paymentMethod', v_row.method, 'status', v_row.status));
  PERFORM app_private.remember(p_idempotency_key, 'record_customer_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
GRANT EXECUTE ON FUNCTION public.record_customer_payment(UUID, NUMERIC, TEXT, TEXT, DATE, UUID, TEXT, UUID) TO authenticated;

-- The rep hands cash to the Accountant: the chosen collections (all of them when
-- p_payment_ids is NULL or empty) move to 'submitted' and the Accountant is told.
CREATE OR REPLACE FUNCTION public.remit_cash_to_accountant(p_payment_ids UUID[], p_idempotency_key UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'remit_cash_to_accountant');
  v_all BOOLEAN := p_payment_ids IS NULL OR pg_catalog.cardinality(p_payment_ids) = 0;
  v_count INTEGER;
  v_total NUMERIC;
  v_result JSONB;
BEGIN
  IF v_prior IS NOT NULL THEN RETURN v_prior; END IF;
  IF v_actor.role <> 'sales_rep' THEN PERFORM app_private.deny('Only sales representatives remit cash this way'); END IF;

  PERFORM 1 FROM public.customer_payments
   WHERE tenant_id = v_actor.tenant_id AND received_by = v_actor.id AND status = 'collected'
     AND (v_all OR id = ANY (p_payment_ids))
   ORDER BY id FOR UPDATE;
  IF NOT v_all AND EXISTS (
    SELECT 1 FROM pg_catalog.unnest(p_payment_ids) AS want(id)
     WHERE NOT EXISTS (SELECT 1 FROM public.customer_payments p
                        WHERE p.id = want.id AND p.tenant_id = v_actor.tenant_id
                          AND p.received_by = v_actor.id AND p.status = 'collected')
  ) THEN
    PERFORM app_private.fail('Some of this cash was already remitted. Refresh and try again');
  END IF;

  WITH moved AS (
    UPDATE public.customer_payments
       SET status = 'submitted', remitted_at = pg_catalog.now(), submitted_at = pg_catalog.now()
     WHERE tenant_id = v_actor.tenant_id AND received_by = v_actor.id AND status = 'collected'
       AND (v_all OR id = ANY (p_payment_ids))
    RETURNING amount
  )
  SELECT pg_catalog.count(*)::INTEGER, COALESCE(SUM(amount), 0) INTO v_count, v_total FROM moved;
  IF v_count = 0 THEN PERFORM app_private.fail('You have no cash to remit'); END IF;

  PERFORM app_private.notify_money_confirmers(v_actor.tenant_id, 'payment_awaiting_confirmation', 'customer_payment',
    v_actor.id::TEXT,
    app_private.full_name(v_actor.id) || ' remitted ₦' || pg_catalog.to_char(v_total, 'FM999,999,999,990.00')
      || ' cash (' || v_count || ' payment' || CASE WHEN v_count > 1 THEN 's' ELSE '' END || ') · awaiting your confirmation');
  PERFORM app_private.audit(v_actor, 'Cash remitted to the accountant',
    '₦' || pg_catalog.to_char(v_total, 'FM999,999,999,990.00') || ' · ' || v_count || ' payment'
      || CASE WHEN v_count > 1 THEN 's' ELSE '' END,
    'payment', v_actor.id::TEXT, pg_catalog.jsonb_build_object('branchId', v_actor.branch_id, 'salesRepId', v_actor.id,
      'amount', v_total, 'count', v_count));
  v_result := pg_catalog.jsonb_build_object('count', v_count, 'total', v_total);
  PERFORM app_private.remember(p_idempotency_key, 'remit_cash_to_accountant', v_result);
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.remit_cash_to_accountant(UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remit_cash_to_accountant(UUID[], UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. The customer's balance counts supplied goods only (not goods on the way)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_customer_balance(p_customer_id UUID)
RETURNS NUMERIC AS $$
DECLARE
  total_sales NUMERIC;
  total_payments NUMERIC;
BEGIN
  -- Supplied: completed customer sales, except order lines still on the way
  SELECT COALESCE(SUM(line_total), 0)
  INTO total_sales
  FROM sales
  WHERE customer_id = p_customer_id
    AND status = 'completed'
    AND NOT awaiting_delivery;

  -- Confirmed customer payments
  SELECT COALESCE(SUM(amount), 0)
  INTO total_payments
  FROM customer_payments
  WHERE customer_id = p_customer_id
    AND status = 'confirmed';

  RETURN total_sales - total_payments;
END;
$$ LANGUAGE plpgsql STABLE;
