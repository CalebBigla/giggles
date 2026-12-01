# Giggles ERP — conversion plan

## What I confirmed in the code today
- Live schema history is in `drizzle/migrations/` (0000–0053). `supabase/migrations/` (52 files) is the old copy, used only by the local database tests. Neither folder gets edited. New SQL goes in new migrations only (they land in `drizzle/migrations/`, which is what this backend applies).
- Accounts: a profile row is created only by the signup trigger `handle_new_user`, and only two ways: (A) the first-owner bootstrap, or (B) a sign-up carrying a submitted onboarding id and token hash. `request_team_member` only creates an approval request; it does not create an account. So yes, today staff accounts can only come from the onboarding flow.
- Customer RPCs: `create_customer(name, contact, phone, email, address)` and `update_customer(id, …)` have no channel.
- Product category is free text (checked only for "not empty"); the products page builds its category list from existing rows.
- Supervisor reports, exchanges, onboarding and guarantor pages each have their own route, components and hooks (`use-report-requests`, `use-exchanges`, `use-onboardings`).

## Build order
1. Invite flow plus the single-warehouse helper, before anything is removed (keeps a way to add staff at every step).
2. Module removal (frontend).
3. Database additions: channel, visits, category list, report filters.
4. New features in the UI: channel, visits, report filters.
5. Visual redesign: tokens, top nav, rep bottom tabs, dashboards.
6. Regression pass: local DB tests, sign-in as each role, RPC smoke checks.

## 1. Removals (frontend only, tables untouched)

Delete:
- `src/routes/onboard.$token.tsx`, `src/routes/guarantor.$token.tsx`
- `src/components/onboarding/` (both files)
- `src/components/team/onboarding-panel.tsx`, `onboarding-review.tsx`, `onboarding-pdf.ts`
- `src/hooks/use-onboardings.ts`
- `src/routes/exchanges.tsx`, `src/components/exchanges/`, `src/hooks/use-exchanges.ts`
- `src/components/reports/supervisor-reports-page.tsx`, `src/hooks/use-report-requests.ts`
- `src/routes/branches.index.tsx`, `src/routes/branches.$branchId.tsx`, `src/components/branches/`

Change:
- `src/components/app-shell.tsx`: drop the supervisor role, `supervisorPaths`, exchanges and branches. (Part 5 replaces this file's layout.)
- `src/lib/permissions`/scope helpers, `roleLabel`: hide `supervisor` from role pickers and labels. A supervisor who signs in sees a "no access" screen.
- Sales/products pages: remove "convert to promo" and "add promo" actions and the promo badges for new entries. Past promo sales still display as normal lines.
- Branch pickers in sales, inventory, targets, expenses, team, reports and settings: remove them and use one `useWarehouse()` hook (new, in `src/hooks/use-branches.ts`) that returns the tenant's single active branch. Every RPC still receives `branch_id`.
- Dashboards and reports: remove exchange, branch-comparison and supervisor widgets.
- `src/lib/rpc.ts`: remove the typed entries only the deleted modules use.

## 1b. Invite team member (replaces onboarding)
The smallest safe replacement keeps the signup trigger as the only place profiles get created:
- New table `team_invites` (tenant_id, name, email, phone, role, branch_id, token_hash, expires_at, used_at, invited_by), tenant-scoped RLS, select for owner/manager only, no direct writes.
- New RPC `create_team_invite(name, email, phone, role)`: owner or manager; the role must be manager, storekeeper or sales_rep (managers cannot invite managers); audited. Returns the invite id and a one-time token.
- New server function `inviteTeamMember`: checks the caller's session, calls the RPC as the caller, then sends the invite email with the backend's admin invite. The user metadata carries `invite_id` and the token hash, nothing role-related.
- New migration: `CREATE OR REPLACE handle_new_user` adds path C, which looks up the invite by id and hash, checks it is unused and unexpired and the email matches, then inserts an active profile with the invite's role and branch and marks the invite used. Paths A and B stay byte-identical.
- UI: an "Invite team member" dialog in `src/components/team/team-dialogs.tsx`, plus a pending-invites list on the team page with Resend and Revoke (`revoke_team_invite` RPC).

## 2. Database additions (new migration files)
- `customers_channel`: add `channel text` (nullable, CHECK in 'modern_trade' and 'general_trade'). Backfill existing rows to 'general_trade', then SET NOT NULL with DEFAULT 'general_trade'. Add new overloads `create_customer(..., p_channel)` and `update_customer(..., p_channel)`. The old signatures stay and fill the default, so the live app keeps working during the change.
- `product_categories`: an `app_private.check_product` replacement that accepts only Newborn, Small, Medium, Large, XL, Pants and Wipes. Existing products with other categories keep them until they are edited. The products form becomes a fixed dropdown.
- `report_filters`: a new `get_sales_report(p_from, p_to, p_product_id, p_category, p_channel)` RPC, SECURITY DEFINER, `SET search_path`, with the same role and branch scoping as the current report RPCs. The existing report RPCs stay unchanged.
- `customer_visits`: table (tenant_id, branch_id, customer_id, rep_id, check_in_at, check_in_lat/lng/accuracy, check_out_at, check_out lat/lng, outcome CHECK in order_taken/no_order/follow_up, note). GRANT select to authenticated, RLS on. Select policy: same tenant AND (rep_id = self OR role in owner/manager). No insert/update/delete policies. Index (tenant_id, rep_id, check_in_at desc).
  RPCs: `check_in_visit(customer_id, lat, lng, accuracy)` (rep only, the customer must be the rep's, one open visit at a time), `check_out_visit(visit_id, lat, lng, outcome, note)`, and `get_visits(p_date, p_rep_id)` for managers (list plus count per rep). All are audited via `create_audit_log` and use the `app_private.actor()` pattern.

## 3. New feature UI
- Customer forms (`src/components/customers/*`): a required Channel dropdown, a channel badge, and a channel filter on the list.
- Customer detail: Check in / Check out buttons (browser geolocation, with a clear message if location is denied), and outcome plus note on check-out.
- New `src/routes/visits.tsx` and `src/components/visits/visits-page.tsx`: reps see their day; managers pick a date and rep and see the list, times and a count per rep. New hook `src/hooks/use-visits.ts`.
- `src/components/reports/reports-page.tsx`: product, category and channel filters, kept in the URL.

## 4. Visual redesign
- `src/lib/brand.ts`: "Giggles ERP". Search the codebase for every "Friscon"/"friscontech" string, including the localStorage keys and the PDF header.
- `src/styles.css`: coral primary, mint/teal secondary, sunny yellow highlight, cream background, warm charcoal text; 1rem radius; soft shadows; tabular numbers. Dark mode gets matching values. This replaces the current green/red theme (memory updated accordingly).
- `src/routes/__root.tsx`: load Nunito only.
- `src/components/app-shell.tsx`: rewritten as a top bar with grouped dropdown menus (Sell, Stock, Money, Team, Admin) on desktop and tablet. Reps get a bottom tab bar (Today, Customers, New sale, Visits, More), with 56px+ touch targets.
- Dashboards: rewrite `owner-dashboard.tsx` and `dashboards/*` as "today" card grids, using only existing hooks and RPCs plus `get_visits` and `get_sales_report` for the channel split.
- `src/lib/format` money helper: always ₦ with thousands separators. Audit components for raw `toLocaleString` calls.
- `src/components/auth/auth-pages.tsx`: new friendly sign-in.

## Risks
- **Signup trigger**: any bug in the new `handle_new_user` blocks all sign-ups, including owner recovery. Mitigation: paths A and B left unchanged, path C fully guarded, and pglite tests for each path before applying.
- **Invites need admin email sending**: this must run server-side with the caller re-checked. It must never accept a role from the client except through the RPC check.
- **RPC overloads**: adding a parameter by redefining the function would break the live app. Use new overloads, and avoid ambiguous defaults that clash with the old signature.
- **Removing branch UI**: RPCs that require `branch_id` fail if the tenant has zero or two branches. `useWarehouse()` must show a setup message when no branch exists. Demo data creates exactly one.
- **Category check**: existing non-diaper categories would block edits until changed, so the form forces a pick.
- **Supervisor accounts**: existing supervisor rows keep access to what RLS allows, so the UI must hide everything for them, not just the nav.
- **Exchanges and promo data**: past rows still exist and still affect balances and reports. Removed screens must not hide money effects (balances still come from RPCs).
- **Geolocation**: needs HTTPS (fine on preview and published) and user permission. Store accuracy, and treat the location as advisory.
- **Local DB tests**: the tests run `supabase/migrations/`. The new migrations must also be mirrored there as new files (none edited) or the tests will not cover them.

## Optional ideas
- A map view of visits.
- Bulk CSV invite.
