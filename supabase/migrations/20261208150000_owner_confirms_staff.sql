-- Phase 1 (owner confirms staff): a manager invites and onboards new staff, the
-- Owner confirms the account. See docs/PERMISSIONS.md and AGENTS.md.
--
-- 1. handle_new_user: a manager's invite creates the account 'pending' (locked) and
--    an approval request for the Owner; an Owner's invite is active at once (unchanged).
-- 2. approve_requests / reject_request: confirming activates the account, declining
--    leaves it locked ('rejected'); the inviting manager is notified either way.
-- 3. set_team_member_status / update_team_member: only the Owner switches an account
--    on; a manager can still switch one off.
-- Existing accounts, invites and requests are not changed.

-- Who may change an account's status. A manager can switch an account off but only
-- the Owner switches one on. A sign-up still waiting for the Owner is confirmed or
-- declined in Approvals, not from the team page, so the request and the account agree.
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
  IF p_status = 'active' AND p_actor.role <> 'owner' THEN
    PERFORM app_private.deny('Only the Owner can activate an account.');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION app_private.check_status_change(public.users, public.users, TEXT) FROM PUBLIC, anon, authenticated;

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
  -- Owner invite: active at once. Manager invite: the account is created
  -- 'pending' (locked: no role-based access) and the Owner confirms it in
  -- Approvals (approve_requests / reject_request).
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


CREATE OR REPLACE FUNCTION public.approve_requests(p_request_ids UUID[])
RETURNS SETOF public.approval_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_ids UUID[];
  v_row public.approval_requests;
  v_product public.products;
  v_label TEXT;
BEGIN
  SELECT pg_catalog.array_agg(DISTINCT x) INTO v_ids FROM pg_catalog.unnest(p_request_ids) x;
  IF v_ids IS NULL THEN PERFORM app_private.fail('Select at least one pending approval'); END IF;
  IF (SELECT pg_catalog.count(*) FROM public.approval_requests WHERE id = ANY (v_ids)) <> pg_catalog.array_length(v_ids, 1) THEN
    PERFORM app_private.fail('One or more requests no longer exist');
  END IF;

  -- Check every request before applying any (all or nothing).
  FOR v_row IN SELECT * FROM public.approval_requests WHERE id = ANY (v_ids) ORDER BY requested_at FOR UPDATE LOOP
    IF v_row.status <> 'pending' OR NOT app_private.can_review(v_actor, v_row) THEN
      PERFORM app_private.fail('A selected request is no longer eligible for approval');
    END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_row.product_id;
    IF v_row.type = 'product_deactivation' AND v_product.status IS DISTINCT FROM 'active' THEN
      PERFORM app_private.fail('A selected product is already inactive');
    END IF;
    IF v_row.type = 'stock_addition' AND NOT COALESCE(v_row.emergency, FALSE) AND v_product.status IS DISTINCT FROM 'active' THEN
      PERFORM app_private.fail('A selected product is inactive — stock can''t be added');
    END IF;
    -- A staff sign-up (member_data.userId) confirms an account that already exists
    -- and is still waiting; an older request (no userId) must not clash with one.
    IF v_row.type = 'team_member' AND v_row.member_data ? 'userId' THEN
      IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = (v_row.member_data ->> 'userId')::UUID
                        AND u.tenant_id = v_row.tenant_id AND u.status = 'pending') THEN
        PERFORM app_private.fail('This account is no longer waiting for confirmation');
      END IF;
    ELSIF v_row.type = 'team_member' AND EXISTS (
      SELECT 1 FROM public.users u WHERE LOWER(u.email) = LOWER(v_row.member_data ->> 'email')) THEN
      PERFORM app_private.fail('Someone on the team already uses this email');
    END IF;
  END LOOP;

  FOR v_row IN SELECT * FROM public.approval_requests WHERE id = ANY (v_ids) ORDER BY requested_at LOOP
    v_label := COALESCE((SELECT name FROM public.products WHERE id = v_row.product_id), v_row.member_data ->> 'name', '');

    IF v_row.type = 'stock_addition' AND NOT COALESCE(v_row.emergency, FALSE) THEN
      PERFORM app_private.apply_stock(v_row.tenant_id, v_row.branch_id, v_row.product_id, v_row.quantity,
        'stock_added', 'manual', v_row.id::TEXT, v_row.requested_by,
        COALESCE(v_row.note || ' · approved', 'Approved stock addition'), v_row.batch_number, v_row.expiry_date);
    ELSIF v_row.type = 'product_deactivation' THEN
      UPDATE public.products SET status = 'inactive', updated_at = pg_catalog.now() WHERE id = v_row.product_id;
    END IF;
    -- team_member with userId: the Owner confirms a manager-invited sign-up, so
    -- the account becomes active. Without userId (older requests): the decision only.
    IF v_row.type = 'team_member' AND v_row.member_data ? 'userId' THEN
      UPDATE public.users
         SET status = 'active', joined_at = pg_catalog.now(), updated_at = pg_catalog.now()  -- joined on the day confirmed
       WHERE id = (v_row.member_data ->> 'userId')::UUID AND status = 'pending';
    END IF;

    UPDATE public.approval_requests
       SET status = 'approved', reviewed_by = v_actor.id, reviewed_at = pg_catalog.now(),
           applied_at = CASE WHEN type = 'stock_addition' AND NOT COALESCE(emergency, FALSE) THEN pg_catalog.now() ELSE applied_at END
     WHERE id = v_row.id RETURNING * INTO v_row;

    PERFORM app_private.audit(v_actor,
      CASE v_row.type
        WHEN 'stock_addition' THEN CASE WHEN v_row.emergency THEN 'Emergency stock addition reviewed' ELSE 'Stock addition approved' END
        WHEN 'product_deactivation' THEN 'Product deactivation approved'
        ELSE 'Team member request approved' END,
      v_label || CASE WHEN v_row.type = 'stock_addition' THEN ' · +' || v_row.quantity ELSE '' END,
      CASE v_row.type WHEN 'stock_addition' THEN 'inventory' WHEN 'product_deactivation' THEN 'product' ELSE 'team_member' END,
      v_row.id::TEXT,
      pg_catalog.jsonb_build_object('branchId', v_row.branch_id, 'productId', v_row.product_id),
      COALESCE(v_row.emergency, FALSE));
    IF v_row.type = 'team_member' AND v_row.member_data ? 'userId' THEN
      PERFORM app_private.notify(v_row.tenant_id, v_row.requested_by, 'approval_approved', 'approval_request', v_row.id::TEXT,
        COALESCE(app_private.full_name(v_actor.id), 'The Owner') || ' confirmed ' || COALESCE(v_row.member_data ->> 'name', 'the new member')
        || '''s account. They can sign in now.');
    END IF;
    RETURN NEXT v_row;
  END LOOP;
END;
$$;


CREATE OR REPLACE FUNCTION public.reject_request(p_request_id UUID, p_reason TEXT)
RETURNS public.approval_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.approval_requests;
BEGIN
  SELECT * INTO v_row FROM public.approval_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Request not found'); END IF;
  IF NOT app_private.can_review(v_actor, v_row) THEN PERFORM app_private.deny('You can''t review this request'); END IF;
  IF v_row.status <> 'pending' THEN PERFORM app_private.fail('This request was already reviewed'); END IF;
  IF LENGTH(TRIM(COALESCE(p_reason, ''))) < 3 THEN PERFORM app_private.fail('A rejection reason is required', 'reason'); END IF;
  UPDATE public.approval_requests
     SET status = 'rejected', reviewed_by = v_actor.id, reviewed_at = pg_catalog.now(), rejection_reason = TRIM(p_reason)
   WHERE id = v_row.id RETURNING * INTO v_row;
  -- A declined staff sign-up stays locked (status 'rejected'; sign-in says so).
  IF v_row.type = 'team_member' AND v_row.member_data ? 'userId' THEN
    UPDATE public.users SET status = 'rejected', updated_at = pg_catalog.now()
     WHERE id = (v_row.member_data ->> 'userId')::UUID AND status = 'pending';
    PERFORM app_private.notify(v_row.tenant_id, v_row.requested_by, 'approval_rejected', 'approval_request', v_row.id::TEXT,
      COALESCE(app_private.full_name(v_actor.id), 'The Owner') || ' declined ' || COALESCE(v_row.member_data ->> 'name', 'the new member')
      || '''s account: ' || v_row.rejection_reason);
  END IF;
  PERFORM app_private.audit(v_actor,
    CASE v_row.type
      WHEN 'stock_addition' THEN CASE WHEN v_row.emergency THEN 'Emergency stock addition rejected' ELSE 'Stock addition rejected' END
      WHEN 'product_deactivation' THEN 'Product deactivation rejected'
      ELSE 'Team member request rejected' END,
    v_row.rejection_reason,
    CASE v_row.type WHEN 'stock_addition' THEN 'inventory' WHEN 'product_deactivation' THEN 'product' ELSE 'team_member' END,
    v_row.id::TEXT, pg_catalog.jsonb_build_object('branchId', v_row.branch_id), COALESCE(v_row.emergency, FALSE));
  RETURN v_row;
END;
$$;


CREATE OR REPLACE FUNCTION public.set_team_member_status(p_user_id UUID, p_status TEXT)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.users;
BEGIN
  SELECT * INTO v_row FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR NOT app_private.can_edit_member(v_actor, v_row) THEN
    PERFORM app_private.deny('You can''t change this member''s status.');
  END IF;
  IF p_status NOT IN ('active', 'inactive') THEN PERFORM app_private.fail('Choose a valid status.', 'status'); END IF;
  PERFORM app_private.check_status_change(v_actor, v_row, p_status);
  UPDATE public.users
     SET status = p_status,
         deactivated_at = CASE WHEN p_status = 'inactive' THEN pg_catalog.now() END,
         updated_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, CASE WHEN p_status = 'active' THEN 'Team member activated' ELSE 'Team member deactivated' END,
    app_private.full_name(v_row.id), 'team_member', v_row.id::TEXT, NULL);
  RETURN v_row;
END;
$$;


CREATE OR REPLACE FUNCTION public.update_team_member(
  p_user_id UUID, p_first_name TEXT, p_last_name TEXT, p_role TEXT, p_branch_id UUID, p_status TEXT
)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prev public.users;
  v_row public.users;
  v_manager UUID;
  v_name TEXT;
BEGIN
  SELECT * INTO v_prev FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Team member not found.'); END IF;
  IF NOT app_private.can_edit_member(v_actor, v_prev) THEN PERFORM app_private.deny('You can''t edit this team member.'); END IF;
  IF LENGTH(TRIM(CONCAT_WS(' ', p_first_name, p_last_name))) < 2 THEN
    PERFORM app_private.fail('Enter the member''s full name.', 'name');
  END IF;
  IF p_status NOT IN ('active', 'inactive', 'pending') THEN PERFORM app_private.fail('Choose a valid status.', 'status'); END IF;
  PERFORM app_private.check_member_assignment(v_actor, p_role, p_branch_id, p_status, v_prev);
  PERFORM app_private.check_status_change(v_actor, v_prev, p_status);

  SELECT manager_id INTO v_manager FROM public.branches WHERE id = p_branch_id;
  UPDATE public.users
     SET first_name = TRIM(COALESCE(p_first_name, '')), last_name = TRIM(COALESCE(p_last_name, '')),
         role = p_role, branch_id = p_branch_id, status = p_status,
         manager_id = CASE WHEN p_role IN ('storekeeper', 'sales_rep') THEN v_manager END,
         deactivated_at = CASE WHEN p_status = 'inactive' THEN COALESCE(deactivated_at, pg_catalog.now()) END,
         updated_at = pg_catalog.now()
   WHERE id = v_prev.id RETURNING * INTO v_row;

  -- Keep branches.manager_id in sync with manager (re)assignment.
  IF v_prev.role = 'manager' AND (v_row.role <> 'manager' OR v_row.branch_id IS DISTINCT FROM v_prev.branch_id) THEN
    UPDATE public.branches SET manager_id = NULL WHERE manager_id = v_row.id;
    UPDATE public.users SET manager_id = NULL WHERE manager_id = v_row.id;
  END IF;
  IF v_row.role = 'manager' THEN
    UPDATE public.branches SET manager_id = v_row.id WHERE id = v_row.branch_id AND manager_id IS NULL;
    UPDATE public.users SET manager_id = v_row.id
     WHERE branch_id = v_row.branch_id AND role IN ('storekeeper', 'sales_rep')
       AND EXISTS (SELECT 1 FROM public.branches WHERE id = v_row.branch_id AND manager_id = v_row.id);
  END IF;

  v_name := app_private.full_name(v_row.id);
  PERFORM app_private.audit(v_actor, 'Team member edited', v_name, 'team_member', v_row.id::TEXT, NULL);
  IF v_prev.role IS DISTINCT FROM v_row.role THEN
    PERFORM app_private.audit(v_actor, 'Role changed',
      v_name || ' · ' || REPLACE(COALESCE(v_prev.role, 'none'), '_', ' ') || ' → ' || REPLACE(v_row.role, '_', ' '),
      'team_member', v_row.id::TEXT, NULL);
  END IF;
  IF v_prev.branch_id IS DISTINCT FROM v_row.branch_id THEN
    PERFORM app_private.audit(v_actor, 'Branch assignment changed',
      v_name || ' · ' || COALESCE((SELECT name FROM public.branches WHERE id = v_prev.branch_id), 'Unassigned')
        || ' → ' || COALESCE((SELECT name FROM public.branches WHERE id = v_row.branch_id), 'Unassigned'),
      'team_member', v_row.id::TEXT, NULL);
  END IF;
  IF v_prev.status IS DISTINCT FROM v_row.status THEN
    PERFORM app_private.audit(v_actor, CASE WHEN v_row.status = 'active' THEN 'Team member activated' ELSE 'Team member deactivated' END,
      v_name, 'team_member', v_row.id::TEXT, NULL);
  END IF;
  RETURN v_row;
END;
$$;

