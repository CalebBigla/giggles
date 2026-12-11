-- Phase 4.1 / 7: the visit flow, complete (check in → raise order → check out).
--
-- 1. Both clocks on both ends of a visit: the device time the rep tapped, and the time
--    the server received it (brief: offline-ready; the offset is received − device).
--    check_in_at / check_out_at stay the times the visit is measured by.
-- 2. A fourth outcome, "cash only" (collected cash, no order).
-- 3. A visit left open is closed at the end of its day and flagged auto_closed. This
--    runs when the rep next checks in, and when anyone opens Visits (close_stale_visits).
-- 4. GPS columns are kept, untouched. New screens send no location.
-- Nothing existing is removed; check_in_visit and check_out_visit keep their signatures.

ALTER TABLE public.customer_visits ADD COLUMN IF NOT EXISTS check_in_device_at TIMESTAMPTZ;
ALTER TABLE public.customer_visits ADD COLUMN IF NOT EXISTS check_out_device_at TIMESTAMPTZ;
ALTER TABLE public.customer_visits ADD COLUMN IF NOT EXISTS check_out_received_at TIMESTAMPTZ;
ALTER TABLE public.customer_visits ADD COLUMN IF NOT EXISTS auto_closed BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.customer_visits.check_in_device_at IS 'Device clock when the rep tapped Check in';
COMMENT ON COLUMN public.customer_visits.check_out_device_at IS 'Device clock when the rep tapped Check out';
COMMENT ON COLUMN public.customer_visits.check_out_received_at IS 'Server clock when the check-out arrived';
COMMENT ON COLUMN public.customer_visits.auto_closed IS 'Left open and closed at the end of its day (a flag, not a penalty)';

ALTER TABLE public.customer_visits DROP CONSTRAINT IF EXISTS customer_visits_outcome_check;
ALTER TABLE public.customer_visits ADD CONSTRAINT customer_visits_outcome_check
  CHECK (outcome IN ('order_taken', 'no_order', 'follow_up', 'cash_only'));

-- Close visits still open from an earlier day, at 23:59:59 of their day (business time zone).
CREATE OR REPLACE FUNCTION app_private.close_stale_visits(p_tenant_id UUID, p_rep_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_tz TEXT := COALESCE((SELECT t.timezone FROM public.tenants t WHERE t.id = p_tenant_id), 'Africa/Lagos');
  v_today DATE := app_private.today(p_tenant_id);
  v_n INTEGER;
BEGIN
  UPDATE public.customer_visits v
     SET check_out_at = GREATEST(
           (((v.check_in_at AT TIME ZONE v_tz)::DATE + 1)::TIMESTAMP AT TIME ZONE v_tz) - INTERVAL '1 second',
           v.check_in_at),
         check_out_received_at = pg_catalog.now(),
         auto_closed = TRUE
   WHERE v.tenant_id = p_tenant_id
     AND v.check_out_at IS NULL
     AND (p_rep_id IS NULL OR v.rep_id = p_rep_id)
     AND (v.check_in_at AT TIME ZONE v_tz)::DATE < v_today;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION app_private.close_stale_visits(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- Called when Visits opens: the Owner and managers close the business's stale visits,
-- a rep closes their own. Returns how many were closed.
CREATE OR REPLACE FUNCTION public.close_stale_visits()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
BEGIN
  IF v_actor.role IN ('owner', 'manager') THEN
    RETURN app_private.close_stale_visits(v_actor.tenant_id, NULL);
  ELSIF v_actor.role = 'sales_rep' THEN
    RETURN app_private.close_stale_visits(v_actor.tenant_id, v_actor.id);
  END IF;
  RETURN 0;
END;
$$;
REVOKE ALL ON FUNCTION public.close_stale_visits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_stale_visits() TO authenticated;

CREATE OR REPLACE FUNCTION public.check_in_visit(
  p_customer_id UUID, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_accuracy DOUBLE PRECISION,
  p_client_time TIMESTAMPTZ DEFAULT NULL, p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.customer_visits
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_customer public.customers;
  v_row public.customer_visits;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'check_in_visit');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.customer_visits, v_prior); END IF;
  IF v_actor.role <> 'sales_rep' THEN PERFORM app_private.deny('Only sales representatives check in at customers'); END IF;
  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND OR v_customer.assigned_rep_id IS DISTINCT FROM v_actor.id THEN PERFORM app_private.deny('This is not one of your customers'); END IF;
  IF v_customer.status IS DISTINCT FROM 'active' THEN PERFORM app_private.fail('This customer is not active', 'customerId'); END IF;
  -- A visit left open yesterday does not block today's first check-in.
  PERFORM app_private.close_stale_visits(v_actor.tenant_id, v_actor.id);
  IF EXISTS (SELECT 1 FROM public.customer_visits WHERE rep_id = v_actor.id AND check_out_at IS NULL) THEN
    PERFORM app_private.fail('Check out of your current visit first');
  END IF;
  INSERT INTO public.customer_visits (tenant_id, branch_id, customer_id, rep_id, check_in_at, check_in_device_at,
                                      check_in_lat, check_in_lng, check_in_accuracy)
  VALUES (v_actor.tenant_id, v_customer.branch_id, v_customer.id, v_actor.id,
          LEAST(COALESCE(p_client_time, pg_catalog.now()), pg_catalog.now()), p_client_time, p_lat, p_lng, p_accuracy)
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Visit check-in', v_customer.name, 'customer', v_customer.id::TEXT,
    pg_catalog.jsonb_build_object('visitId', v_row.id));
  PERFORM app_private.remember(p_idempotency_key, 'check_in_visit', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_out_visit(
  p_visit_id UUID, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_outcome TEXT, p_note TEXT,
  p_client_time TIMESTAMPTZ DEFAULT NULL, p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.customer_visits
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customer_visits;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'check_out_visit');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.customer_visits, v_prior); END IF;
  IF COALESCE(p_outcome, '') NOT IN ('order_taken', 'no_order', 'follow_up', 'cash_only') THEN
    PERFORM app_private.fail('Choose an outcome', 'outcome');
  END IF;
  SELECT * INTO v_row FROM public.customer_visits WHERE id = p_visit_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND OR v_row.rep_id <> v_actor.id THEN PERFORM app_private.deny('This is not your visit'); END IF;
  IF v_row.check_out_at IS NOT NULL THEN
    PERFORM app_private.fail(CASE WHEN v_row.auto_closed
      THEN 'This visit was closed at the end of its day' ELSE 'Already checked out' END);
  END IF;
  UPDATE public.customer_visits
     SET check_out_at = GREATEST(LEAST(COALESCE(p_client_time, pg_catalog.now()), pg_catalog.now()), v_row.check_in_at),
         check_out_device_at = p_client_time,
         check_out_received_at = pg_catalog.now(),
         check_out_lat = p_lat, check_out_lng = p_lng, outcome = p_outcome,
         note = NULLIF(TRIM(COALESCE(p_note, '')), '')
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Visit check-out', p_outcome, 'customer', v_row.customer_id::TEXT,
    pg_catalog.jsonb_build_object('visitId', v_row.id, 'outcome', p_outcome));
  PERFORM app_private.remember(p_idempotency_key, 'check_out_visit', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
