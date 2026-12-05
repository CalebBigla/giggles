CREATE OR REPLACE FUNCTION public.complete_demo_account_switch(p_idempotency_key uuid)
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
  UPDATE public.demo_account_switches SET completed_at = clock_timestamp() WHERE id = p_idempotency_key;
  -- Use the existing session category; do not modify the audit log's validation rules.
  INSERT INTO public.activities(tenant_id, action, subject, actor_id, entity, entity_id, emergency, metadata)
  VALUES(v_switch.tenant_id, 'demo_account_switch', 'Testing account switch to ' || v_target.email, v_owner.id, 'session', v_target.id::text, false,
    jsonb_build_object('original_owner_id', v_owner.id, 'caller_id', v_switch.caller_id, 'target_id', v_target.id, 'switch_id', v_switch.id));
END;
$$;
REVOKE ALL ON FUNCTION public.complete_demo_account_switch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_demo_account_switch(uuid) TO service_role;