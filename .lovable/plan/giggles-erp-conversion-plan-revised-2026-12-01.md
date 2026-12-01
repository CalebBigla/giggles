# Giggles ERP: conversion plan (revised)

## What I confirmed in the code today
- **Where migrations live:** the live schema history is in `drizzle/migrations/` (0000 to 0053). `supabase/migrations/` holds the older copy, which only the local database tests use. I edit no existing file in either folder; every database change below goes in a new migration file.
- **How accounts are created:** only the signup trigger `handle_new_user` creates profile rows, and only in two cases: the first-owner bootstrap, or a signup that carries a submitted onboarding id and token hash. `request_team_member` only creates an approval request. So yes, staff accounts can only come from onboarding today.
- **Storekeeper:**
  - `record_sale` refuses storekeepers; it allows only the owner and managers (reps are told to use orders).
  - `create_customer`, `place_customer_order` and `record_customer_payment` are rep-only. Customer payments also require the customer to be assigned to that rep.
  - `fulfil_customer_order` is storekeeper-only.
  - Sales rows record the person in `sales.sales_rep_id`, which is set to whoever recorded the sale.
- **Offline-readiness:** `record_sale`, `place_customer_order` and `record_customer_payment` already take `p_idempotency_key` (via `app_private.replay` and `remember`).
- **Customers and products:** the customer RPCs have no channel. Product category is free text.

## Build order
1. `src/lib/features.ts` and gating (no deletions).
2. Invite flow and the single-warehouse hook.
3. Database migrations: channel, storekeeper sales, visits, categories, report RPCs.
4. Feature UI: channel, storekeeper customer work, visits, the two reports.
5. Visual redesign and analytics dashboards.
6. Regression: local DB tests, sign-in as each role, RPC smoke checks, then flip every flag on to confirm nothing changed.

## 1. Feature flags (nothing deleted)
New `src/lib/features.ts`:
```text
FEATURES = { supervisor:false, onboarding:false, exchanges:false, promo:false, multiBranch:false }
isEnabled(flag)
```
These flags hide things only; they do not decide permissions (RLS and the RPCs still enforce access).

Gating points:
- **Routes:** `beforeLoad` in `onboard.$token`, `guarantor.$token`, `exchanges`, `branches.index` and `branches.$branchId` throws `notFound()` (public token pages) or redirects to `/` (signed-in pages) when the flag is off.
- **`src/components/app-shell.tsx` nav:** each nav item gets an optional `feature` key and is filtered by `isEnabled`. The supervisor sections and paths are gated by `supervisor`.
- **Role options:** the role pickers and `roleLabel` lists in team and invite dialogs filter `supervisor` behind its flag. A supervisor who signs in while the flag is off sees a "no access" screen.
- **Actions and widgets:**
  - Promo convert/add buttons and badges: `promo`.
  - Exchange buttons on sales and customer pages, and exchange dashboard tiles: `exchanges`.
  - Branch comparison widgets: `multiBranch`.
  - Onboarding panel, review and "Start onboarding" on the team page: `onboarding`.
  - Report-request UI: `supervisor`.
- **Branch pickers:** when `multiBranch` is off, `useWarehouse()` returns the single active branch and the pickers render nothing. When it is on, the current pickers show as today.
- **Untouched:** hooks, components, routes and `rpc.ts` entries.

## 2. Invite team member (alternative to onboarding)
Shown when `onboarding` is off. The signup trigger stays the only place profiles are created.
- **New table `team_invites`:** tenant, name, email, phone, role, branch, token hash, expiry, used_at, invited_by. Tenant-scoped RLS; only owners and managers can read it, and there are no direct-write policies.
- **RPCs:**
  - `create_team_invite(name, email, phone, role, p_idempotency_key)`: owner or manager; role must be manager, storekeeper or sales_rep, and managers cannot invite managers; audited.
  - `revoke_team_invite(id)`.
- **Server function `inviteTeamMember`:** verifies the session, calls the RPC as the caller, then sends the backend's invite email. The metadata carries only the invite id and token hash.
- **New migration for `handle_new_user`:** adds a path C that validates the invite (hash, unused, unexpired, email match), creates an active profile with the invite's role and branch, and marks the invite used. Paths A and B are copied byte-for-byte.
- **UI:** an invite dialog and a pending-invites list (Resend, Revoke) on the team page.

## 3. Storekeeper serves customers
New migration with new overloads/functions; existing rep paths stay unchanged.
- **Customer access:** `create_customer` and `update_customer` get new overloads that add `p_channel` and allow `storekeeper`. A customer a storekeeper creates has `assigned_rep_id` NULL and is a "warehouse customer". The customer select policy is extended for storekeepers by adding an OR to the existing policy for the same command, never a broader one.
- **New `record_warehouse_sale`:** takes the same item format as `record_sale` plus `p_idempotency_key`. It is storekeeper-only, uses the storekeeper's branch, and deducts central stock through the same inventory helpers `record_sale` uses. It sets `sales_rep_id` to the storekeeper, so "sold by" works for both roles. `record_sale` itself is not changed.
- **New `record_warehouse_payment`:** storekeeper-only, for that storekeeper's customers or sales. It flows into the existing customer-payment confirmation chain (storekeeper → manager → owner) using the same `customer_payments` table and statuses.
- **Dashboard:** the storekeeper dashboard gets "My customer activity": today's sales, payments and pickups.
- **Visit check-ins stay rep-only.**

## 4. Other database additions
- **Customer channel:** a `channel` column with values modern_trade / general_trade (the labels "Modern trade" for big stores and "General trade" for open markets). Existing rows are backfilled to general_trade, then it becomes required with that default. The new customer overloads require it.
- **Product categories:** a new check accepts Newborn, Small, Medium, Large, XL, Pants and Wipes. Existing products keep their current value until they are edited, and the form uses a dropdown.
- **`customer_visits`:**
  - Columns: tenant, branch, customer, rep, check-in time and GPS (lat, lng, accuracy), check-out time and GPS, outcome (order_taken / no_order / follow_up), note.
  - Access: GRANT select to authenticated and enable RLS. The select policy allows the same tenant only, for the rep's own visits, or for owners and managers. There are no write policies. Index (tenant, rep, check-in time desc).
  - RPCs: `check_in_visit` and `check_out_visit` (both with `p_idempotency_key`, rep-only, audited) and `get_visits(p_date, p_rep_id)` for managers and the owner.
- **Reports:** both report RPCs are SECURITY DEFINER with `SET search_path` and the same role scoping as the existing ones. Both filter by date range, product, category and channel.
  - `get_sales_report(...)`: totals by day, by channel and by person (rep or storekeeper, with their role).
  - `get_product_report(...)`: per product, the units and value sold, stock in and out from `inventory_movements`, and current stock.

## 5. Feature UI
- **Customers:** required Channel dropdown, channel badge and channel filter. Storekeepers get "New customer", "Warehouse sale" and "Record payment" on the customer pages.
- **Rep customer detail:** Check in and Check out, with outcome and note.
- **New `/visits` route (`src/components/visits/`, `src/hooks/use-visits.ts`):** reps see their day; managers see the list per rep and date, the time of each visit, and counts.
- **`/reports`:** two tabs, Sales report and Product report. Filters live in the URL.
- **New hooks:** `use-visits.ts`, `use-team-invites.ts`, and additions to `use-sales.ts` and `use-customer-payments.ts` for the warehouse RPCs. All data goes through hooks and `supabase.rpc`.

## 6. Visual redesign
- **Brand:** "Giggles ERP" in `src/lib/brand.ts`, and every remaining "Friscon"/"friscontech" string, including the localStorage keys.
- **`src/styles.css`:**
  - Colours: coral primary, mint/teal secondary, sunny yellow highlight, cream background, warm charcoal text, all at AA contrast.
  - Shape and type: 1rem radius, soft shadows, tabular numbers.
- **`__root.tsx`:** load Nunito.
- **`app-shell.tsx`:** a top bar with grouped menus (Sell, Stock, Money, Team, Admin) on desktop. The rep bottom tabs are Today, Customers, New sale, Visits and More, with large touch targets. The storekeeper gets their own bottom tabs.
- **Dashboards (card "today" views plus analytics):**
  - Rep: today's visits, sales, stock on hand and cash to remit, plus a 7/30-day sales trend.
  - Storekeeper: today's warehouse sales and pickups, stock alerts, and payments awaiting confirmation.
  - Manager: sales trend, channel split, top products, a rep and storekeeper leaderboard, and pending approvals.
  - Owner: revenue trend, channel split, top products, performance by person, stock value and cash position.
- **Money:** a single formatter showing ₦ with thousands separators.
- **Sign-in pages:** restyled.

## Offline readiness (later phase, not built now)
- Every new write RPC takes `p_idempotency_key`, and the UI generates one per form with `use-idempotency-key`.
- Check-in time is taken on the device and sent with the call. The server also stores its own received time.
- No server-generated value is needed before a write can be queued.

## Risks
- **Signup trigger:** a bug blocks every signup. Paths A and B stay unchanged, path C is guarded, and the pglite tests cover each path before the migration is applied.
- **Storekeeper sales:** this is a new money path. It must reuse the same stock and pricing helpers, or balances and inventory will drift. Tests will cover the stock decrement, the payment chain and the customer balance.
- **RPC overloads:** adding a parameter must not create ambiguous calls with the old signature. The new overloads have no default on the new required parameter.
- **Flags:** gating only hides things. Data from hidden modules (exchanges, promo sales) still affects balances and reports, and that must stay correct.
- **Single branch:** if the tenant has zero or two or more active branches, `useWarehouse()` shows a setup message instead of guessing.
- **Category check:** a product with an old category must get a new one before it can be edited.
- **Geolocation:** needs location permission; the stored location is advisory and keeps its accuracy value.
- **Tests:** the local tests read `supabase/migrations/`, so each new migration is also added there as a new file (no existing file edited) to keep test coverage.

## Optional ideas
- A map of visits.
- Bulk CSV invite.
