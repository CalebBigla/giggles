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

**The top priority is sales tracking and payment reconciliation.** Every sale and every naira must be traceable from the customer to the bank. Everything else supports that.

### A2. Roles in this app (Giggles)
| Role | Device | What they do | Reports to |
|---|---|---|---|
| **Sales rep** | Phone first | Visits shops: **check in → raise order → check out**. Collects **cash only**, then remits it to the accountant. **Cannot record sales**; sees their own confirmed sales. | Manager (work); Accountant (cash) |
| **Storekeeper** | Phone first | Sees orders to fulfil, fulfils them, receives stock, issues stock to reps, counter sales, low stock and expiry. Remits counter cash to the accountant. | Manager (work); Accountant (cash) |
| **Accountant** | Desktop first | Sees every order and the value of goods going out. **Confirms all cash remittances and every transfer received into the company account.** Their approval is what turns money into **confirmed sales**. | Owner |
| **Manager** | Desktop first, fully responsive | Oversees everything (admin view). Sees all activity, including each visit and how long the rep stayed. Reviews reps, stock and exceptions. **Does not handle or confirm money.** Submits operational reports and approvals to the owner. | Owner |
| **Owner** | Any | **Absolute control**: full permissions on everything (settings, prices, users, approvals, overrides, all records). **The only role that can onboard new staff.** | — |

Rules:
- **Money chain:** customers pay transfers **directly into the company account**; reps never receive transfers. Cash goes rep/storekeeper → **accountant**. Only the accountant (or the owner) confirms money.
- **Work chain:** rep and storekeeper → manager → owner. Reps and the storekeeper never submit directly to the owner.
- Only the **owner** onboards staff. The manager can *request* a new staff member; the owner approves (see Phase 1).
- The owner keeps every permission she has today. Only the **Owner Dashboard screen** is switched off in Giggles (Phase 1). When she signs in to Giggles she lands on the Manager dashboard with full owner permissions.

### A2b. The group: five separate companies (context for design decisions)
- Hannie owns five independent companies. Each has **its own web app** (own frontend and backend), its own manager and its own staff:
  - **Giggles** (diaper and wipes distribution)
  - **Toumadeen** (real estate)
  - **Rush Hour** (logistics; also gets Android/iOS apps)
  - **Agrovest** (farm produce export)
  - **Roadcons** (road construction)
- **One PostgreSQL database for all five, separated by `company_id`** (the current `tenant_id` plays this role).
- **Owner and Accountant are the only cross-company roles.** They will share one Owner & Accountant portal that reads across all five, with role-based access for just those two. That portal is a separate, later product. **For now, the Accountant role is built inside Giggles** so the money flow works, and it must be designed so the portal can reuse it.
- Rules this creates for Giggles work today:
  - Every new table has `tenant_id`, and every query and policy filters by it.
  - Accountant and owner identities must not be tied to a single company. Don't hard-code "one user = one tenant" in any new code; a user may later hold a role in several companies.
  - Give money tables stable, documented columns (amount, status, confirmed_by, confirmed_at, method, references), so the portal can later read them through read-only reporting views.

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
7. **Plan for a shared database.** In production, each company's backend will connect with its **own database login**, restricted by RLS and grants to its own `company_id`. The owner/accountant portal will connect with a read-mostly login. Don't write code that assumes it can see other companies' rows.

### A5. Product principles
1. **Simple enough for a rep with a cheap Android phone and weak data.** Plain English, short labels, one main action per screen, no accounting jargon on rep and storekeeper screens. Every number has a label that says what it is ("Cash with you", not "Outstanding remittable balance").
2. **Every number can be traced.** Tapping a total shows the records that make it up.
3. **Nothing is silently deleted.** Records are voided with a reason and stay in history.
4. **Premium feel.** Calm layout, generous spacing, consistent components, smooth but quick motion, and polished empty and loading states. It should feel like a product Hannie would pay for, not a template.
5. **The system never contacts customers.** No SMS, WhatsApp or e-mail to customers, and no customer confirmations. All checking happens inside the team.
6. **Nigerian context.** Show money as `₦1,250,000` and short form as `₦1.25M`. Dates read like "Mon 7 Dec". Phone numbers are Nigerian format. Assume WhatsApp is how documents get shared.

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
Giggles' brand colour is **turquoise**. The coral/mint/yellow palette, and the olive green from an earlier draft, are both **replaced**. (For reference only: Toumadeen is royal blue `#1E4FB0`. Each company app has its own colour on the same design system.)

Light and dark must use **the same token names**: every token defined in `:root` must also be defined in `.dark`, with nothing hard-coded in components.

Pure turquoise (`#40E0D0`) is too light for text or buttons on white (1.6:1 contrast), so the palette uses a **deep turquoise** for anything that carries text and a **bright turquoise** as an accent.

**Light — turquoise on white**
| Token | Hex | Use |
|---|---|---|
| `--background` | `#FFFFFF` | Page |
| `--card` / surface | `#FFFFFF` | Cards (separate from the page with a border and soft shadow) |
| `--muted` | `#F3F7F7` | Subtle fills, table stripes, inputs |
| `--border` | `#DCE7E6` | Dividers, card borders |
| `--foreground` | `#14201F` | Main text |
| `--muted-foreground` | `#55605F` | Secondary text (6.5:1 on white) |
| `--primary` | `#08706C` | Deep turquoise: buttons, active tab, links (5.9:1 with white text) |
| `--primary-hover` | `#065A57` | Hover/pressed |
| `--primary-soft` | `#E3F6F4` | Tonal buttons, selected rows, chips |
| `--primary-foreground` | `#FFFFFF` | Text on primary |
| `--accent` | `#2EC4B6` | Bright turquoise: progress fills, highlights, chart series. Use dark text on it, never white. |
| success / soft | `#1E6B3A` / `#E6F4EA` | Paid, confirmed |
| warning / soft | `#8A5300` / `#FDF1DC` | Pending, due soon, low stock |
| danger / soft | `#B3261E` / `#FCE8E6` | Overdue, out of stock, rejected, void |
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
| `--primary` | `#3DD6C6` | Bright turquoise (10.2:1 on charcoal) |
| `--primary-hover` | `#62E2D5` | Hover/pressed |
| `--primary-soft` | `#10302D` | Tonal fills |
| `--primary-foreground` | `#0B1F1D` | Text on primary |
| `--accent` | `#3DD6C6` | Progress fills, highlights |
| success / soft | `#6FCF8E` / `#17301F` | |
| warning / soft | `#F2B65A` / `#33270F` | |
| danger / soft | `#F28B82` / `#3A1A18` | |
| info / soft | `#8AB4F8` / `#16263D` | |

All text/background pairs above have been checked at WCAG AA or better. `styles.css` uses `oklch()`, so convert these hex values to oklch in the existing format and keep the hex in a comment. Check every new pairing you introduce.

Theme rules:
- Remove every hard-coded colour (hex, `oklch()`, or Tailwind palette classes like `text-green-600` or `bg-orange-100`) from components and the scoped `.operational-dashboard` overrides. Everything uses tokens.
- Charts use tokens too: primary turquoise, plus a small neutral and status series that is readable in both modes.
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
  - Rep: Today · Customers · **Visit** (centre) · My sales (read-only) · More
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
- Confirm only destructive or money-moving actions, and say exactly what will happen: "Remit ₦486,000 to the accountant?"

---

## PART D — Phases

> Each phase ends with a PR and a phase report. Wait for approval before the next phase.

### Phase 0 — Audit and safety net (no behaviour changes)
**Goal:** understand the app fully and lock in today's behaviour with tests before changing anything.

Tasks:
1. Run the baseline and record the results.
2. Map the main flows in a short doc, `docs/FLOWS.md`. For each, name the screens, RPCs and tables involved and what each writes:
   - rep visit → order → storekeeper fulfils → rep confirms delivery → customer ledger → payment → the current remittance path rep → manager → owner (this changes to rep → accountant in Phase 4)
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
3. **Only the owner onboards staff:**
   - Today a manager can invite storekeepers and reps (`src/lib/team-invites.functions.ts` and the invite RPCs). Change this so **only the owner can send an invite or activate a staff account**, enforced in the database, not just the UI.
   - The manager gets a **"Request new staff"** form (name, phone/email, role, reason). It lands in the owner's approvals; one tap approves it and sends the invite.
   - Existing staff accounts are untouched. Add pglite tests: a manager cannot invite; the owner can; an approved request sends exactly one invite.
4. **Demo data refresh:**
   - Extend the demo data through the current date with the existing seed scripts, so every role sees realistic "today" activity: sales, visits, orders, payments and stock movements.
   - Make the refresh repeatable, e.g. `scripts/demo-seed/README.md` with one command to run before a demo.
5. Check that all four landings (owner → manager view, manager, storekeeper, rep) work.

### Phase 2 — Theme: turquoise/white light and charcoal dark, in sync
1. Replace the palette with Part C1. Define every token in both `:root` and `.dark`.
2. Remove all hard-coded colours (search `src/` for `#`, `oklch(`, `rgb(` and Tailwind palette colour classes) and move each to a token.
3. Update the scoped `.operational-dashboard` overrides, charts, badges, pills, progress bars, focus rings and shadows (lighter shadows in dark mode, with a subtle inner top highlight).
4. Theme switcher: Light / Dark / System, with no flash on load.
5. Verify every screen in both modes. Include a side-by-side screenshot grid in the report.

### Phase 3 — Roles, permissions and hand-offs (adds the Accountant)
1. **Add the `accountant` role** to Giggles:
   - Add it to the role type, the signup trigger and the invite flow (owner-only), RLS helpers and `RoleGate`, plus a demo accountant account for the role switcher.
   - Accountant access:
     - **Read:** all orders, deliveries, customers, ledgers, payments, remittances and stock movements.
     - **Write:** only money confirmations and the records described in Phase 4. No stock, customer or user changes.
   - Design it per Part A2b, so the same person can later hold the role in all five companies.
2. Write a permission matrix (`docs/PERMISSIONS.md`): role × action (view/create/edit/void/approve/submit) for every module, matching Part A2.
3. **Enforce the two chains, and test them in pglite:**
   - **Money:** only the accountant or the owner can confirm cash or transfers. A rep, storekeeper or manager trying to confirm money is refused.
   - **Work:** rep and storekeeper submissions (stock requests, daily close, returns later) go to the manager. Only the manager submits operational reports and approvals to the owner.
   - **Staff:** only the owner can invite or activate staff (from Phase 1).
   - **Sales:** a rep cannot create, edit or void a sale directly.
   - **Owner:** the owner can perform every action.
   - **Scope:** no role reads outside its scope.
4. Update the UI so each role sees only the actions it can actually perform. Never show buttons that fail.

### Phase 4 — Visit → order → delivery → payment → confirmed sales (core of the system)
**This is Giggles' main concern: tracking sales and reconciling payments.** At any moment the owner, accountant and manager must be able to answer four questions:
- What went out?
- Who owes us?
- What money has come in and been confirmed?
- Where is the cash right now?

Build only after Caleb approves the Phase 0 findings and the plan.

**This phase deliberately changes business rules** (what counts as a sale, targets, the remittance path). The Phase 0 characterisation tests for these figures are *expected* to change:
- Update them on purpose, listing each old → new expectation in the plan for approval.
- Every other characterisation test must still pass unchanged.

**No customer messaging.** Do not send SMS, WhatsApp or e-mail to customers, and do not ask customers to confirm anything.

**4.1 The flow (agreed with the client)**
1. **Visit.** The rep arrives at the shop and taps **Visit → Check in** (time recorded; no GPS in this build).
2. **Order.** The rep raises the order **inside that visit**. Orders can only be created from an open visit; the order stores `visit_id`.
3. **Check out.** The rep checks out. The visit duration is recorded, and the manager sees the visit, its duration and the order live.
4. **Storekeeper.** The order appears in the storekeeper's **Orders to fulfil**. The storekeeper fulfils it, and stock leaves the warehouse.
5. **Accountant sees it.** The order and the **value of goods going out** appear in the accountant's dashboard as **Pending**.
6. **Customer ledger.** The value appears as a **debt** in the customer's ledger.
7. **Payment.**
   - **Transfer:** the customer pays **directly into the company account**. The accountant records it against the customer when it lands. Reps never receive or record transfers.
   - **Cash:** the rep collects it and remits it to the **accountant**.
8. **Accountant confirms.** Only then does the amount count as **sales** for the rep, and the customer's debt goes down.
9. **Rep is notified** in the app that the customer's payment is confirmed.

**4.2 Definitions (write these into `AGENTS.md`)**
- **Order:** what the rep raised at the shop. It is not a sale and not a debt.
- **Supplied:** goods delivered to the customer. This creates the customer's debt and the accountant's Pending item.
- **Confirmed sales:** money the accountant has confirmed (cash remitted, or a transfer received in the company account), allocated to the customer's supplies.
  - **This is the "Sales" figure shown to reps, used for targets and rep performance.** Targets switch to confirmed sales in this phase; keep the old calculation behind a flag for comparison.
  - **Part payments are normal.** A ₦5M supply paid as ₦1M and then ₦3M gives ₦4M confirmed and ₦1M still owed.
- **Outstanding:** supplied minus confirmed, per customer and per rep, with ageing (Not due / 1–7 / 8–30 / 30+ days).
- **The rep cannot record sales.** Remove every rep path that creates a sale directly. Keep the **Sales module for reps as read-only**: their confirmed sales, outstanding debts, and what's pending confirmation.
- The storekeeper's **counter sales** follow the same rule: goods out, then pending, then the accountant confirms the cash.

**4.3 Recommended refinements (propose these in the plan; build only if approved)**
- **Debt starts at delivery, not at order.** Orders get cancelled and partly fulfilled; booking debt when the order is raised creates false debts.
  - Order raised = *expected*.
  - Storekeeper fulfils and the rep confirms delivery = *supplied*. This is when debt and Pending start.
- **Delivery confirmation.** The rep taps *Delivered* at the shop, with no GPS in this build. If the rep delivers on a later trip, it can be outside the original visit.
- **Allocation.** Confirmed money is allocated to the customer's oldest unpaid supply first (FIFO), so ageing stays correct. The accountant can override the allocation with a reason.
- **Unidentified transfers.** Money that lands in the company account without a clear customer goes into an *Unallocated* list until the accountant matches it.
- **Visit-only orders with a safety valve.** Check-in needs no GPS or signal, so an order is never blocked. Optionally offer a *remote order* (customer called) that needs manager approval, switched **off** by default.

**4.4 Payment statuses**
| Step | Cash | Transfer |
|---|---|---|
| Collected | Rep or storekeeper records "cash collected from customer X" → **With rep** | — (customer pays the company account directly) |
| Handed over | Rep remits to accountant → **Remitted** | — |
| Confirmed | Accountant counts and accepts → **Confirmed** (or records a shortage, with reason) | Accountant records the receipt against the customer → **Confirmed** |
| Reversed | Accountant voids with reason (never deleted) | Accountant reverses a wrong match, with reason |

Rules:
- The customer's debt drops only on **Confirmed**.
- Cash "With rep" is shown to the rep, manager and accountant as a liability on the rep.
- Every status change is audited (who, when, why).
- Transfers have a field for a proof-of-payment or bank reference upload (Phase 6). Until then, a bank reference is required.

**4.5 Rep daily close**
One screen per rep per day:
- Visits (with durations)
- Orders raised
- Goods supplied
- Cash collected
- Cash remitted to the accountant
- **Cash still with the rep**
- Stock issued, supplied and returned, giving **stock still with the rep**

The rep submits the close.
- The **accountant** accepts the cash part.
- The **manager** accepts the activity and stock part.

Differences stay on the rep's record until resolved. Do the same for the storekeeper's counter sales.

**4.6 Dashboards and reconciliation views**
- **Accountant dashboard (desktop first):**
  - **Pending:** goods supplied but not yet paid, by customer and rep.
  - **Cash remittances to confirm.**
  - **Transfers to record or match**, plus the Unallocated list.
  - **Confirmed today and this month.**
  - **Outstanding by ageing.**
  - **Exceptions:**
    - Cash with reps for more than 1 day
    - Shortages
    - Daily closes not submitted
    - Customers whose ledger doesn't balance
  - Bulk-confirm with a single review step, because one accountant serves five companies.
- **Manager (oversight):**
  - Live activity: visits in progress, visit durations, orders raised, deliveries.
  - Rep performance on confirmed sales.
  - Outstanding debt.
  - The same exceptions list (read-only for money).
- **Per customer:** ledger with a running balance, and supplied vs confirmed vs outstanding.
- **Per rep:** supplied, cash collected, remitted, confirmed, and the **gap**.
- Every figure is tappable through to its records.

**4.7 Integrity checks (RPC plus pglite tests, plus a "books balance" indicator)**
- Per customer: outstanding = supplied − confirmed allocations ± approved adjustments.
- Per rep: cash collected = remitted + still with rep + recorded shortages.
- Every confirmed amount is fully allocated, or sits in Unallocated.
- No sale row exists without a delivery and confirmation trail.
- Backfill: existing demo sales were created under the old rules. Propose a migration that converts them to the new model, and **ask before running it**.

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
Build each role one at a time, one PR per role, in this order: **Sales rep → Storekeeper → Accountant → Manager**.
- **Visits: simple now, GPS later.** For this build, **no GPS, no location pins and no distance checks.** The visit is three taps: **Check in → Raise order → Check out.**
  - Record:
    - Customer and rep
    - Check-in and check-out time, on both the device clock and the server-received clock
    - Duration
    - Orders raised in the visit
    - Optional note and outcome (order taken / no order / collected cash only)
  - A rep can have only one open visit at a time. A visit left open is auto-closed at end of day and flagged.
  - The manager sees live and past visits with their durations. Flag only very short visits (under 3 minutes) and visits auto-closed at end of day. These flags are information, not penalties.
  - **Keep the existing GPS columns on `customer_visits` untouched.** Don't remove them, and don't write to them in new code. GPS verification is a later phase (Part F).
  - **Offline-ready, without GPS.** Full offline sync comes later, but build the visit flow so it fits:
    - Queue the check-in, order, cash collected and check-out on the device, each with an idempotency key.
    - Store the device time with each event. On sync, also store the server time, and the device-to-server clock offset.
    - Orders raised offline show "pending stock check" until synced; the storekeeper validates stock at fulfilment.
- **Sales rep (mobile first).** Reference: Figma file `t2EcGxLdffkO0oPUgsS0kK`, frame "Rep / Today". Use its structure; apply the turquoise/charcoal colours, not the old coral.
  - **Main flow (one guided screen):** **Visit → pick customer → Check in → Raise order → (record cash collected) → Check out.**
    - While checked in, a sticky bar shows the shop name, a live timer and the *Raise order* and *Check out* buttons.
    - "New order" anywhere else opens the visit flow; there is no order without a visit.
  - **Home screen, top to bottom:**
    1. **Header:** greeting, date, route, sync badge.
    2. **Main button:** **Start a visit**, or the open-visit bar.
    3. **Target card:** **confirmed sales** vs target, with "₦X supplied, awaiting payment" underneath.
    4. **Today tiles:** visits (with time spent), orders, cash collected.
    5. **Cash with you:** with a **Remit to accountant** button and its status (Remitted / Confirmed).
    6. **Today's visits:** with durations.
    7. **Customers owing you:** with ageing.
    8. **Stock in your hand:** with a Request stock button.
    9. **My orders:** with status (raised, fulfilled, delivered).
    10. **Payment confirmations:** "Mama Chika's ₦300,000 transfer confirmed".
    11. **Close my day.**
  - **Bottom tabs:** Today · Customers · **Visit** (centre, prominent) · My sales (read-only) · More.
- **Storekeeper (mobile first).**
  1. **Today:** orders to fulfil (oldest first, with the rep and the visit time).
  2. **Stock in:** receive stock.
  3. **Issue to rep.**
  4. **Counter sale:** goods out, then cash to the accountant.
  5. **Low stock and expiring soon.**
  6. **Today's warehouse cash:** with a Remit to accountant button.
  7. **Quick actions** in the thumb zone.
- **Accountant (desktop first, responsive).** Built from Phase 4.6:
  - Pending.
  - Cash to confirm.
  - Transfers to record or match.
  - Unallocated.
  - Confirmed.
  - Outstanding by ageing.
  - Exceptions.
  - Bulk confirm.
  - Built so the later Owner & Accountant portal can show the same panels for all five companies.
- **Manager (desktop first, responsive). Oversight, not money.**
  1. **Filter bar.**
  2. **Live activity:** reps currently in a visit, at which shop, and for how long; today's visits and durations; orders raised; deliveries.
  3. **KPIs:**
     - Confirmed sales
     - Supplied
     - Outstanding debt
     - Stock value
     - Cash with reps (read-only)
  4. **Sales trend** (confirmed vs supplied).
  5. **Channel split (GT/MT).**
  6. **Top products.**
  7. **Rep performance table:** visits, time in shops, orders, supplied, confirmed, strike rate.
  8. **Needs attention:**
     - Flagged visits
     - Overdue customers
     - Low stock
     - Missing daily closes
     - Staff requests awaiting the owner
  9. **Submit to owner** actions (operational reports).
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
| **Customer credit limit:** a warning when an order would push a customer past their limit (the limit is set by the owner or accountant) | 4 | Accountant, rep | Stops reps over-supplying customers who already owe a lot. |
| **Rep stock-in-hand reconciliation** (issued − sold − returned = should have) | 5 | Storekeeper, manager | Prevents shrinkage from stock that is with reps. |
| **Reorder alerts** from 30-day sales velocity (days of stock left) | 5 | Storekeeper, manager | Out-of-stock diapers means lost sales to competitors. |
| **Expiry first-out (FEFO) hint** when issuing stock | 5 | Storekeeper | Wipes and diapers have shelf lives; oldest batches should leave first. |
| **Proof of delivery:** photo and time on delivery confirmation (GPS added with the later GPS phase) | 4–6 | Manager, accountant | Resolves "I never received it" disputes before the accountant chases a debt. |
| **Printable/shareable receipt** the rep can show or send *only if the customer asks* (nothing is sent automatically) | 6–7 | Rep | Gives the shop a record without the system contacting customers. |
| **Duplicate-customer check** by phone number | 5 | Rep, manager | Stops the same shop being created twice and splitting its debt. |
| **Route/beat plan:** each rep's planned customers for the day | 7 | Rep, manager | Gives "visits planned vs done", which is the core field-sales metric. |
| **Global search** for customers, orders and products | 5 | Everyone | The fastest way to find anything on a phone. |
| **Export** any filtered list to CSV/Excel | 5 | Manager, owner | Lets the manager and accountant work in spreadsheets without asking a developer. |

---

## PART F — Out of scope for now (do not build; do not design against)
These come later, incrementally, from the accountant's requirements:
- Monthly period lock with correction journals
- Stock counts with two-person sign-off
- Price bands (cost, company selling, DTR, distributor, RRP, promo)
- Staff credit deducted at payroll
- Returns workflow (parked by the client for now)
- Zoho import
- Full offline mode (but visits and orders are built offline-ready now; see Phase 7, visits)
- **GPS visit verification:**
  - Shop location pins, approved by the manager
  - Distance check at check-in
  - Verified / Review / Flagged grading
  - Pins cached on the phone for offline use
  - Clock-tampering checks
  - Optional shop photo
  - Keep the existing GPS columns ready for this.
- Accounting, tax and payroll (PAYE, WHT, pension, NHF, NSITF, ITF, development levy, e-invoicing)

Also later, as separate products:
- The **Owner & Accountant portal** across all five companies.
- The Toumadeen, Rush Hour, Agrovest and Roadcons apps.

The migration from Supabase to self-managed PostgreSQL also comes later. Keep the Part A4 rules so that move stays easy.

If any phase's work would make one of these harder later, say so in the plan.