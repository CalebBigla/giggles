# Project rules

- Database schema lives in `drizzle/migrations/` (journal-tracked); `supabase/migrations/` is the pre-remix history kept for reference and the pglite tests. Why: this Cloud backend applies only drizzle-journaled migrations.
- `drizzle/migrations/0010_*` drops policy `onboardings_public_by_token` before dropping `token_used`. Why: replaying the history on a fresh database failed on that dependency.
- Demo data is loaded with SQL against the owner's tenant after the owner signs up; staff accounts can only come from real sign-ups. Why: every profile row needs a real sign-in account.
- Module switches live in `src/lib/features.ts`; a switched-off module is hidden in UI only. Why: the user wants every module restorable without code or data loss.
- Every new write RPC takes `p_idempotency_key`. Why: keeps the later offline-capture phase possible.
- Team invites send email from `src/lib/team-invites.functions.ts`; the signup trigger assigns role from `team_invites`. Why: role must never come from user-editable metadata alone.
- Owner/manager dashboards and the Reports page read one URL filter set via `src/hooks/use-global-filters.ts` and the same report RPCs. Why: the same filter must show the same figures on every screen.
- Demo data scripts live in `scripts/demo-seed/`; they write only through RPCs, and `backdate.sql` changes timestamp/date columns only. Why: keeps stock, money and audit rows consistent.
- Operational dashboard presentation uses local shared UI and scoped theme overrides; its additions derive from existing rows without changing business calculations. Why: modernising rep/storekeeper screens must not change the shell or other dashboards.
- Every authenticated module page renders AppShell around its content, including Visits and both report implementations. Why: RoleGate only supplies a shell for denied access, so allowed pages must preserve navigation themselves.
- The test-account switcher is server-gated by its feature flag, verifies the existing protected role and same-tenant allowlist, and binds an expiring signed httpOnly original-owner marker to the current real auth session. Why: testing must never fake roles or grant normally signed-in staff owner powers.
- Demo switching reserves an atomic rolling-window limit and completes an idempotent audit through service-only RPCs before returning a real session; the existing AuthProvider clears queries and reloads the real profile on identity change. Why: concurrent tabs share the limit and prior users' cached records must not leak.
- A manager's team invite creates a locked (pending) account plus a `team_member` approval with `member_data.userId`; only the Owner confirms it (`approve_requests`) or switches any account on, a manager can only switch one off. Why: the client wants managers to onboard staff while the Owner keeps the final say on who gets in.
