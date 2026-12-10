-- Phase 3b: the demo Accountant is renamed from Emma to Nnaemaka (client request,
-- 10 Dec 2026), so her demo address is now nnaemaka.accounts@giggles.demo. Same function
-- as 0063 with only that address changed; src/lib/demo-switch-policy.ts holds the same list.
-- An existing Emma account is renamed by `npm run demo:accountant` (auth email + profile).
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
  IF NOT FOUND OR (v_caller.id <> v_owner.id AND lower(v_caller.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo','nnaemaka.accounts@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_target FROM public.users WHERE id = p_target_id AND tenant_id = v_owner.tenant_id AND status = 'active';
  IF NOT FOUND OR (v_target.id <> v_owner.id AND lower(v_target.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo','nnaemaka.accounts@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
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
