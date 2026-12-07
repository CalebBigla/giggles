-- 1. Customer channel ----------------------------------------------------------
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS channel TEXT;
UPDATE public.customers SET channel = 'general_trade' WHERE channel IS NULL;
ALTER TABLE public.customers ALTER COLUMN channel SET DEFAULT 'general_trade';
ALTER TABLE public.customers ALTER COLUMN channel SET NOT NULL;
ALTER TABLE public.customers ADD CONSTRAINT customers_channel_check CHECK (channel IN ('modern_trade', 'general_trade'));

-- 2. Giggles product categories (checked only when the category is set or changed)
CREATE OR REPLACE FUNCTION app_private.check_giggles_category()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW.category IS DISTINCT FROM OLD.category)
     AND NEW.category NOT IN ('Newborn', 'Small', 'Medium', 'Large', 'XL', 'Pants', 'Wipes') THEN
    RAISE EXCEPTION 'Choose a category: Newborn, Small, Medium, Large, XL, Pants or Wipes' USING ERRCODE = 'P0001', HINT = 'category';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS products_giggles_category ON public.products;
CREATE TRIGGER products_giggles_category BEFORE INSERT OR UPDATE OF category ON public.products
  FOR EACH ROW EXECUTE FUNCTION app_private.check_giggles_category();

-- 3. Customer RPC overloads with channel; storekeepers may add warehouse customers
CREATE OR REPLACE FUNCTION public.create_customer(
  p_name TEXT, p_contact_person TEXT, p_phone TEXT, p_email TEXT, p_address TEXT, p_channel TEXT
)
RETURNS public.customers
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customers;
BEGIN
  IF v_actor.role NOT IN ('sales_rep', 'storekeeper') THEN PERFORM app_private.deny('Only sales representatives and the storekeeper can add customers'); END IF;
  IF COALESCE(p_channel, '') NOT IN ('modern_trade', 'general_trade') THEN PERFORM app_private.fail('Choose a channel', 'channel'); END IF;
  PERFORM app_private.check_customer(v_actor, p_name, p_phone, p_email, NULL);
  INSERT INTO public.customers (tenant_id, branch_id, name, contact_person, phone, email, address, status, created_by, assigned_rep_id, channel)
  VALUES (v_actor.tenant_id, v_actor.branch_id, TRIM(p_name), TRIM(COALESCE(p_contact_person, '')), TRIM(p_phone),
          NULLIF(TRIM(p_email), ''), TRIM(COALESCE(p_address, '')), 'active', v_actor.id,
          CASE WHEN v_actor.role = 'sales_rep' THEN v_actor.id END, p_channel)
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Customer created', v_row.name, 'customer', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.id, 'channel', v_row.channel));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_customer(
  p_customer_id UUID, p_name TEXT, p_contact_person TEXT, p_phone TEXT, p_email TEXT, p_address TEXT, p_channel TEXT
)
RETURNS public.customers
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.customers;
BEGIN
  SELECT * INTO v_row FROM public.customers WHERE id = p_customer_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Customer not found'); END IF;
  IF NOT ((v_actor.role = 'sales_rep' AND v_row.assigned_rep_id = v_actor.id)
       OR (v_actor.role = 'storekeeper' AND v_row.assigned_rep_id IS NULL AND v_row.branch_id = v_actor.branch_id)) THEN
    PERFORM app_private.deny('You cannot edit this customer');
  END IF;
  IF COALESCE(p_channel, '') NOT IN ('modern_trade', 'general_trade') THEN PERFORM app_private.fail('Choose a channel', 'channel'); END IF;
  PERFORM app_private.check_customer(v_actor, p_name, p_phone, p_email, v_row.id);
  UPDATE public.customers
     SET name = TRIM(p_name), contact_person = TRIM(COALESCE(p_contact_person, '')), phone = TRIM(p_phone),
         email = NULLIF(TRIM(p_email), ''), address = TRIM(COALESCE(p_address, '')), channel = p_channel,
         updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Customer updated', v_row.name, 'customer', v_row.id::TEXT,
    pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'customerId', v_row.id, 'channel', v_row.channel));
  RETURN v_row;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_customer(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.update_customer(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_customer(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 4. Team invites --------------------------------------------------------------
CREATE TABLE public.team_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  branch_id UUID REFERENCES public.branches(id),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('manager', 'storekeeper', 'sales_rep')),
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  user_id UUID REFERENCES public.users(id),
  invited_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.team_invites TO authenticated;
GRANT ALL ON public.team_invites TO service_role;
ALTER TABLE public.team_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY team_invites_select ON public.team_invites FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.get_user_tenant_id())
    AND (SELECT public.get_user_role()) IN ('owner', 'manager'));
CREATE INDEX team_invites_tenant_idx ON public.team_invites (tenant_id, created_at DESC);
CREATE INDEX team_invites_email_idx ON public.team_invites (lower(email));

CREATE OR REPLACE FUNCTION public.create_team_invite(
  p_first_name TEXT, p_last_name TEXT, p_email TEXT, p_phone TEXT, p_role TEXT, p_idempotency_key UUID DEFAULT NULL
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
  v_result JSONB;
  v_prior JSONB := app_private.replay(p_idempotency_key, 'create_team_invite');
BEGIN
  IF v_prior IS NOT NULL THEN RETURN v_prior; END IF;
  IF v_actor.role NOT IN ('owner', 'manager') THEN PERFORM app_private.deny('You don''t have permission to invite team members.'); END IF;
  IF p_role NOT IN ('manager', 'storekeeper', 'sales_rep') THEN PERFORM app_private.fail('Choose a role', 'role'); END IF;
  IF v_actor.role = 'manager' AND p_role = 'manager' THEN PERFORM app_private.deny('Only the Owner can invite a manager.'); END IF;
  IF LENGTH(TRIM(COALESCE(p_first_name, ''))) < 1 THEN PERFORM app_private.fail('Enter a first name.', 'firstName'); END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN PERFORM app_private.fail('Enter a valid email.', 'email'); END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = v_email) THEN PERFORM app_private.fail('This email already has an account.', 'email'); END IF;
  v_branch := COALESCE(v_actor.branch_id,
    (SELECT id FROM public.branches WHERE tenant_id = v_actor.tenant_id AND status = 'active' ORDER BY created_at LIMIT 1));
  UPDATE public.team_invites SET revoked_at = now()
   WHERE tenant_id = v_actor.tenant_id AND LOWER(email) = v_email AND used_at IS NULL AND revoked_at IS NULL;
  INSERT INTO public.team_invites (tenant_id, branch_id, first_name, last_name, email, phone, role, token_hash, invited_by)
  VALUES (v_actor.tenant_id, v_branch, TRIM(p_first_name), TRIM(COALESCE(p_last_name, '')), v_email,
          NULLIF(TRIM(COALESCE(p_phone, '')), ''), p_role, public.hash_token(v_token), v_actor.id)
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Team member invited', v_row.first_name || ' ' || v_row.last_name || ' · ' || v_row.email,
    'team_member', v_row.id::TEXT, pg_catalog.jsonb_build_object('role', v_row.role, 'email', v_row.email));
  v_result := pg_catalog.jsonb_build_object('id', v_row.id, 'email', v_row.email, 'tokenHash', v_row.token_hash,
    'firstName', v_row.first_name, 'lastName', v_row.last_name);
  PERFORM app_private.remember(p_idempotency_key, 'create_team_invite', v_result);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_team_invite(p_invite_id UUID)
RETURNS public.team_invites
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.team_invites;
BEGIN
  IF v_actor.role NOT IN ('owner', 'manager') THEN PERFORM app_private.deny('You don''t have permission to manage invites.'); END IF;
  UPDATE public.team_invites SET revoked_at = now()
   WHERE id = p_invite_id AND tenant_id = v_actor.tenant_id AND used_at IS NULL AND revoked_at IS NULL
   RETURNING * INTO v_row;
  IF NOT FOUND THEN PERFORM app_private.fail('Invite not found or already used'); END IF;
  PERFORM app_private.audit(v_actor, 'Team invite revoked', v_row.email, 'team_member', v_row.id::TEXT, NULL);
  RETURN v_row;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.revoke_team_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_team_invite(UUID) TO authenticated;

-- 5. Signup trigger: paths A and B unchanged, new path C for team invites
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_is_owner        BOOLEAN;
  v_onboarding_id   UUID;
  v_token_hash      TEXT;
  v_first_name      TEXT;
  v_last_name       TEXT;
  v_org_name        TEXT;
  v_org_legal_name  TEXT;
  v_org_phone       TEXT;
  v_tenant_id       UUID;
  v_onb             RECORD;
  v_invite_id       UUID;
  v_inv             RECORD;
BEGIN
  v_is_owner       := COALESCE((NEW.raw_user_meta_data ->> 'is_owner')::BOOLEAN, FALSE);
  v_onboarding_id  := NULLIF(NEW.raw_user_meta_data ->> 'onboarding_id', '')::UUID;
  v_token_hash     := NEW.raw_user_meta_data ->> 'onboarding_token_hash';
  v_first_name      := COALESCE(NEW.raw_user_meta_data ->> 'first_name', '');
  v_last_name       := COALESCE(NEW.raw_user_meta_data ->> 'last_name', '');
  v_org_name        := NEW.raw_user_meta_data ->> 'org_name';
  v_org_legal_name  := NEW.raw_user_meta_data ->> 'org_legal_name';
  v_org_phone       := NEW.raw_user_meta_data ->> 'org_phone';

  ------------------------------------------------------------------
  -- Path A: first-owner bootstrap
  ------------------------------------------------------------------
  IF v_is_owner THEN
    IF EXISTS (SELECT 1 FROM public.users WHERE role = 'owner') THEN
      RAISE EXCEPTION 'Owner account already exists. Sign-up is closed.';
    END IF;

    INSERT INTO public.tenants (name, legal_name, business_email, phone)
    VALUES (
      COALESCE(NULLIF(v_org_name, ''), 'My Organization'),
      COALESCE(NULLIF(v_org_legal_name, ''), COALESCE(NULLIF(v_org_name, ''), 'My Organization')),
      COALESCE(NEW.email, ''),
      COALESCE(NULLIF(v_org_phone, ''), '')
    )
    RETURNING id INTO v_tenant_id;

    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, phone, role, status, joined_at)
    VALUES (NEW.id, v_tenant_id, v_first_name, v_last_name, NEW.email, NULL, 'owner', 'active', NOW());

    RETURN NEW;
  END IF;

  ------------------------------------------------------------------
  -- Path B: staff onboarding signup
  ------------------------------------------------------------------
  IF v_onboarding_id IS NOT NULL THEN
    SELECT * INTO v_onb FROM public.onboardings
    WHERE id = v_onboarding_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid onboarding invitation.';
    END IF;

    IF v_onb.token_hash IS DISTINCT FROM v_token_hash THEN
      RAISE EXCEPTION 'Invalid onboarding invitation token.';
    END IF;
    IF v_onb.status <> 'submitted' THEN
      RAISE EXCEPTION 'The onboarding form must be submitted before creating an account.';
    END IF;
    IF v_onb.user_id IS NOT NULL THEN
      RAISE EXCEPTION 'This onboarding invitation has already been used.';
    END IF;
    IF v_onb.token_revoked THEN
      RAISE EXCEPTION 'This onboarding invitation has been revoked.';
    END IF;
    IF v_onb.token_expires_at < NOW() THEN
      RAISE EXCEPTION 'This onboarding invitation has expired.';
    END IF;
    IF v_onb.submitter_email IS NOT NULL AND v_onb.submitter_email <> LOWER(NEW.email) THEN
      RAISE EXCEPTION 'The email does not match the onboarding submission.';
    END IF;

    -- Create a PENDING profile. role is NULL -> get_user_role() returns NULL -> all
    -- role-based RLS policies deny. The owner assigns role + branch at approval.
    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, phone, role, status)
    VALUES (NEW.id, v_onb.tenant_id, v_first_name, v_last_name, NEW.email, NULL, NULL, 'pending');

    -- Link the onboarding to the new user and consume the token.
    UPDATE public.onboardings
    SET user_id = NEW.id,
        used_at = NOW()
    WHERE id = v_onboarding_id;

    RETURN NEW;
  END IF;

  ------------------------------------------------------------------
  -- Path C: Giggles team invite (sent by the Owner or a manager)
  ------------------------------------------------------------------
  v_invite_id := NULLIF(NEW.raw_user_meta_data ->> 'team_invite_id', '')::UUID;
  IF v_invite_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.team_invites WHERE id = v_invite_id FOR UPDATE;
    IF NOT FOUND OR v_inv.token_hash IS DISTINCT FROM (NEW.raw_user_meta_data ->> 'team_invite_token_hash') THEN
      RAISE EXCEPTION 'Invalid team invitation.';
    END IF;
    IF v_inv.used_at IS NOT NULL OR v_inv.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'This invitation is no longer valid.';
    END IF;
    IF v_inv.expires_at < NOW() THEN
      RAISE EXCEPTION 'This invitation has expired.';
    END IF;
    IF LOWER(v_inv.email) <> LOWER(NEW.email) THEN
      RAISE EXCEPTION 'The email does not match the invitation.';
    END IF;

    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, phone, role, status, branch_id, joined_at)
    VALUES (NEW.id, v_inv.tenant_id, v_inv.first_name, v_inv.last_name, LOWER(NEW.email), v_inv.phone, v_inv.role, 'active', v_inv.branch_id, NOW());

    UPDATE public.team_invites SET used_at = NOW(), user_id = NEW.id WHERE id = v_invite_id;
    RETURN NEW;
  END IF;

  ------------------------------------------------------------------
  -- Anything else -> closed
  ------------------------------------------------------------------
  RAISE EXCEPTION 'Sign-up is closed. Ask your organization owner for an invite.';
END;
$function$;

-- 6. Customer visits -------------------------------------------------------------
CREATE TABLE public.customer_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  branch_id UUID REFERENCES public.branches(id),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  rep_id UUID NOT NULL REFERENCES public.users(id),
  check_in_at TIMESTAMPTZ NOT NULL,
  check_in_received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  check_in_lat DOUBLE PRECISION,
  check_in_lng DOUBLE PRECISION,
  check_in_accuracy DOUBLE PRECISION,
  check_out_at TIMESTAMPTZ,
  check_out_lat DOUBLE PRECISION,
  check_out_lng DOUBLE PRECISION,
  outcome TEXT CHECK (outcome IN ('order_taken', 'no_order', 'follow_up')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.customer_visits TO authenticated;
GRANT ALL ON public.customer_visits TO service_role;
ALTER TABLE public.customer_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_visits_select ON public.customer_visits FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.get_user_tenant_id())
    AND (rep_id = (SELECT auth.uid()) OR (SELECT public.get_user_role()) IN ('owner', 'manager')));
CREATE INDEX customer_visits_rep_idx ON public.customer_visits (tenant_id, rep_id, check_in_at DESC);
CREATE INDEX customer_visits_customer_idx ON public.customer_visits (customer_id);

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
  IF EXISTS (SELECT 1 FROM public.customer_visits WHERE rep_id = v_actor.id AND check_out_at IS NULL) THEN
    PERFORM app_private.fail('Check out of your current visit first');
  END IF;
  INSERT INTO public.customer_visits (tenant_id, branch_id, customer_id, rep_id, check_in_at, check_in_lat, check_in_lng, check_in_accuracy)
  VALUES (v_actor.tenant_id, v_customer.branch_id, v_customer.id, v_actor.id,
          LEAST(COALESCE(p_client_time, now()), now()), p_lat, p_lng, p_accuracy)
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
  IF COALESCE(p_outcome, '') NOT IN ('order_taken', 'no_order', 'follow_up') THEN PERFORM app_private.fail('Choose an outcome', 'outcome'); END IF;
  SELECT * INTO v_row FROM public.customer_visits WHERE id = p_visit_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND OR v_row.rep_id <> v_actor.id THEN PERFORM app_private.deny('This is not your visit'); END IF;
  IF v_row.check_out_at IS NOT NULL THEN PERFORM app_private.fail('Already checked out'); END IF;
  UPDATE public.customer_visits
     SET check_out_at = GREATEST(LEAST(COALESCE(p_client_time, now()), now()), v_row.check_in_at),
         check_out_lat = p_lat, check_out_lng = p_lng, outcome = p_outcome, note = NULLIF(TRIM(COALESCE(p_note, '')), '')
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Visit check-out', p_outcome, 'customer', v_row.customer_id::TEXT,
    pg_catalog.jsonb_build_object('visitId', v_row.id, 'outcome', p_outcome));
  PERFORM app_private.remember(p_idempotency_key, 'check_out_visit', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_in_visit(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_visit(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.check_out_visit(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_out_visit(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, TIMESTAMPTZ, UUID) TO authenticated;