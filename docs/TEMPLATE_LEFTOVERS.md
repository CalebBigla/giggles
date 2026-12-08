# Leftovers from the original template — Phase 0 list

> **Phase 1 status:** the Friscon keys, README, branch wording and unused components below are dealt with. Kept for the record.

Input for Phase 1 (clean-up). Nothing here was changed in Phase 0.

## 1. "Friscon" / "friscontech" strings and browser storage keys

| Where | What | Phase 1 note |
|---|---|---|
| `src/lib/theme.ts:11` | theme key `friscontech-theme` (also read by `THEME_BOOT_SCRIPT`, line 67) | Rename to `giggles-theme`; copy the old value on first load (brief C1). |
| `src/components/app-shell.tsx:292, 303` | sidebar key `friscontech-sidebar-collapsed` | Rename to `giggles-sidebar-collapsed`, copying the old value. |
| `src/components/sales/invoice-dialog.tsx:20` | invoice bank-details key `friscontech-invoice-account` | Rename to `giggles-invoice-account`, copying the old value (it holds the account number the user typed). |
| `src/lib/supabase.ts:54` | Supabase auth `storageKey: 'friscontech-public'` | **Signs users out if renamed carelessly.** Copy the stored session to the new key before the client starts, or keep the key; needs explicit approval (brief Phase 1). |
| `README.md:3` | repo name `CalebBigla/Friscontech-Web-App` | Clean the README. |

No "Friscon" text shows in the UI today. The business name shown comes from the tenant row: the Owner named it "Giggles" at sign-up on this project, and the brief's "giggle" → "Giggles" fix applies to the live Lovable project.

## 2. Two Supabase browser clients
- `src/lib/supabase.ts`: imported by 26 files. It reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and uses storage key `friscontech-public`.
- `src/integrations/supabase/client.ts`: Lovable-generated, imported by 4 files. It reads `VITE_SUPABASE_PUBLISHABLE_KEY` in the browser, and `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` on the server.

Both need to stay until the PostgreSQL move. Locally, the server code only sees its settings if `.env.local` is loaded into the shell before `npm run dev`. Phase 1 can add a `dev:local` script for this, with your approval.

## 3. Branch wording while `multiBranch` is off
`FEATURES.multiBranch` is `false`, but these files show the words "branch"/"branches" to users without checking the flag. The count is the number of matching lines, found by a text search, so check each one in Phase 1:

| File | Lines | | File | Lines |
|---|---|---|---|---|
| `reports/reports-page.tsx` | 17 | | `payments/manager-remittances-review.tsx` | 7 |
| `targets/target-dialogs.tsx` | 14 | | `team/team-dialogs.tsx` | 6 |
| `reports/supervisor-reports-page.tsx` | 10 | | `team/onboarding-review.tsx` | 6 |
| `targets/target-detail-page.tsx` | 8 | | `targets/targets-page.tsx` | 6 |
| `sales/record-sale-dialog.tsx` | 8 | | `expenses/expenses-page.tsx` | 6 |
| `remittances/remittance-page.tsx` | 8 | | `targets/branch-targets-panel.tsx` | 5 |
| `inventory/convert-to-promo-dialog.tsx` | 8 | | `sales/sales-page.tsx` | 5 |
| `products/product-detail-page.tsx` | 5 | | `payments/payment-page.tsx` | 5 |
| `inventory/inventory-detail-page.tsx` | 5 | | `team/team-page.tsx`, `team/team-detail-page.tsx` | 4 each |
| `audit/audit-log-page.tsx` | 3 | | `orders/place-order-dialog.tsx`, `products/import-products-dialog.tsx` | 2 each |
| routes: `sales.tsx`, `products.$productId.tsx`, `manager-remittances.tsx`, `inventory.index.tsx`, `expenses.tsx`, `__root.tsx` | 2 each | | | |

These already check the flag, at least in part:
- Branch pages: `branches/*` and `routes/branches.*` are hidden or redirected by the flag.
- `inventory-page.tsx`
- `customers-page.tsx`
- `app-shell.tsx`

`reports-page.tsx` and `supervisor-reports-page.tsx` sit behind other flags that are off (`legacyReports`, `supervisor`).

## 4. Unused components (nothing imports them)
| File | Note |
|---|---|
| `src/components/dashboards/manager-dashboard.tsx` | replaced by `manager-command.tsx` |
| `src/components/dashboards/rep-day.tsx` | replaced by `rep-dashboard.tsx` |
| `src/components/dashboards/storekeeper-desk.tsx` | replaced by `storekeeper-dashboard.tsx` |
| `src/components/dashboards/today-hero.tsx` | not used by any live dashboard |
| `src/components/owner-dashboard.tsx` | replaced by `dashboards/owner-overview.tsx` (which Phase 1 parks too) |
| `src/components/revenue-trend-chart.tsx` | only used by the unused dashboards |

The live dashboards (`src/routes/index.tsx`) are:
- Owner: `OwnerOverview`
- Manager: `ManagerCommand`
- Storekeeper: `StorekeeperDashboard`
- Rep: `RepDashboard`

Per the brief, park the unused files with a `// PARKED (<date>): <reason>` comment. Don't delete them.
