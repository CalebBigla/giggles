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
  PERFORM app_private.notify(v_row.tenant_id, v_manager, 'payment_awaiting_confirmation', 'customer_payment', v_row.id::TEXT,
    'Warehouse payment from ' || v_customer.name || ' awaits confirmation');
  PERFORM app_private.audit(v_actor, 'Warehouse payment recorded', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method));
  PERFORM app_private.remember(p_idempotency_key, 'record_warehouse_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;