-- Phase 3 flow, revised with the client on 11 Dec 2026: every delivered order is
-- expected to be paid, and the Accountant enters the money herself.
--   * Delivered = the goods are with the customer: the order is pending payment.
--   * The customer pays by transfer into the company account, or hands cash to the rep,
--     who hands it to the Accountant. Either way the Accountant records it, against the
--     order, in as many instalments as it takes (part payments, cash plus transfer).
--   * What she records is confirmed at once: the customer's debt and what the rep owes
--     on their deliveries go down, and it counts as the rep's sale.
-- record_received_payment gains an optional order. Without one it works as before
-- (allocated to the customer's oldest unpaid supply). The rep's own "cash collected →
-- remit" path stays in the database; the app switches it off (FEATURES.repRecordsCash).

DROP FUNCTION IF EXISTS public.record_received_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.record_received_payment(
  p_customer_id UUID, p_amount NUMERIC, p_method TEXT, p_reference TEXT, p_payment_date DATE, p_note TEXT,
  p_idempotency_key UUID DEFAULT NULL, p_order_id UUID DEFAULT NULL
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
  v_order public.customer_orders;
  v_manager UUID;
  v_notify UUID;
  v_supplied NUMERIC;
  v_paid NUMERIC;
  v_left NUMERIC;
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

  v_notify := v_customer.assigned_rep_id;
  IF p_order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.customer_orders
     WHERE id = p_order_id AND tenant_id = v_actor.tenant_id AND customer_id = v_customer.id FOR UPDATE;
    IF NOT FOUND THEN PERFORM app_private.fail('Choose one of this customer''s orders', 'orderId'); END IF;
    IF v_order.status <> 'acknowledged' THEN
      PERFORM app_private.fail(v_order.code || ' is not delivered yet. Payment is recorded once the rep confirms delivery', 'orderId');
    END IF;
    -- What is left on this order: its delivered value less money already recorded
    -- against it, and never more than the customer owes overall.
    SELECT COALESCE(SUM(line_total), 0) INTO v_supplied
      FROM public.sales WHERE order_id = v_order.id AND status = 'completed' AND NOT awaiting_delivery;
    SELECT COALESCE(SUM(amount), 0) INTO v_paid
      FROM public.customer_payments WHERE order_id = v_order.id AND status = 'confirmed';
    v_left := LEAST(v_supplied - v_paid, public.get_customer_balance(v_customer.id));
    IF v_left <= 0.004 THEN PERFORM app_private.fail(v_order.code || ' is already paid', 'orderId'); END IF;
    IF p_amount > v_left + 0.004 THEN
      PERFORM app_private.fail('More than is left on ' || v_order.code || ' (₦'
        || pg_catalog.to_char(v_left, 'FM999,999,999,990.00') || ')', 'amount');
    END IF;
    v_notify := COALESCE(v_order.rep_id, v_notify);
  END IF;

  SELECT COALESCE(b.manager_id, (SELECT u.id FROM public.users u WHERE u.tenant_id = v_actor.tenant_id AND u.role = 'owner'
                                  ORDER BY u.created_at LIMIT 1))
    INTO v_manager FROM public.branches b WHERE b.id = v_customer.branch_id;
  IF v_manager IS NULL THEN PERFORM app_private.fail('The customer''s branch is missing'); END IF;

  INSERT INTO public.customer_payments (tenant_id, customer_id, branch_id, manager_id, amount, method, reference,
                                        received_by, order_id, payment_date, status, submitted_at, note,
                                        confirmed_at, confirmed_by)
  VALUES (v_actor.tenant_id, v_customer.id, v_customer.branch_id, v_manager, p_amount, p_method, NULLIF(TRIM(p_reference), ''),
          v_actor.id, p_order_id, p_payment_date, 'confirmed', pg_catalog.now(), NULLIF(TRIM(p_note), ''),
          pg_catalog.now(), v_actor.id)
  RETURNING * INTO v_row;

  IF v_notify IS NOT NULL THEN
    PERFORM app_private.notify(v_row.tenant_id, v_notify, 'payment_confirmed', 'customer_payment', v_row.id::TEXT,
      v_customer.name || ' paid ₦' || pg_catalog.to_char(v_row.amount, 'FM999,999,999,990.00') || ' by ' || v_row.method
        || CASE WHEN p_order_id IS NOT NULL THEN ' on ' || v_order.code ELSE '' END
        || ', confirmed by ' || app_private.money_confirmer_label(v_actor));
  END IF;
  PERFORM app_private.audit(v_actor, 'Customer payment received', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method, 'reference', v_row.reference, 'orderId', v_row.order_id,
      'confirmedByRole', v_actor.role));
  PERFORM app_private.remember(p_idempotency_key, 'record_received_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.record_received_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_received_payment(UUID, NUMERIC, TEXT, TEXT, DATE, TEXT, UUID, UUID) TO authenticated;
