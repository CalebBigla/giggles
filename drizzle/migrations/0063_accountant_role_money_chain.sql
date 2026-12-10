-- Phase 3a: the Accountant role and the money chain (docs/FINETUNE_BRIEF.md, Part A2 and Phase 3).
--
-- 1. New role 'accountant'. Only the Owner invites or assigns it. An accountant reports to
--    the Owner (no branch manager above them).
-- 2. Money chain: only the Accountant or the Owner confirms, declines or voids money,
--    cash and transfers alike. The manager no longer acknowledges or confirms anything;
--    a manager, storekeeper or rep who tries is refused. Pay-ins already waiting
--    ('submitted' or 'acknowledged') simply appear in the Accountant's queue: no data changes.
-- 3. New pay-ins alert the Accountant (or the Owner while the business has no accountant),
--    not the manager.
-- 4. The Accountant reads the whole business (orders, deliveries, customers, ledgers,
--    payments, remittances, expenses, stock movements and levels) and writes nothing
--    except money decisions. All writes stay behind RPCs.
-- 5. app_private.is_money_confirmer() is the single "who may confirm money" check, so the
--    later Owner & Accountant portal can extend it (e.g. to company memberships) in one place.

-- ----------------------------------------------------------------------------
-- 1. The role
-- ----------------------------------------------------------------------------
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IS NULL OR role IN ('owner', 'manager', 'storekeeper', 'sales_rep', 'supervisor', 'accountant'));

ALTER TABLE public.team_invites DROP CONSTRAINT IF EXISTS team_invites_role_check;
ALTER TABLE public.team_invites ADD CONSTRAINT team_invites_role_check
  CHECK (role IN ('manager', 'storekeeper', 'sales_rep', 'accountant'));

-- ----------------------------------------------------------------------------
-- 2. Helpers
-- ----------------------------------------------------------------------------
-- Who may confirm, decline or void money. Today: the business's Owner or Accountant.
CREATE OR REPLACE FUNCTION app_private.is_money_confirmer(p_actor public.users)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT COALESCE(p_actor.role IN ('owner', 'accountant') AND p_actor.status = 'active', FALSE);
$$;
REVOKE ALL ON FUNCTION app_private.is_money_confirmer(public.users) FROM PUBLIC, anon, authenticated;

-- Alert the people who confirm money: the active accountants, or the owners when the
-- business has no active accountant yet.
CREATE OR REPLACE FUNCTION app_private.notify_money_confirmers(
  p_tenant_id UUID, p_type TEXT, p_entity_type TEXT, p_entity_id TEXT, p_message TEXT
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  INSERT INTO public.notifications (tenant_id, recipient_id, type, entity_type, entity_id, message)
  SELECT p_tenant_id, u.id, p_type, p_entity_type, p_entity_id, p_message
    FROM public.users u
   WHERE u.tenant_id = p_tenant_id AND u.status = 'active'
     AND (u.role = 'accountant'
       OR (u.role = 'owner' AND NOT EXISTS (
             SELECT 1 FROM public.users a WHERE a.tenant_id = p_tenant_id AND a.role = 'accountant' AND a.status = 'active')));
$$;
REVOKE ALL ON FUNCTION app_private.notify_money_confirmers(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- How a confirmation is described to the person who collected the money.
CREATE OR REPLACE FUNCTION app_private.money_confirmer_label(p_actor public.users)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT CASE p_actor.role WHEN 'owner' THEN 'the owner' ELSE 'the accountant' END;
$$;
REVOKE ALL ON FUNCTION app_private.money_confirmer_label(public.users) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Customer payments: confirm, decline, void (Accountant or Owner); no acknowledge step
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acknowledge_customer_payment(
  p_payment_id UUID, p_transfer_reference TEXT, p_proof_name TEXT
)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM app_private.actor();
  PERFORM app_private.deny('Payments now go straight to the accountant, who confirms them');
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_customer_payment(p_payment_id UUID)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customer_payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can confirm money');
  END IF;
  SELECT * INTO v_row FROM public.customer_payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status NOT IN ('submitted', 'acknowledged') THEN PERFORM app_private.fail('Only pending payments can be confirmed'); END IF;
  UPDATE public.customer_payments
     SET status = 'confirmed', confirmed_at = pg_catalog.now(), confirmed_by = v_actor.id, updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.received_by, 'payment_confirmed', 'customer_payment', v_row.id::TEXT,
    'Your customer payment was confirmed by ' || app_private.money_confirmer_label(v_actor));
  PERFORM app_private.audit(v_actor, 'Customer payment confirmed', v_row.id::TEXT, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method, 'confirmedByRole', v_actor.role));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_customer_payment(p_payment_id UUID, p_reason TEXT)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customer_payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can decline money');
  END IF;
  SELECT * INTO v_row FROM public.customer_payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status NOT IN ('submitted', 'acknowledged') THEN PERFORM app_private.fail('Only pending payments can be declined'); END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN PERFORM app_private.fail('A decline reason is required', 'reason'); END IF;
  UPDATE public.customer_payments
     SET status = 'declined', declined_at = pg_catalog.now(), declined_by = v_actor.id,
         decline_reason = TRIM(p_reason), updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.received_by, 'payment_declined', 'customer_payment', v_row.id::TEXT,
    'Your customer payment was declined: ' || v_row.decline_reason);
  PERFORM app_private.audit(v_actor, 'Customer payment declined', v_row.decline_reason, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'declineReason', v_row.decline_reason));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_customer_payment(p_payment_id UUID, p_reason TEXT)
RETURNS public.customer_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customer_payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can void a payment');
  END IF;
  SELECT * INTO v_row FROM public.customer_payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status <> 'confirmed' THEN PERFORM app_private.fail('Only confirmed payments can be voided'); END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN PERFORM app_private.fail('A reason is required', 'reason'); END IF;
  UPDATE public.customer_payments
     SET status = 'declined', declined_at = pg_catalog.now(), declined_by = v_actor.id,
         decline_reason = 'Voided: ' || TRIM(p_reason), updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.received_by, 'payment_declined', 'customer_payment', v_row.id::TEXT,
    'A confirmed customer payment was voided by ' || app_private.money_confirmer_label(v_actor) || ': ' || TRIM(p_reason));
  PERFORM app_private.audit(v_actor, 'Customer payment voided', TRIM(p_reason), 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'reason', TRIM(p_reason)));
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Rep pay-ins: confirm, decline, void (Accountant or Owner); no acknowledge step
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acknowledge_payment(
  p_payment_id TEXT, p_transfer_reference TEXT, p_proof_name TEXT
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  PERFORM app_private.actor();
  PERFORM app_private.deny('Payments now go straight to the accountant, who confirms them');
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_payment(p_payment_id TEXT)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can confirm money');
  END IF;
  SELECT * INTO v_row FROM public.payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status NOT IN ('submitted', 'acknowledged') THEN PERFORM app_private.fail('Only pending payments can be confirmed'); END IF;
  UPDATE public.payments
     SET status = 'confirmed', confirmed_at = pg_catalog.now(), confirmed_by = v_actor.id, updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.sales_rep_id, 'payment_confirmed', 'payment', v_row.id,
    v_row.id || ' was confirmed by ' || app_private.money_confirmer_label(v_actor));
  PERFORM app_private.audit(v_actor, 'PAYMENT_CONFIRMED', v_row.id || ' · payment confirmed by ' || v_actor.role, 'payment', v_row.id,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'salesRepId', v_row.sales_rep_id, 'period', v_row.period,
      'confirmedByRole', v_actor.role));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_payment(p_payment_id TEXT, p_reason TEXT)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can decline money');
  END IF;
  SELECT * INTO v_row FROM public.payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status NOT IN ('submitted', 'acknowledged') THEN PERFORM app_private.fail('Only pending payments can be declined'); END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN PERFORM app_private.fail('A decline reason is required', 'reason'); END IF;
  UPDATE public.payments
     SET status = 'declined', declined_at = pg_catalog.now(), declined_by = v_actor.id,
         decline_reason = TRIM(p_reason), updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.sales_rep_id, 'payment_declined', 'payment', v_row.id,
    v_row.id || ' was declined: ' || v_row.decline_reason);
  PERFORM app_private.audit(v_actor, 'PAYMENT_DECLINED', v_row.id || ' · ' || v_row.decline_reason, 'payment', v_row.id,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'salesRepId', v_row.sales_rep_id, 'declineReason', v_row.decline_reason));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_payment(p_payment_id TEXT, p_reason TEXT)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can void a payment');
  END IF;
  SELECT * INTO v_row FROM public.payments WHERE id = p_payment_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payment not found'); END IF;
  IF v_row.status <> 'confirmed' THEN PERFORM app_private.fail('Only confirmed payments can be voided'); END IF;
  IF TRIM(COALESCE(p_reason, '')) = '' THEN PERFORM app_private.fail('A reason is required', 'reason'); END IF;
  UPDATE public.payments
     SET status = 'declined', declined_at = pg_catalog.now(), declined_by = v_actor.id,
         decline_reason = 'Voided: ' || TRIM(p_reason), updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.notify(v_row.tenant_id, v_row.sales_rep_id, 'payment_declined', 'payment', v_row.id,
    v_row.id || ' was voided by ' || app_private.money_confirmer_label(v_actor) || ': ' || TRIM(p_reason));
  PERFORM app_private.audit(v_actor, 'PAYMENT_VOIDED', v_row.id || ' · ' || TRIM(p_reason), 'payment', v_row.id,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'salesRepId', v_row.sales_rep_id, 'period', v_row.period,
      'cashAmount', v_row.cash_amount, 'transferAmount', v_row.transfer_amount, 'reason', TRIM(p_reason)));
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. New pay-ins alert the Accountant, not the manager (bodies otherwise unchanged)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_payment(
  p_payment_date DATE, p_cash_amount NUMERIC, p_transfer_amount NUMERIC, p_transfer_reference TEXT, p_note TEXT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_manager UUID;
  v_balance NUMERIC;
  v_row public.payments;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'submit_payment');
BEGIN
  IF v_prior IS NOT NULL THEN
    RETURN pg_catalog.jsonb_populate_record(NULL::public.payments, v_prior);
  END IF;
  IF v_actor.role <> 'sales_rep' THEN PERFORM app_private.deny('Only a sales representative can submit their own payment'); END IF;
  IF v_actor.branch_id IS NULL THEN PERFORM app_private.fail('An active sales representative and branch are required'); END IF;
  IF p_payment_date IS NULL THEN PERFORM app_private.fail('Choose the payment date', 'paymentDate'); END IF;
  IF p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('The payment date can''t be in the future', 'paymentDate');
  END IF;
  IF p_cash_amount IS NULL OR p_cash_amount < 0 THEN PERFORM app_private.fail('Cash cannot be negative', 'cashAmount'); END IF;
  IF p_transfer_amount IS NULL OR p_transfer_amount < 0 THEN PERFORM app_private.fail('Transfer cannot be negative', 'transferAmount'); END IF;
  IF p_cash_amount + p_transfer_amount <= 0 THEN PERFORM app_private.fail('Enter the amount you are paying in', 'cashAmount'); END IF;
  IF p_transfer_amount > 0 AND TRIM(COALESCE(p_transfer_reference, '')) = '' THEN
    PERFORM app_private.fail('A transfer reference is required when transfer is greater than zero', 'transferReference');
  END IF;
  SELECT u.id INTO v_manager FROM public.branches b JOIN public.users u ON u.id = b.manager_id
   WHERE b.id = v_actor.branch_id AND u.role = 'manager' AND u.status = 'active';
  IF v_manager IS NULL THEN PERFORM app_private.fail('A branch manager must be assigned before submitting a payment'); END IF;

  -- One pay-in at a time per rep, so two can't both pass the balance check.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payin:' || v_actor.id::TEXT, 0));
  v_balance := app_private.rep_balance(v_actor.tenant_id, v_actor.id);
  IF p_cash_amount + p_transfer_amount > v_balance THEN
    PERFORM app_private.fail('You can pay in up to ₦' || pg_catalog.to_char(GREATEST(v_balance, 0), 'FM999,999,999,990.00')
      || ': the customer money you collected and haven''t paid in yet', 'transferAmount');
  END IF;

  INSERT INTO public.payments (id, tenant_id, branch_id, sales_rep_id, manager_id, period, payment_date, cash_amount,
                               transfer_amount, transfer_reference, status, submitted_at, note)
  VALUES (app_private.next_id('PAY', 'app_private.payment_seq', 'public.payments'), v_actor.tenant_id, v_actor.branch_id,
          v_actor.id, v_manager, pg_catalog.to_char(p_payment_date, 'YYYY-MM'), p_payment_date, p_cash_amount,
          p_transfer_amount, NULLIF(TRIM(p_transfer_reference), ''), 'submitted', pg_catalog.now(), NULLIF(TRIM(p_note), ''))
  RETURNING * INTO v_row;

  PERFORM app_private.notify_money_confirmers(v_row.tenant_id, 'payment_awaiting_confirmation', 'payment', v_row.id,
    app_private.full_name(v_actor.id) || ' paid in ₦' || pg_catalog.to_char(v_row.cash_amount + v_row.transfer_amount, 'FM999,999,999,990.00')
      || ' (' || v_row.id || ') · awaiting your confirmation');
  PERFORM app_private.audit(v_actor, 'PAYMENT_SUBMITTED', v_row.id || ' · paid in ' || pg_catalog.to_char(v_row.payment_date, 'YYYY-MM-DD'),
    'payment', v_row.id, pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'salesRepId', v_actor.id,
      'managerId', v_manager, 'period', v_row.period, 'paymentDate', v_row.payment_date,
      'cashAmount', v_row.cash_amount, 'transferAmount', v_row.transfer_amount));
  PERFORM app_private.remember(p_idempotency_key, 'submit_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;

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
  PERFORM app_private.notify_money_confirmers(v_row.tenant_id, 'payment_awaiting_confirmation', 'customer_payment', v_row.id::TEXT,
    'Warehouse payment from ' || v_customer.name || ' awaits your confirmation');
  PERFORM app_private.audit(v_actor, 'Warehouse payment recorded', v_customer.name, 'payment', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.customer_id, 'amount', v_row.amount,
      'paymentMethod', v_row.method));
  PERFORM app_private.remember(p_idempotency_key, 'record_warehouse_payment', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Staff: only the Owner invites or assigns an Accountant
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT);
CREATE OR REPLACE FUNCTION public.create_team_invite(
  p_first_name TEXT, p_last_name TEXT, p_email TEXT, p_phone TEXT, p_role TEXT, p_idempotency_key UUID DEFAULT NULL,
  p_onboarding_token_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_token TEXT := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, 'UTF8')), 'hex');
  v_branch UUID;
  v_row public.team_invites;
  v_onb_id UUID;
  v_result JSONB;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'create_team_invite');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN v_prior; END IF;
  IF v_actor.role NOT IN ('owner', 'manager') THEN PERFORM app_private.deny('You don''t have permission to invite team members.'); END IF;
  IF p_role NOT IN ('manager', 'storekeeper', 'sales_rep', 'accountant') THEN PERFORM app_private.fail('Choose a role', 'role'); END IF;
  IF v_actor.role = 'manager' AND p_role = 'manager' THEN PERFORM app_private.deny('Only the Owner can invite a manager.'); END IF;
  IF v_actor.role <> 'owner' AND p_role = 'accountant' THEN PERFORM app_private.deny('Only the Owner can invite an accountant.'); END IF;
  IF LENGTH(TRIM(COALESCE(p_first_name, ''))) < 1 THEN PERFORM app_private.fail('Enter a first name.', 'firstName'); END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN PERFORM app_private.fail('Enter a valid email.', 'email'); END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = v_email) THEN PERFORM app_private.fail('This email already has an account.', 'email'); END IF;
  IF p_onboarding_token_hash IS NOT NULL AND p_onboarding_token_hash !~ '^[0-9a-f]{64}$' THEN
    PERFORM app_private.fail('The onboarding link could not be created.');
  END IF;
  v_branch := COALESCE(v_actor.branch_id,
    (SELECT id FROM public.branches WHERE tenant_id = v_actor.tenant_id AND status = 'active' ORDER BY created_at LIMIT 1));
  -- A repeat invite replaces the earlier one, and closes the earlier form link.
  UPDATE public.onboardings SET token_revoked = TRUE
   WHERE status IN ('invited', 'in_progress') AND user_id IS NULL
     AND team_invite_id IN (SELECT id FROM public.team_invites
                             WHERE tenant_id = v_actor.tenant_id AND LOWER(email) = v_email AND used_at IS NULL AND revoked_at IS NULL);
  UPDATE public.team_invites SET revoked_at = now()
   WHERE tenant_id = v_actor.tenant_id AND LOWER(email) = v_email AND used_at IS NULL AND revoked_at IS NULL;
  INSERT INTO public.team_invites (tenant_id, branch_id, first_name, last_name, email, phone, role, token_hash, invited_by)
  VALUES (v_actor.tenant_id, v_branch, TRIM(p_first_name), TRIM(COALESCE(p_last_name, '')), v_email,
          NULLIF(TRIM(COALESCE(p_phone, '')), ''), p_role, public.hash_token(v_token), v_actor.id)
  RETURNING * INTO v_row;

  IF p_onboarding_token_hash IS NOT NULL THEN
    INSERT INTO public.onboardings (tenant_id, created_by, employee_id, job_title, department, start_date, status,
                                    token_hash, token_expires_at, step, data, assigned_role, assigned_branch_id, team_invite_id)
    VALUES (v_actor.tenant_id, v_actor.id,
            'FT-' || pg_catalog.right(pg_catalog.floor(EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()) * 1000)::BIGINT::TEXT, 6),
            CASE p_role WHEN 'manager' THEN 'Manager' WHEN 'storekeeper' THEN 'Storekeeper'
                        WHEN 'accountant' THEN 'Accountant' ELSE 'Sales representative' END,
            CASE p_role WHEN 'manager' THEN 'Management' WHEN 'storekeeper' THEN 'Store'
                        WHEN 'accountant' THEN 'Finance' ELSE 'Sales' END,
            CURRENT_DATE, 'invited', p_onboarding_token_hash, v_row.expires_at, 0,
            pg_catalog.jsonb_build_object('firstName', v_row.first_name, 'lastName', v_row.last_name,
                                          'email', v_row.email, 'phone', COALESCE(v_row.phone, '')),
            p_role, v_branch, v_row.id)
    RETURNING id INTO v_onb_id;
  END IF;

  PERFORM app_private.audit(v_actor, 'Team member invited', v_row.first_name || ' ' || v_row.last_name || ' · ' || v_row.email,
    'team_member', v_row.id::TEXT, pg_catalog.jsonb_build_object('role', v_row.role, 'email', v_row.email, 'onboardingId', v_onb_id));
  v_result := pg_catalog.jsonb_build_object('id', v_row.id, 'email', v_row.email, 'tokenHash', v_row.token_hash,
    'firstName', v_row.first_name, 'lastName', v_row.last_name,
    'onboardingId', v_onb_id, 'onboardingTokenHash', p_onboarding_token_hash);
  PERFORM app_private.remember(p_idempotency_key, 'create_team_invite', v_result);
  RETURN v_result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_onboarding(
  p_onboarding_id UUID,
  p_role TEXT,
  p_branch_id UUID
)
RETURNS TABLE (user_id UUID, onboarding_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_onb RECORD;
  v_branch RECORD;
  v_actor UUID := auth.uid();
  v_manager_id UUID;
BEGIN
  IF public.get_user_role() <> 'owner' THEN
    RAISE EXCEPTION 'Only the owner can approve staff.';
  END IF;
  IF p_role NOT IN ('manager', 'storekeeper', 'sales_rep', 'supervisor', 'accountant') THEN
    RAISE EXCEPTION 'Invalid role.';
  END IF;

  SELECT * INTO v_onb
  FROM public.onboardings
  WHERE id = p_onboarding_id AND tenant_id = public.get_user_tenant_id()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding not found.'; END IF;
  IF v_onb.status <> 'submitted' THEN
    RAISE EXCEPTION 'Only a submitted onboarding can be approved.';
  END IF;
  IF v_onb.user_id IS NULL THEN
    RAISE EXCEPTION 'The staff member has not created their account yet.';
  END IF;
  IF v_onb.guarantor_decision IS DISTINCT FROM 'accepted' THEN
    RAISE EXCEPTION 'Accept the guarantor response before approving.';
  END IF;
  IF p_branch_id IS NULL THEN
    RAISE EXCEPTION 'Select an active branch for this staff member.';
  END IF;

  SELECT * INTO v_branch
  FROM public.branches
  WHERE id = p_branch_id AND tenant_id = v_onb.tenant_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Branch not found in this organization.'; END IF;
  IF v_branch.status <> 'active' THEN RAISE EXCEPTION 'Branch is not active.'; END IF;

  IF p_role = 'manager' THEN
    IF v_branch.manager_id IS NOT NULL AND v_branch.manager_id <> v_onb.user_id THEN
      RAISE EXCEPTION 'This branch already has a manager.';
    END IF;
    v_manager_id := NULL;
    UPDATE public.branches
    SET manager_id = v_onb.user_id
    WHERE id = v_branch.id;
  ELSIF p_role = 'accountant' THEN
    -- The accountant reports to the Owner, not to a branch manager.
    v_manager_id := NULL;
  ELSE
    v_manager_id := v_branch.manager_id;
  END IF;

  UPDATE public.users
  SET status = 'active',
      role = p_role,
      branch_id = p_branch_id,
      manager_id = v_manager_id,
      joined_at = NOW()
  WHERE id = v_onb.user_id AND tenant_id = v_onb.tenant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The staff profile was not found in this organization.'; END IF;

  UPDATE public.onboardings
  SET status = 'approved',
      reviewed_by = v_actor,
      reviewed_at = NOW(),
      activated_at = NOW(),
      assigned_role = p_role,
      assigned_branch_id = p_branch_id
  WHERE id = v_onb.id;

  PERFORM public.create_audit_log(
    v_onb.tenant_id, v_actor,
    'Team member activated after onboarding',
    v_onb.employee_id || ' · ' || p_role,
    'team_member', v_onb.id::TEXT, FALSE,
    jsonb_build_object('user_id', v_onb.user_id, 'role', p_role, 'branch_id', p_branch_id)
  );

  INSERT INTO public.notifications (tenant_id, recipient_id, type, entity_type, entity_id, message)
  VALUES (v_onb.tenant_id, v_onb.user_id, 'onboarding_approved', 'onboarding', v_onb.id::TEXT,
          'Your account has been activated. You can now sign in.' );

  RETURN QUERY SELECT v_onb.user_id, v_onb.id;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.check_member_assignment(
  p_actor public.users, p_role TEXT, p_branch_id UUID, p_status TEXT, p_editing public.users
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_branch public.branches;
BEGIN
  IF p_role IS NULL OR NOT COALESCE(p_role = ANY (CASE p_actor.role WHEN 'owner' THEN ARRAY['manager', 'storekeeper', 'sales_rep', 'supervisor', 'accountant']
                                          WHEN 'manager' THEN ARRAY['storekeeper', 'sales_rep']
                                          ELSE ARRAY[]::TEXT[] END)
          OR p_role IS NOT DISTINCT FROM p_editing.role, FALSE) THEN
    PERFORM app_private.fail('You can''t assign this role.', 'role');
  END IF;
  IF p_branch_id IS NULL THEN
    PERFORM app_private.fail('Select the branch this member works at.', 'branchId');
  END IF;
  SELECT * INTO v_branch FROM public.branches WHERE id = p_branch_id AND tenant_id = p_actor.tenant_id;
  IF NOT FOUND THEN PERFORM app_private.fail('Select a valid branch.', 'branchId'); END IF;
  IF p_actor.role = 'manager' AND v_branch.id IS DISTINCT FROM p_actor.branch_id THEN
    PERFORM app_private.fail('You can only assign members to your own branch.', 'branchId');
  END IF;
  IF v_branch.status <> 'active' AND p_status = 'active' THEN PERFORM app_private.fail('This branch is inactive.', 'branchId'); END IF;
  IF p_role = 'manager' AND v_branch.manager_id IS NOT NULL AND v_branch.manager_id IS DISTINCT FROM p_editing.id
     AND EXISTS (SELECT 1 FROM public.users WHERE id = v_branch.manager_id AND status = 'active') THEN
    PERFORM app_private.fail(v_branch.name || ' already has a manager.', 'branchId');
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. What the Accountant reads (whole business, read only)
-- ----------------------------------------------------------------------------
-- Permissive read policies, one per table.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments', 'customer_payments', 'manager_remittances', 'owner_remittances', 'expenses',
                           'customers', 'customer_orders', 'sales', 'inventory_movements', 'inventory_records',
                           'products', 'branches', 'order_price_changes'] LOOP
    EXECUTE pg_catalog.format('DROP POLICY IF EXISTS %I ON public.%I', t || '_accountant_read', t);
    EXECUTE pg_catalog.format(
      'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR SELECT TO authenticated
         USING ((SELECT public.get_user_role()) = ''accountant'' AND tenant_id = (SELECT public.get_user_tenant_id()))',
      t || '_accountant_read', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS tenants_accountant_read ON public.tenants;
CREATE POLICY tenants_accountant_read ON public.tenants AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT public.get_user_role()) = 'accountant' AND id = (SELECT public.get_user_tenant_id()));

-- Restrictive guards name the roles that may read; add the Accountant (same business only).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename, policyname, qual FROM pg_catalog.pg_policies
            WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE'
              AND policyname IN ('branches_select_owner_or_own_branch_guard', 'core_customers_select_guard',
                                 'core_inventory_movements_select_guard', 'core_inventory_records_select_guard',
                                 'core_products_select_guard', 'core_sales_select_guard',
                                 'activities_price_changes_owner_manager') LOOP
    CONTINUE WHEN r.qual LIKE '%accountant%';
    EXECUTE pg_catalog.format(
      'ALTER POLICY %I ON public.%I USING ((%s) OR ((SELECT public.get_user_role()) = ''accountant'' AND tenant_id = (SELECT public.get_user_tenant_id())))',
      r.policyname, r.tablename, r.qual);
  END LOOP;
END $$;

-- Reports cover the whole business for the Accountant, as for the Owner.
CREATE OR REPLACE FUNCTION app_private.report_branch_scope(p_actor public.users)
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_actor.role IN ('owner', 'accountant') THEN RETURN NULL; END IF;
  IF p_actor.role = 'manager' AND p_actor.branch_id IS NOT NULL THEN RETURN p_actor.branch_id; END IF;
  PERFORM app_private.deny('Reports are for the Owner, the accountant and managers');
  RETURN NULL;
END;
$$;

-- Every order, with list prices where they were changed (money-relevant), for the Accountant.
CREATE OR REPLACE FUNCTION public.get_customer_orders()
RETURNS TABLE (
  id UUID, code TEXT, branch_id UUID, customer_id UUID, customer_name TEXT, rep_id UUID, status TEXT, note TEXT,
  created_at TIMESTAMPTZ, fulfilled_at TIMESTAMPTZ, fulfilled_by UUID, acknowledged_at TIMESTAMPTZ, acknowledged_by UUID,
  cancelled_at TIMESTAMPTZ, cancelled_by UUID, cancel_reason TEXT, lines JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_sees_changes BOOLEAN := v_actor.role IN ('owner', 'manager', 'accountant');
BEGIN
  RETURN QUERY
  SELECT o.id, o.code, o.branch_id, o.customer_id, c.name, o.rep_id, o.status, o.note, o.created_at, o.fulfilled_at,
         o.fulfilled_by, o.acknowledged_at, o.acknowledged_by, o.cancelled_at, o.cancelled_by, o.cancel_reason,
         COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'sale_id', s.id, 'product_id', s.product_id, 'quantity', s.quantity, 'unit_price', s.unit_price,
                    'line_total', s.line_total, 'is_promo', s.is_promo, 'status', s.status,
                    'list_price', CASE WHEN v_sees_changes THEN
                      (SELECT pc.list_price FROM public.order_price_changes pc WHERE pc.sale_id = s.id ORDER BY pc.created_at LIMIT 1)
                    END) ORDER BY s.created_at)
                     FROM public.sales s WHERE s.order_id = o.id AND s.exchange_id IS NULL), '[]'::JSONB)
    FROM public.customer_orders o
    JOIN public.customers c ON c.id = o.customer_id
   WHERE o.tenant_id = v_actor.tenant_id
     AND (v_actor.role IN ('owner', 'accountant')
       OR (v_actor.role IN ('storekeeper', 'manager') AND o.branch_id = v_actor.branch_id)
       OR (v_actor.role = 'sales_rep' AND o.rep_id = v_actor.id))
   ORDER BY o.created_at DESC
   LIMIT 1000;
END;
$$;


-- ----------------------------------------------------------------------------
-- 10. Testing phase: the Owner may switch into the demo Accountant (Emma), as into the
--     other demo staff. Same function as 0059 with her address added to both lists;
--     src/lib/demo-switch-policy.ts DEMO_ACCOUNTS holds the same list.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_demo_account_switch(p_owner_id uuid, p_caller_id uuid, p_target_id uuid, p_idempotency_key uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_owner public.users;
  v_caller public.users;
  v_target public.users;
  v_existing public.demo_account_switches;
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Idempotency key required'; END IF;
  SELECT * INTO v_owner FROM public.users WHERE id = p_owner_id AND role = 'owner' AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_caller FROM public.users WHERE id = p_caller_id AND tenant_id = v_owner.tenant_id AND status = 'active';
  IF NOT FOUND OR (v_caller.id <> v_owner.id AND lower(v_caller.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo','emma.accounts@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_target FROM public.users WHERE id = p_target_id AND tenant_id = v_owner.tenant_id AND status = 'active';
  IF NOT FOUND OR (v_target.id <> v_owner.id AND lower(v_target.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo','emma.accounts@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));
  SELECT * INTO v_existing FROM public.demo_account_switches WHERE id = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.owner_id <> p_owner_id OR v_existing.caller_id <> p_caller_id OR v_existing.target_id <> p_target_id THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
    RETURN v_existing.id;
  END IF;
  IF (SELECT count(*) FROM public.demo_account_switches WHERE owner_id = p_owner_id AND created_at > clock_timestamp() - interval '60 seconds') >= 10 THEN
    RAISE EXCEPTION 'Switch limit reached. Wait one minute and try again.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.demo_account_switches(id, owner_id, tenant_id, caller_id, target_id) VALUES(p_idempotency_key, p_owner_id, v_owner.tenant_id, p_caller_id, p_target_id);
  RETURN p_idempotency_key;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_demo_account_switch(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_demo_account_switch(uuid, uuid, uuid, uuid) TO service_role;
