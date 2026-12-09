-- Phase 1 (staff onboarding, after the client call): the invite email opens the staff
-- onboarding form. The Owner never fills it in herself, but everyone she or a manager
-- invites does, and the account stays locked until the Owner approves the form.
--
-- 1. onboardings.team_invite_id links a form to the invite that sent it.
-- 2. create_team_invite takes the hash of a new form link (p_onboarding_token_hash) and
--    creates the form with the invite, prefilled (name, email, phone, role, branch).
--    Without it (the onboarding module switched off) nothing changes.
-- 3. handle_new_user path C: an invite with a form creates the account 'pending' with no
--    role (as a form sign-up does) and no approval request; the Owner approves the form.
-- 4. submit_onboarding: the invite's form is submitted with the invited email only, and
--    submitting links it to the invited account (the link then closes as after sign-up).
-- 5. invite_onboarding_account (server only): the locked account a still-open invite form
--    belongs to, so the server can set the invitee's password from the form.
-- 6. get_onboarding_by_token also returns from_invite (the form then fixes the email).
-- 7. revoke_team_invite and a repeat invite also close the old form link.
-- 8. reject_onboarding clears the invite's link to the account before deleting the login.
-- 9. check_status_change: nobody switches an account on or off while its form is open.
-- Existing accounts, invites, forms and requests are not changed.

ALTER TABLE public.onboardings ADD COLUMN IF NOT EXISTS team_invite_id UUID REFERENCES public.team_invites(id);
CREATE UNIQUE INDEX IF NOT EXISTS onboardings_team_invite_idx ON public.onboardings (team_invite_id) WHERE team_invite_id IS NOT NULL;
COMMENT ON COLUMN public.onboardings.team_invite_id IS 'The team invite whose email opened this form; NULL for a link the Owner copied by hand.';

-- 2. create_team_invite --------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_team_invite(TEXT, TEXT, TEXT, TEXT, TEXT, UUID);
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
  IF p_role NOT IN ('manager', 'storekeeper', 'sales_rep') THEN PERFORM app_private.fail('Choose a role', 'role'); END IF;
  IF v_actor.role = 'manager' AND p_role = 'manager' THEN PERFORM app_private.deny('Only the Owner can invite a manager.'); END IF;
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
            CASE p_role WHEN 'manager' THEN 'Manager' WHEN 'storekeeper' THEN 'Storekeeper' ELSE 'Sales representative' END,
            CASE p_role WHEN 'manager' THEN 'Management' WHEN 'storekeeper' THEN 'Store' ELSE 'Sales' END,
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

-- 7. revoke_team_invite ---------------------------------------------------------------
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
  UPDATE public.onboardings SET token_revoked = TRUE
   WHERE team_invite_id = v_row.id AND status IN ('invited', 'in_progress') AND user_id IS NULL;
  PERFORM app_private.audit(v_actor, 'Team invite revoked', v_row.email, 'team_member', v_row.id::TEXT, NULL);
  RETURN v_row;
END;
$$;

-- 3. handle_new_user ------------------------------------------------------------------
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
  v_inviter_role    TEXT;
  v_status          TEXT;
  v_request_id      UUID;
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
    -- A form sent by a team invite belongs to the invited account (path C).
    IF v_onb.team_invite_id IS NOT NULL THEN
      RAISE EXCEPTION 'This onboarding form already has an account. Submit the form to finish.';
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
  -- Path C: Giggles team invite (sent by the Owner or a manager).
  -- With an onboarding form (the module is on): the account is created 'pending'
  -- with no role, like a form sign-up; the Owner approves the submitted form
  -- (approve_onboarding), which gives the role and switches the account on.
  -- Without a form: an Owner's invite is active at once; a manager's is 'pending'
  -- and the Owner confirms it in Approvals (approve_requests / reject_request).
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

    IF EXISTS (SELECT 1 FROM public.onboardings WHERE team_invite_id = v_inv.id) THEN
      INSERT INTO public.users (id, tenant_id, first_name, last_name, email, phone, role, status, branch_id, joined_at)
      VALUES (NEW.id, v_inv.tenant_id, v_inv.first_name, v_inv.last_name, LOWER(NEW.email), v_inv.phone, NULL, 'pending', v_inv.branch_id, NOW());
      UPDATE public.team_invites SET used_at = NOW(), user_id = NEW.id WHERE id = v_invite_id;
      RETURN NEW;
    END IF;

    SELECT role INTO v_inviter_role FROM public.users WHERE id = v_inv.invited_by;
    v_status := CASE WHEN v_inviter_role = 'owner' THEN 'active' ELSE 'pending' END;

    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, phone, role, status, branch_id, joined_at)
    VALUES (NEW.id, v_inv.tenant_id, v_inv.first_name, v_inv.last_name, LOWER(NEW.email), v_inv.phone, v_inv.role, v_status, v_inv.branch_id, NOW());

    UPDATE public.team_invites SET used_at = NOW(), user_id = NEW.id WHERE id = v_invite_id;

    IF v_status = 'pending' THEN
      INSERT INTO public.approval_requests (tenant_id, type, status, branch_id, requested_by, requested_at, member_data)
      VALUES (v_inv.tenant_id, 'team_member', 'pending', v_inv.branch_id, v_inv.invited_by, NOW(),
              pg_catalog.jsonb_build_object(
                'name', TRIM(v_inv.first_name || ' ' || v_inv.last_name), 'email', LOWER(NEW.email),
                'role', v_inv.role, 'branchId', v_inv.branch_id, 'phone', v_inv.phone,
                'userId', NEW.id, 'inviteId', v_inv.id))
      RETURNING id INTO v_request_id;
      PERFORM app_private.notify_owners(v_inv.tenant_id, 'approval_requested', 'approval_request', v_request_id::TEXT,
        TRIM(v_inv.first_name || ' ' || v_inv.last_name) || ' (' || REPLACE(v_inv.role, '_', ' ') || ') signed up from '
        || COALESCE(app_private.full_name(v_inv.invited_by), 'a manager') || '''s invite and is waiting for you to confirm the account');
    END IF;
    RETURN NEW;
  END IF;

  ------------------------------------------------------------------
  -- Anything else -> closed
  ------------------------------------------------------------------
  RAISE EXCEPTION 'Sign-up is closed. Ask your organization owner for an invite.';
END;
$function$;

-- 6. get_onboarding_by_token (adds from_invite) ---------------------------------------
DROP FUNCTION IF EXISTS public.get_onboarding_by_token(TEXT);
CREATE OR REPLACE FUNCTION public.get_onboarding_by_token(p_token TEXT)
RETURNS TABLE (
  id UUID, tenant_id UUID, user_id UUID, employee_id TEXT, job_title TEXT,
  department TEXT, start_date DATE, status TEXT, step INTEGER, data JSONB,
  correction_note TEXT, guarantor_status TEXT, guarantor_token TEXT,
  token_expires_at TIMESTAMPTZ, token_revoked BOOLEAN, used_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ, created_at TIMESTAMPTZ, from_invite BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT := public.hash_token(p_token);
BEGIN
  RETURN QUERY
  SELECT o.id, o.tenant_id, o.user_id, o.employee_id, o.job_title,
         o.department, o.start_date, o.status, o.step, o.data,
         o.correction_note, o.guarantor_status, o.guarantor_token,
         o.token_expires_at, o.token_revoked, o.used_at,
         o.submitted_at, o.created_at, o.team_invite_id IS NOT NULL
  FROM public.onboardings o
  WHERE o.token_hash = v_hash
    AND o.token_revoked = FALSE
    AND o.token_expires_at > NOW()
    AND o.status IN ('invited', 'in_progress', 'submitted')
    -- After sign-up the token route closes, unless the owner asked for corrections.
    AND (o.user_id IS NULL OR o.correction_note IS NOT NULL);
END;
$$;
COMMENT ON FUNCTION public.get_onboarding_by_token IS 'Public: fetch an onboarding invite by raw token (hashed). Returned before sign-up, or after it while the owner has requested corrections. from_invite: the form was sent by a team invite email.';

-- 4. submit_onboarding ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_onboarding(
  p_token TEXT,
  p_data JSONB,
  p_email TEXT
)
RETURNS TABLE (id UUID, status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT := public.hash_token(p_token);
  v_onb RECORD;
  v_email TEXT := LOWER(TRIM(p_email));
  v_base TEXT;
  v_candidate TEXT;
  v_n INTEGER := 0;
  v_data JSONB := p_data;
  v_inv public.team_invites;
  v_account UUID;
BEGIN
  IF v_email IS NULL OR v_email = '' OR v_email !~ '^[^@]+@[^@]+\.[^@]+$' THEN
    RAISE EXCEPTION 'A valid email is required.';
  END IF;

  SELECT o.* INTO v_onb FROM public.onboardings AS o
  WHERE o.token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid onboarding invitation.'; END IF;
  IF v_onb.token_revoked THEN RAISE EXCEPTION 'This onboarding invitation has been revoked.'; END IF;
  IF v_onb.token_expires_at < NOW() THEN RAISE EXCEPTION 'This onboarding invitation has expired.'; END IF;
  IF v_onb.user_id IS NOT NULL AND v_onb.correction_note IS NULL THEN RAISE EXCEPTION 'This onboarding invitation has already been used.'; END IF;
  IF v_onb.status NOT IN ('invited', 'in_progress', 'submitted') THEN
    RAISE EXCEPTION 'This onboarding can no longer be submitted.';
  END IF;

  -- A resubmission after corrections keeps the account's email.
  IF v_onb.user_id IS NOT NULL AND v_email IS DISTINCT FROM v_onb.submitter_email THEN
    RAISE EXCEPTION 'Use the email you registered with (%). It cannot be changed.', v_onb.submitter_email;
  END IF;

  -- A form sent by a team invite belongs to the invited (locked) account, with the
  -- invited email; submitting links the two.
  IF v_onb.team_invite_id IS NOT NULL AND v_onb.user_id IS NULL THEN
    SELECT * INTO v_inv FROM public.team_invites AS t WHERE t.id = v_onb.team_invite_id;
    IF v_email IS DISTINCT FROM LOWER(v_inv.email) THEN
      RAISE EXCEPTION 'Use the email your invite was sent to (%). It cannot be changed.', LOWER(v_inv.email);
    END IF;
    SELECT u.id INTO v_account FROM public.users AS u
     WHERE u.id = v_inv.user_id AND u.tenant_id = v_onb.tenant_id AND u.status = 'pending' AND u.role IS NULL;
    IF v_account IS NULL THEN
      RAISE EXCEPTION 'This invite has no account waiting for this form. Ask for a new invite.';
    END IF;
  END IF;

  -- The guarantor form must be complete, filled by the guarantor through their
  -- link or by the applicant on their behalf (submit_guarantor_on_behalf).
  IF v_onb.guarantor_status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'Your guarantor form is not complete yet. Send the link to your guarantor or fill it in on their behalf, then submit.';
  END IF;

  -- Refuse if another onboarding was already submitted with the same email and is pending review,
  -- to avoid duplicate accounts.
  IF EXISTS (
    SELECT 1 FROM public.onboardings AS other
    WHERE other.submitter_email = v_email AND other.status = 'submitted' AND other.id <> v_onb.id
  ) THEN
    RAISE EXCEPTION 'An onboarding submission for this email is already awaiting review.';
  END IF;

  -- An email that already has an account (e.g. the owner's) cannot be used: sign-up
  -- would silently create nothing, leaving a submission that can never be approved.
  -- The invited account itself is this form's own.
  IF EXISTS (
    SELECT 1 FROM auth.users AS au
    WHERE LOWER(au.email) = v_email AND au.id IS DISTINCT FROM COALESCE(v_onb.user_id, v_account)
  ) OR EXISTS (
    SELECT 1 FROM public.users AS pu
    WHERE LOWER(pu.email) = v_email AND pu.id IS DISTINCT FROM COALESCE(v_onb.user_id, v_account)
  ) THEN
    RAISE EXCEPTION 'An account with this email already exists. Use your own email address.';
  END IF;

  -- Company e-mail ID: first to submit keeps firstname.surname, later ones get 01, 02, …
  v_base := REGEXP_REPLACE(LOWER(COALESCE(
              NULLIF(p_data ->> 'preferredEmailId', ''),
              CONCAT_WS('.', NULLIF(p_data ->> 'firstName', ''), NULLIF(p_data ->> 'lastName', '')))),
            '[^a-z0-9.]', '', 'g');
  v_base := TRIM(BOTH '.' FROM v_base);
  IF v_base <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(v_onb.tenant_id::TEXT || ':' || v_base, 0));
    LOOP
      v_candidate := v_base || CASE WHEN v_n = 0 THEN '' ELSE LPAD(v_n::TEXT, 2, '0') END;
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.onboardings AS other
        WHERE other.tenant_id = v_onb.tenant_id
          AND other.id <> v_onb.id
          AND other.status IN ('submitted', 'approved')
          AND other.data ->> 'preferredEmailId' = v_candidate
      );
      v_n := v_n + 1;
    END LOOP;
    v_data := jsonb_set(p_data, '{preferredEmailId}', to_jsonb(v_candidate));
  END IF;

  UPDATE public.onboardings AS o
  SET data = v_data,
      status = 'submitted',
      submitter_email = v_email,
      submitted_at = NOW(),
      -- An invite's form is linked to the invited account now (as a sign-up would).
      user_id = COALESCE(o.user_id, v_account),
      -- A resubmission after corrections closes the link again.
      -- Submitting answers any corrections request.
      correction_note = NULL,
      used_at = CASE WHEN o.user_id IS NOT NULL OR v_account IS NOT NULL THEN NOW() ELSE o.used_at END
  WHERE o.id = v_onb.id
  RETURNING o.id, o.status INTO v_onb.id, v_onb.status;

  -- The invited account takes the name and phone from the form.
  IF v_account IS NOT NULL THEN
    UPDATE public.users AS u
       SET first_name = COALESCE(NULLIF(TRIM(p_data ->> 'firstName'), ''), u.first_name),
           last_name = COALESCE(NULLIF(TRIM(p_data ->> 'lastName'), ''), u.last_name),
           phone = COALESCE(NULLIF(TRIM(p_data ->> 'phone'), ''), u.phone),
           updated_at = NOW()
     WHERE u.id = v_account;
  END IF;

  -- Notify the owner(s) of the tenant.
  INSERT INTO public.notifications (tenant_id, recipient_id, type, entity_type, entity_id, message)
  SELECT v_onb.tenant_id, u.id, 'onboarding_submitted', 'onboarding', v_onb.id::TEXT,
         'New onboarding submission from ' || v_email
  FROM public.users u
  WHERE u.tenant_id = v_onb.tenant_id AND u.role = 'owner' AND u.status = 'active';

  RETURN QUERY SELECT v_onb.id, v_onb.status;
END;
$$;

-- 5. invite_onboarding_account (server only) -----------------------------------------
-- The locked account an invite's still-open form belongs to. The server sets the
-- invitee's password from the form's last step with it, then submits the form, which
-- closes the link: a password can be set this way only before the first submission.
CREATE OR REPLACE FUNCTION public.invite_onboarding_account(p_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_user UUID;
BEGIN
  SELECT u.id INTO v_user
    FROM public.onboardings o
    JOIN public.team_invites t ON t.id = o.team_invite_id
    JOIN public.users u ON u.id = t.user_id AND u.tenant_id = o.tenant_id
   WHERE o.token_hash = public.hash_token(p_token)
     AND o.token_revoked = FALSE
     AND o.token_expires_at > NOW()
     AND o.status IN ('invited', 'in_progress', 'submitted')
     AND o.user_id IS NULL
     AND u.status = 'pending' AND u.role IS NULL;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'This onboarding link can no longer be used. Ask for a new invite.';
  END IF;
  RETURN v_user;
END;
$$;
REVOKE ALL ON FUNCTION public.invite_onboarding_account(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_onboarding_account(TEXT) TO service_role;

-- 8. reject_onboarding ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_onboarding(
  p_onboarding_id UUID,
  p_reason TEXT
)
RETURNS TABLE (id UUID, status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_onb RECORD;
  v_actor UUID := auth.uid();
BEGIN
  IF COALESCE(public.get_user_role() = 'owner', FALSE) = FALSE THEN
    RAISE EXCEPTION 'Only the owner can reject onboarding submissions.';
  END IF;
  IF COALESCE(length(TRIM(p_reason)), 0) < 5 THEN
    RAISE EXCEPTION 'Give a reason for rejecting.';
  END IF;

  SELECT o.* INTO v_onb FROM public.onboardings AS o
  WHERE o.id = p_onboarding_id AND o.tenant_id = public.get_user_tenant_id()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding not found.'; END IF;
  IF v_onb.status NOT IN ('submitted') THEN
    RAISE EXCEPTION 'Only a submitted onboarding can be rejected.';
  END IF;

  PERFORM public.create_audit_log(
    v_onb.tenant_id, v_actor,
    'Team onboarding rejected and deleted',
    CONCAT_WS(' · ', v_onb.employee_id,
      NULLIF(TRIM(CONCAT_WS(' ', v_onb.data ->> 'firstName', v_onb.data ->> 'lastName')), ''),
      v_onb.submitter_email, TRIM(p_reason)),
    'team_member', v_onb.id::TEXT, FALSE, NULL
  );

  DELETE FROM public.onboardings AS o WHERE o.id = v_onb.id;

  IF v_onb.user_id IS NOT NULL THEN
    -- The invite keeps its record but no longer points at the login removed below.
    UPDATE public.team_invites AS t SET user_id = NULL
     WHERE t.user_id = v_onb.user_id
       AND EXISTS (SELECT 1 FROM public.users AS u
                    WHERE u.id = v_onb.user_id AND u.role IS NULL AND u.status IN ('pending', 'rejected'));
    -- Deleting the login cascades to the pending profile and its notifications.
    DELETE FROM auth.users AS au
    WHERE au.id = v_onb.user_id
      AND EXISTS (
        SELECT 1 FROM public.users AS u
        WHERE u.id = au.id AND u.role IS NULL AND u.status IN ('pending', 'rejected')
      );
  END IF;

  RETURN QUERY SELECT v_onb.id, 'rejected'::TEXT;
END;
$$;

-- 9. check_status_change --------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.check_status_change(p_actor public.users, p_member public.users, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
  IF p_status IS NOT DISTINCT FROM p_member.status THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.approval_requests a
              WHERE a.tenant_id = p_member.tenant_id AND a.type = 'team_member' AND a.status = 'pending'
                AND a.member_data ->> 'userId' = p_member.id::TEXT) THEN
    PERFORM app_private.fail('This person is waiting for the Owner. Confirm or decline them in Approvals.', 'status');
  END IF;
  -- An invitee is switched on only by the Owner approving their onboarding form.
  IF EXISTS (SELECT 1 FROM public.onboardings o
               JOIN public.team_invites t ON t.id = o.team_invite_id
              WHERE t.user_id = p_member.id AND o.status <> 'approved') THEN
    PERFORM app_private.fail('This person is still onboarding. The Owner approves their form on their team page.', 'status');
  END IF;
  IF p_status = 'active' AND p_actor.role <> 'owner' THEN
    PERFORM app_private.deny('Only the Owner can activate an account.');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION app_private.check_status_change(public.users, public.users, TEXT) FROM PUBLIC, anon, authenticated;
