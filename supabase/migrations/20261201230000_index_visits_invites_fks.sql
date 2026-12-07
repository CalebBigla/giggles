CREATE INDEX IF NOT EXISTS customer_visits_branch_id_idx ON public.customer_visits (branch_id);
CREATE INDEX IF NOT EXISTS customer_visits_rep_id_check_in_idx ON public.customer_visits (rep_id, check_in_at DESC);
CREATE INDEX IF NOT EXISTS team_invites_branch_id_idx ON public.team_invites (branch_id);
CREATE INDEX IF NOT EXISTS team_invites_invited_by_idx ON public.team_invites (invited_by);
CREATE INDEX IF NOT EXISTS team_invites_user_id_idx ON public.team_invites (user_id);