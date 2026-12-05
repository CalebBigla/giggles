CREATE TABLE public.demo_account_switches (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.users(id),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  caller_id uuid NOT NULL REFERENCES public.users(id),
  target_id uuid NOT NULL REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz
);
GRANT ALL ON public.demo_account_switches TO service_role;
REVOKE ALL ON public.demo_account_switches FROM anon, authenticated;
ALTER TABLE public.demo_account_switches ENABLE ROW LEVEL SECURITY;
-- No user policies: these testing records are accessible only to the trusted server.
CREATE INDEX demo_account_switches_owner_time_idx ON public.demo_account_switches(owner_id, created_at DESC);
CREATE INDEX demo_account_switches_tenant_idx ON public.demo_account_switches(tenant_id);
CREATE INDEX demo_account_switches_caller_idx ON public.demo_account_switches(caller_id);
CREATE INDEX demo_account_switches_target_idx ON public.demo_account_switches(target_id);

CREATE FUNCTION public.reserve_demo_account_switch(p_owner_id uuid, p_caller_id uuid, p_target_id uuid, p_idempotency_key uuid)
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
  IF NOT FOUND OR (v_caller.id <> v_owner.id AND lower(v_caller.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_target FROM public.users WHERE id = p_target_id AND tenant_id = v_owner.tenant_id AND status = 'active';
  IF NOT FOUND OR (v_target.id <> v_owner.id AND lower(v_target.email) NOT IN ('akin.manager@giggles.demo','damaris.store@giggles.demo','tunde.rep@giggles.demo','ngozi.rep@giggles.demo','ibrahim.rep@giggles.demo')) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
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

CREATE FUNCTION public.complete_demo_account_switch(p_idempotency_key uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE v_switch public.demo_account_switches; v_owner public.users; v_target public.users;
BEGIN
  IF current_user <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_switch FROM public.demo_account_switches WHERE id = p_idempotency_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Switch reservation not found'; END IF;
  IF v_switch.completed_at IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO v_owner FROM public.users WHERE id = v_switch.owner_id AND role = 'owner' AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_target FROM public.users WHERE id = v_switch.target_id AND tenant_id = v_switch.tenant_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  -- Both completion and the existing audit entry commit together; retries do not duplicate either.
  UPDATE public.demo_account_switches SET completed_at = clock_timestamp() WHERE id = p_idempotency_key;
  INSERT INTO public.activities(tenant_id, action, subject, actor_id, entity, entity_id, emergency, metadata)
  VALUES(v_switch.tenant_id, 'demo_account_switch', 'Testing account switch to ' || v_target.email, v_owner.id, 'users', v_target.id::text, false,
    jsonb_build_object('original_owner_id', v_owner.id, 'caller_id', v_switch.caller_id, 'target_id', v_target.id, 'switch_id', v_switch.id));
END;
$$;
REVOKE ALL ON FUNCTION public.complete_demo_account_switch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_demo_account_switch(uuid) TO service_role;