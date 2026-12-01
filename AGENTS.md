# Project rules

- Database schema lives in `drizzle/migrations/` (journal-tracked); `supabase/migrations/` is the pre-remix history kept for reference and the pglite tests. Why: this Cloud backend applies only drizzle-journaled migrations.
- `drizzle/migrations/0010_*` drops policy `onboardings_public_by_token` before dropping `token_used`. Why: replaying the history on a fresh database failed on that dependency.
- Demo data is loaded with SQL against the owner's tenant after the owner signs up; staff accounts can only come from real sign-ups. Why: every profile row needs a real sign-in account.
