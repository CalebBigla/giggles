# Giggles ERP — Phased Fine-Tuning Brief for Claude Code

> **How to use this file**
> 1. Put this file in the repo root as `docs/FINETUNE_BRIEF.md` (commit it on a branch, not `main`).
> 2. Start each Claude Code session with: *"Read `AGENTS.md` and `docs/FINETUNE_BRIEF.md` in full. Then start Phase N. Follow the Working Protocol exactly."*
> 3. Do one phase per session. Do not start the next phase until Caleb has reviewed and approved the current one.

---

## PART A — Context (read before any work)

### A1. What Giggles is
Giggles distributes baby diapers and wipes in Lagos, Nigeria (product line e.g. "Comfort Dry" Medium/Large/XL Jumbo). Sales reps visit shops on routes, take orders, supply goods on cash or credit and collect money. A storekeeper runs the warehouse, fulfils orders and sells at the warehouse counter. A manager runs the business day to day. The owner (Hannie) owns five separate companies; Giggles is one of them.

The software must solve real daily problems for a distribution business:
- **Stock:** know where every pack of stock is.
- **Debts:** know who owes what, and since when.
- **Cash:** know how much cash each rep is holding.
- **Performance:** know how each rep is performing.
- **Records:** keep a clean, traceable record of every transaction.

### A2. Roles in this app (Giggles only)
| Role | Device | What they do | Who they submit to |
|---|---|---|---|
| **Sales rep** | Phone first | Visits, customer orders, supplies on cash/credit, collects payments, holds stock in hand, remits cash | Manager |
| **Storekeeper** | Phone first | Receives stock, fulfils orders, issues stock to reps, warehouse counter sales, expiry/low-stock | Manager |
| **Manager** | Desktop first, fully responsive | Runs Giggles day to day, approves, reviews reps and stock, **is the only role that submits to the owner** (remittances, reports, approvals that need the owner) | Owner |
| **Owner** | Any | **Absolute control**: full permissions on everything in Giggles (settings, prices, users, approvals, overrides, all records). Oversight only — she does not do daily operations. | — |

Rules:
- Reps and storekeeper **never** submit directly to the owner. Every hand-off goes rep/storekeeper → manager → owner.
- The owner keeps every permission she has today. Only the **Owner Dashboard screen** is switched off (see Phase 1). Her cross-company dashboard will be a separate product that sits above Giggles and the other four companies' systems. It is **out of scope** here.
- When the owner signs in to Giggles, she lands on the Manager dashboard with full owner permissions, and every module is available to her.

### A3. Repo and stack facts
- Repo: `CalebBigla/Giggles`. `main` is two-way synced with the Lovable project `d6fc3b45-ec9f-4fab-9720-1a1b483da9c4`. Anything merged to `main` goes live in Lovable.
- **Never merge or base work on the `upload-from-local` branch.** It is an older 4-December snapshot with unrelated history and would roll the app back.
- Stack: TanStack Start + React + TypeScript, Tailwind v4, shadcn/ui, TanStack Query, Nunito font. Supabase (Lovable Cloud) for auth, database and storage **during testing only**.
- Schema migrations: `drizzle/migrations/` (journal-tracked) are the only ones applied. `supabase/migrations/` is history kept for the pglite tests. See `AGENTS.md`.
- Module switches: `src/lib/features.ts`.
- Tests:
  - `bun test` for `tests/*.ts`.
  - `npm run db:test:local` for the pglite database tests in `supabase/tests/pglite/`.
  - Also run `npm run lint` and `npm run build`, and typecheck with `npx tsc --noEmit`.
- Demo data: `scripts/demo-seed/`. Write only through RPCs; `backdate.sql` changes dates only.
- Role switcher for testing: `FEATURES.demoRoleSwitcher` (must be `false` before go-live).

### A4. The database will move to plain PostgreSQL
Supabase is used **only for the test phase**. Production will be self-managed PostgreSQL (planned: DigitalOcean Managed Postgres), with its own auth and S3-compatible file storage. Everything you build now must survive that move with minimal change.

Portability rules for all new work:
1. **Business logic stays in plain PostgreSQL**: tables, constraints, PL/pgSQL functions, triggers and RLS policies that use only standard Postgres features.
2. **No new Supabase-only dependencies.**
   - No Realtime, Edge Functions, `pg_net`, `pg_cron`, Supabase Vault or Supabase-specific extensions.
   - No new direct `supabase.from(...)` table queries in components or hooks.
   - All new reads and writes go through the existing RPC layer (`src/lib/rpc.ts` → `callRpc`).
3. **Identity goes through one helper.** In new SQL, do not call `auth.uid()` directly. Use (or create once) a single helper such as `public.app_current_user_id()` that wraps it, so the migration replaces one function. Do not refactor the ~124 existing `auth.uid()` uses now; just don't add more.
4. **Files go through one storage adapter** (see Phase 6). Components must never call `supabase.storage` directly.
5. Keep standard types: `uuid`, `numeric(14,2)` for money, `timestamptz`, `date`, `text` + CHECK constraints. Never store money in floats.
6. Every write RPC takes `p_idempotency_key` (existing rule; keeps offline mode possible later).

### A5. Product principles
1. **Simple enough for a rep with a cheap Android phone and weak data.** Plain English, short labels, one main action per screen, no accounting jargon on rep and storekeeper screens. Every number has a label that says what it is ("Cash with you", not "Outstanding remittable balance").
2. **Every number can be traced.** Tapping a total shows the records that make it up.
3. **Nothing is silently deleted.** Records are voided with a reason and stay in history.
4. **Premium feel.** Calm layout, generous spacing, consistent components, smooth but quick motion, and polished empty and loading states. It should feel like a product Hannie would pay for, not a template.
5. **Nigerian context.** Show money as `₦1,250,000` and short form as `₦1.25M`. Dates read like "Mon 7 Dec". Phone numbers are Nigerian format. Assume WhatsApp is how documents get shared.

---

## PART B — Working Protocol (follow on every phase)

### B1. Before writing any code
1. Read `AGENTS.md`, `roadmap.md`, this brief, and every file you plan to change.
2. Create a branch `finetune/phase-<N>-<short-name>` from the latest `main`. Never commit to `main` directly.
3. Run the full baseline and record the results in the phase report:
   - `bun test`
   - `npm run db:test:local`
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm run build`

   If anything already fails, report it and **do not fix unrelated failures** without asking.
4. **Suggest before you build.** Post a short plan with two parts:
   - **Planned changes:** what you will change, the files involved, and any migration.
   - **Suggested improvements:** features a well-run distribution business would expect that fit this phase. For each give:
     - *What* it is
     - *Who* it helps
     - *Why* (the real problem it prevents or solves)
     - *Effort* (S/M/L)
     - *Risk*

   **Then stop and wait for Caleb's approval.** Build only what is approved.

### B2. While building
- **Don't break existing features.** Do not change business calculations (`src/lib/calculations.ts`, `payment-calculations.ts`, `dashboard-metrics.ts`, report RPCs) unless the phase explicitly says so. If one must change, add tests that prove the old and new behaviour first.
- **Switch modules off, don't delete them.** Anything removed from the UI is switched off with a flag in `src/lib/features.ts` or parked with a `// PARKED (<date>): <reason>` comment. Never delete modules, routes, tables or data.
- **Migrations are append-only.**
  - Add the next numbered file in `drizzle/migrations/` with its journal and snapshot entries.
  - Never edit an existing migration.
  - Mirror new migrations into `supabase/migrations/` only if the pglite tests need it, following the existing pattern.
- **Security stays the same or gets stronger.**
  - RLS stays on for every table.
  - New tables get RLS and policies in the same migration.
  - SECURITY DEFINER functions pin `search_path`.
  - Writes go only through RPCs.
- **No new npm packages without asking.** `bunfig.toml` has a 24-hour supply-chain guard; respect it. Prefer what is already installed. Motion can be done with CSS and Tailwind; ask before adding a motion library.
- Keep changes small and commit per logical step with clear messages.

### B3. Definition of done (every phase)
- All baseline checks pass, plus new tests for new logic. Database rules get pglite tests; pure functions get bun tests.
- Every role has been checked with the role switcher:
  - Screens: manager, storekeeper and rep, plus the owner landing.
  - Viewports: 360 px, 390 px, 768 px and 1280 px.
  - Themes: light and dark.
  - No console errors.
- No existing screen, route or permission regressed. List what you checked.
- `roadmap.md` is updated with the phase checklist, and `AGENTS.md` gets any new lasting rule (one line plus a "Why:").
- Open a PR to `main` titled `Phase <N>: <name>`. Do not merge it yourself.
- Post a **phase report** with these sections:
  - What changed
  - Screenshots (mobile and desktop, light and dark)
  - Tests run with results
  - What was not done and why
  - Risks
  - Suggested next steps

### B4. Stop and ask when
- A requirement is unclear or two requirements conflict.
- A change would alter money, stock or ledger figures already shown to users.
- A migration would change or backfill existing data.
- You need a new package, a new environment variable or a new external service.
- Something in this brief contradicts what you find in the code.

---

## PART C — Design System (applies from Phase 2 onward)

### C1. Colour themes
The current coral/mint/yellow palette is **replaced**. Light and dark must use **the same token names**: every token defined in `:root` must also be defined in `.dark`, with nothing hard-coded in components.

**Light — olive green on white**
| Token | Hex | Use |
|---|---|---|
| `--background` | `#FFFFFF` | Page |
| `--card` / surface | `#FFFFFF` | Cards (separate from the page with a border and soft shadow) |
| `--muted` | `#F5F6F0` | Subtle fills, table stripes, inputs |
| `--border` | `#E4E7DC` | Dividers, card borders |
| `--foreground` | `#1C1F17` | Main text |
| `--muted-foreground` | `#5B6150` | Secondary text (6.4:1 on white) |
| `--primary` | `#4E5D2A` | Olive: buttons, active tab, links, progress (7.2:1 with white text) |
| `--primary-hover` | `#3F4B21` | Hover/pressed |
| `--primary-soft` | `#EDF0E2` | Tonal buttons, selected rows, chips |
| `--primary-foreground` | `#FFFFFF` | Text on olive |
| success / soft | `#1E6B3A` / `#E6F4EA` | Paid, completed |
| warning / soft | `#8A5300` / `#FDF1DC` | Due soon, low stock |
| danger / soft | `#B3261E` / `#FCE8E6` | Overdue, out of stock, void |
| info / soft | `#1F5FA8` / `#E7F0FB` | In progress, with storekeeper |

**Dark — charcoal black**
| Token | Hex | Use |
|---|---|---|
| `--background` | `#141414` | Page (charcoal) |
| `--card` / surface | `#1E1E1E` | Cards |
| `--elevated` | `#262626` | Popovers, sheets, dialogs |
| `--muted` | `#232323` | Subtle fills |
| `--border` | `#2F2F2F` | Dividers |
| `--foreground` | `#F2F2EF` | Main text |
| `--muted-foreground` | `#A9ABA2` | Secondary text (7.9:1) |
| `--primary` | `#A7B86E` | Light olive (8.5:1 on charcoal) |
| `--primary-hover` | `#B8C882` | Hover/pressed |
| `--primary-soft` | `#2A301C` | Tonal fills |
| `--primary-foreground` | `#141414` | Text on olive |
| success / soft | `#6FCF8E` / `#17301F` | |
| warning / soft | `#F2B65A` / `#33270F` | |
| danger / soft | `#F28B82` / `#3A1A18` | |
| info / soft | `#8AB4F8` / `#16263D` | |

All text/background pairs above have been checked at WCAG AA or better (minimum 5.5:1). `styles.css` uses `oklch()`, so convert these hex values to oklch in the existing format and keep the hex in a comment.

Theme rules:
- Remove every hard-coded colour (hex, `oklch()`, or Tailwind palette classes like `text-green-600` or `bg-orange-100`) from components and the scoped `.operational-dashboard` overrides. Everything uses tokens.
- Charts use tokens too: primary olive, plus a small neutral and status series that is readable in both modes.
- Theme choice: Light / Dark / System, in the header or user menu. Default to System. No flash on load (the existing `THEME_BOOT_SCRIPT` handles this).
- Keep the user's saved theme: migrate the old `friscontech-theme` localStorage value to the new `giggles-theme` key on first load.

### C2. Typography and spacing
- Font: Nunito (keep). Type scale:
  | Text | Size / line height | Weight |
  |---|---|---|
  | Page title | 22/30 | 800 |
  | Section | 16/22 | 700 |
  | Body | 14/22 | 400 |
  | Label | 13/18 | 600 |
  | Caption | 12/16 | 400 |
  | Big figure | 28–32 | 800 |
- Numbers use `tabular-nums`. Money is always right-aligned in tables.
- Spacing on a 4 px grid. Card radius 14 px; buttons 12 px; pills fully rounded.

### C3. Mobile first (rep and storekeeper)
- Design at **360 px first**, then scale up.
- **Bottom tab bar** with at most 5 items:
  - Rep: Today · Customers · New sale · Visits · More
  - Storekeeper: Today · Orders · Stock · Sell · More
- The main action sits in the thumb zone, as a sticky bottom action bar above the tabs.
- Tap targets are at least 48 × 48 px. Inputs use 16 px text (stops iOS zoom). Amounts and quantities use `inputmode="numeric"`.
- Lists use cards/rows, not wide tables. Tables appear only from 768 px up.
- Filters on mobile open in a **bottom sheet**; on desktop they sit in a bar.
- Respect `env(safe-area-inset-bottom)`.

### C4. Manager (desktop first, fully responsive)
- Sidebar navigation on desktop; it collapses to the bottom tabs and a "More" sheet on mobile.
- Data-dense but calm. Use KPI cards, then trends, then "needs attention", then detail tables.

### C5. Motion and micro-interactions
- **Timing:** 150–250 ms with ease-out. No bounce. Nothing over 300 ms except page-level transitions (≤ 350 ms).
- **Interactions to add:**
  - **Button press:** scale to 0.98, and show a spinner inside the button while saving. The button keeps its width.
  - **Save success:**
    - Show a toast with a short checkmark animation, and use a "Saved" state on the button.
    - Rep and storekeeper screens: add a 10 ms `navigator.vibrate` where supported.
  - **Lists:** new rows fade and slide in (8 px). Removed or voided rows collapse smoothly.
  - **Numbers:** KPI figures count up briefly on first load only, not on every refetch.
  - **Progress bars:** animate width on load.
  - **Tabs and sheets:** a sliding active indicator; bottom sheets slide up with a dimmed backdrop.
  - **Loading:** use skeletons shaped like the real content, never blank screens or page-wide spinners.
  - **Pull to refresh on mobile lists (optional):** suggest it first, and build it only if approved.
- Respect `prefers-reduced-motion`: switch to instant changes with no movement.
- No layout shift: reserve space for loading content.

### C6. Content and empty states
- Every empty state says what will appear there and what to do next, with one button.
- Every error says what happened and what to try, in plain words. Never show raw error codes to reps.
- Confirm only destructive or money-moving actions, and say exactly what will happen: "Remit ₦486,000 to Akin?"

---

## PART D — Phases

> Each phase ends with a PR and a phase report. Wait for approval before the next phase.

### Phase 0 — Audit and safety net (no behaviour changes)
**Goal:** understand the app fully and lock in today's behaviour with tests before changing anything.

Tasks:
1. Run the baseline and record the results.
2. Map the main flows in a short doc, `docs/FLOWS.md`. For each, name the screens, RPCs and tables involved and what each writes:
   - rep order → storekeeper fulfils → rep confirms delivery → customer ledger → payment → rep remits to manager → manager remits to owner
   - warehouse counter sale
   - stock in → issue to rep → rep stock in hand
   - customer visit
3. **Investigate the customer ledger vs sales problem.** Caleb reports that what a rep records in a customer's ledger does not automatically add up to sales. Find out exactly:
   - Which ledger entries a rep can create.
   - Which of them create or link a `sales` row.
   - Whether any supply to a customer is missing from sales totals, dashboards, targets or reports.
   - Whether anything is counted twice.

   Write the findings with real examples from the demo data, then propose a fix (implemented in Phase 4). **Do not change it in this phase.**
4. Add **characterisation tests** for the current sales, payment, ledger, stock and target figures, so later phases can prove they didn't break them.
5. List every leftover of the original template:
   - "Friscon"/"friscontech" strings and localStorage keys
   - Branch wording while `multiBranch` is off
   - Unused or parked components (`rep-day.tsx`, `storekeeper-desk.tsx`, `manager-dashboard.tsx`, `owner-dashboard.tsx`)

**Deliverable:** phase report, `docs/FLOWS.md`, the ledger findings, and new tests. No UI or logic changes.

### Phase 1 — Clean-up, identity and owner screen
1. **Owner Dashboard switched off:**
   - Add `ownerDashboard: false` to `FEATURES`.
   - When it is off, the owner lands on the Manager dashboard with full owner permissions. Keep `owner-overview.tsx` and `owner-dashboard.tsx` in place, marked PARKED.
   - Do not remove or reduce any owner permission or RPC.
2. **Remove template traces:**
   - Rename the localStorage keys to `giggles-*`, migrating the old values so nobody loses their settings or session. The Supabase auth `storageKey` change must keep users signed in, or be explicitly approved.
   - Clean the README.
   - Fix the tenant display name "giggle" → "Giggles" through the existing settings RPC.
   - Hide branch wording everywhere while `multiBranch` is off.
   - Park unused dashboards with comments. Do not delete them.
3. **Demo data refresh:**
   - Extend the demo data through the current date with the existing seed scripts, so every role sees realistic "today" activity: sales, visits, orders, payments and stock movements.
   - Make the refresh repeatable, e.g. `scripts/demo-seed/README.md` with one command to run before a demo.
4. Check that all four landings (owner → manager view, manager, storekeeper, rep) work.

### Phase 2 — Theme: olive/white light and charcoal dark, in sync
1. Replace the palette with Part C1. Define every token in both `:root` and `.dark`.
2. Remove all hard-coded colours (search `src/` for `#`, `oklch(`, `rgb(` and Tailwind palette colour classes) and move each to a token.
3. Update the scoped `.operational-dashboard` overrides, charts, badges, pills, progress bars, focus rings and shadows (lighter shadows in dark mode, with a subtle inner top highlight).
4. Theme switcher: Light / Dark / System, with no flash on load.
5. Verify every screen in both modes. Include a side-by-side screenshot grid in the report.

### Phase 3 — Roles, permissions and hand-offs
1. Write a permission matrix (`docs/PERMISSIONS.md`): role × action (view/create/edit/void/approve/submit) for every module.
2. Enforce and test the hand-off chain:
   - Rep and storekeeper submissions (cash remittances, stock requests, returns and anything else that needs approval) go **only to the manager**.
   - **Only the manager submits to the owner.**
   - The owner can view, approve, override and edit everything.
3. Add pglite tests:
   - A rep or storekeeper cannot submit to the owner.
   - A manager can.
   - The owner can perform every action.
   - Other roles cannot read records outside their scope.
4. Update the UI so each role sees only the actions it can actually perform. Never show buttons that fail.

### Phase 4 — Customer ledger and sales correctness
Based on the Phase 0 findings, and after Caleb approves the proposed fix:
1. Define one source of truth and document it in `AGENTS.md`:
   - **Sale:** goods supplied to a customer, cash or credit, once delivered and confirmed.
   - **Customer ledger:**
     - Debits are supplies (sales).
     - Credits are payments and approved returns or adjustments.
     - The balance is what the customer owes.
     - Every ledger debit links to its sale; every payment links to its receipt.
2. Fix whatever path lets a ledger entry bypass sales. A supply recorded in a customer's ledger must appear in sales totals, the rep's dashboard, reports and the customer's history, **without double counting**.
3. Show **Sales (supplied)** and **Collected (cash received)** side by side wherever both matter, so credit is visible and not confused with cash.
4. Add a reconciliation check (RPC plus test): for each customer, ledger debits equal the sum of the linked sales, and the ledger balance equals sales minus payments plus adjustments. Show a warning on the manager dashboard if any customer is out of balance.
5. Backfill: if historic demo rows are wrong, propose a correction migration and **ask before running it**.
6. Do **not** change how targets are calculated yet. Cash-based targets come later, with the accountant's features.

### Phase 5 — Records: inventory, transaction history and filters
1. **Inventory that is clear at a glance**
   - Stock on hand per product, by location: warehouse, plus each rep's stock in hand.
   - Status per line: OK, Low or Out, plus expiry soon.
   - Product detail: a movement history with a running balance. Each movement shows the type (received, issued to rep, sold, returned, adjusted, expired), quantity, who, when, the reference (order/sale number) and the reason.
2. **Transaction history**
   - One timeline per customer, per rep and per product. It covers sales, payments, orders, stock moves, remittances and voids, each linking to its source record.
   - Every record has a detail page with an audit trail (who did what, when).
3. **Filters (shared, consistent everywhere)**
   - **Date:** presets Today, Yesterday, This week, This month and Last month, plus a custom range.
   - **Field filters:** rep, customer, product, channel (GT open market / MT big stores), status, payment method (cash/transfer).
   - Filter state lives in the URL (reuse `use-global-filters.ts`), so the same filter shows the same figures on every screen.
   - Active filters show as removable chips, with a "Clear all" option.
   - Mobile filters open in a bottom sheet.
   - Show a result count and the total of the filtered rows.
4. **Search:** a quick search for customers, orders and products. Suggest a global search in the plan.
5. **Lists:** add pagination or "load more" for any list that can exceed 50 rows, plus sorting on key columns.
6. Suggest CSV/Excel export of any filtered list in the plan. Build it if approved.

### Phase 6 — File uploads
1. **Data model:** an `attachments` table.
   - Fields: `id`, `tenant_id`, `entity_type`, `entity_id`, `file_key`, `file_name`, `mime_type`, `size_bytes`, `uploaded_by`, `created_at`, `voided_at`, `void_reason`.
   - RLS mirrors the parent record: you can see an attachment only if you can see its record.
   - Write through RPCs with idempotency keys.
2. **Storage adapter:** `src/lib/storage/` with one interface, `upload`, `getSignedUrl` and `remove/void`.
   - Today's implementation uses Supabase Storage in a **private** bucket with short-lived signed URLs.
   - Write it so an S3-compatible implementation (Cloudflare R2 / DO Spaces) can replace it later without touching components.
3. **Rules:**
   - Images (jpg/png/webp/heic) and PDF only, 10 MB maximum.
   - Images are compressed on the phone before upload (max 1600 px).
   - On mobile, the user can take a photo with the camera or pick a file.
   - Show upload progress, and allow retry on failure.
   - Files are never deleted, only voided with a reason, and the action is audited.
4. **Where uploads appear** (confirm the list in the plan):
   - Proof of payment on transfer payments
   - Customer documents (shop photo, ID/CAC)
   - Delivery note / waybill on order fulfilment
   - Supplier invoice on stock received
   - Expense receipts
5. Also add a "Files" tab on customer, order and product detail pages.

### Phase 7 — Role experiences (premium, mobile first)
Build each role one at a time, one PR per role, in this order: **Sales rep → Storekeeper → Manager**.
- **Sales rep (mobile first).** Reference: Figma file `t2EcGxLdffkO0oPUgsS0kK`, frame "Rep / Today". Use its structure; apply the new olive/charcoal colours, not the old coral.
  1. **Header:** greeting, date, route, and a sync status badge.
  2. **Primary actions:** Check in and New order.
  3. **Target card:** for now this shows sales; cash-based comes later.
  4. **Today tiles:** visits, orders, collected.
  5. **Cash with you:** with a Remit-to-manager button.
  6. **Today's visits.**
  7. **Customers owing you:** with ageing (not due, due soon, overdue).
  8. **Stock in your hand:** with a Request stock button.
  9. **My orders:** with status.
  10. **Bottom tabs.**
- **Storekeeper (mobile first).**
  1. **Today:** orders to fulfil (oldest first).
  2. **Stock in:** receive stock.
  3. **Issue to rep.**
  4. **Counter sale.**
  5. **Low stock and expiring soon.**
  6. **Today's warehouse sales and cash.**
  7. **Quick actions** in the thumb zone.
- **Manager (desktop first, responsive).**
  1. **Filter bar.**
  2. **KPIs:** sales, collected, outstanding debt, stock value, plus cash held by reps.
  3. **Sales trend.**
  4. **Channel split (GT/MT).**
  5. **Top products.**
  6. **Rep performance table.**
  7. **Visits.**
  8. **Needs attention:** overdue customers, low stock, unconfirmed transfers, unbalanced ledgers, pending approvals.
  9. **Submit to owner** actions.
- Apply Part C5 motion throughout. Every KPI is tappable and opens the records behind it.

### Phase 8 — Polish and full regression
- Performance:
  - Skeletons everywhere.
  - Query caching sensible for weak networks.
  - No N+1 calls on dashboards.
  - Bundle size check.
- Accessibility: keyboard navigation on desktop, visible focus, labels on all inputs, AA contrast in both themes.
- Full regression of every module and role, at all four viewport widths and in both themes. Attach a screenshot set.
- Update `roadmap.md`, `AGENTS.md` and `docs/`.

---

## PART E — Suggested features (propose at the relevant phase; build only if approved)

Each comes from standard practice in FMCG distribution.

| Feature | Phase | Who it helps | Why |
|---|---|---|---|
| **Debt ageing** (Not due / 1–7 / 8–30 / 30+ days) on customers and the manager dashboard | 4–5 | Rep, manager | Old debt is the biggest cash leak in distribution; ageing shows who to chase first. |
| **Customer credit limit** with a warning when an order exceeds it | 4 | Manager, rep | Stops reps over-supplying customers who already owe a lot. |
| **Rep end-of-day close:** one screen covering today's sales, cash to remit and stock still in hand, confirmed by the rep and accepted by the manager | 5–7 | Rep, manager | Daily reconciliation catches missing cash or stock the same day, not at month end. |
| **Rep stock-in-hand reconciliation** (issued − sold − returned = should have) | 5 | Storekeeper, manager | Prevents shrinkage from stock that is with reps. |
| **Reorder alerts** from 30-day sales velocity (days of stock left) | 5 | Storekeeper, manager | Out-of-stock diapers means lost sales to competitors. |
| **Expiry first-out (FEFO) hint** when issuing stock | 5 | Storekeeper | Wipes and diapers have shelf lives; oldest batches should leave first. |
| **Proof of delivery:** photo, GPS and time on delivery confirmation | 6–7 | Manager | Resolves "I never received it" disputes. |
| **Shareable receipt/invoice** (PDF or link) via WhatsApp | 6–7 | Rep, customer | WhatsApp is how Nigerian shops keep records; it builds trust and reduces disputes. |
| **Duplicate-customer check** by phone number | 5 | Rep, manager | Stops the same shop being created twice and splitting its debt. |
| **Route/beat plan:** each rep's planned customers for the day | 7 | Rep, manager | Gives "visits planned vs done", which is the core field-sales metric. |
| **Global search** for customers, orders and products | 5 | Everyone | The fastest way to find anything on a phone. |
| **Export** any filtered list to CSV/Excel | 5 | Manager, owner | Lets the manager and accountant work in spreadsheets without asking a developer. |

---

## PART F — Out of scope for now (do not build; do not design against)
These come later, incrementally, from the accountant's requirements:
- Cash-based targets
- Monthly period lock with correction journals
- Stock counts with two-person sign-off
- Price bands (cost, company selling, DTR, distributor, RRP, promo)
- Staff credit deducted at payroll
- Returns workflow
- Zoho import
- Full offline mode
- Accounting, tax and payroll (PAYE, WHT, pension, NHF, NSITF, ITF, development levy, e-invoicing)

The migration from Supabase to self-managed PostgreSQL also comes later. Keep the Part A4 rules so that move stays easy.

If any phase's work would make one of these harder later, say so in the plan.
