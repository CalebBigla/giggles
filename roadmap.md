# Giggles ERP roadmap
- [x] 1. Feature switches + gating (supervisor, onboarding, exchanges, promo, multiBranch, legacyReports)
- [x] 2. Invite team member by email (owner → manager/storekeeper/rep; manager → storekeeper/rep)
- [x] 3. Migrations: customer channel, storekeeper customers/sales/payments, visits, categories, report RPCs
- [x] 4. Feature UI: channel, storekeeper sale + payment, visits, Sales + Products reports, category picker
- [x] 5. Redesign: Giggles ERP brand, coral/mint/yellow palette, Nunito, top nav, bottom tabs, role "today" cards
- [ ] 6. Signed-in browser check of each role (needs a test login per role); DB tests + flags-on typecheck done
- Later phase: offline mode (keep idempotency keys on every write)

## Current request — operational dashboards and demo switcher
- [x] Modernise the storekeeper and rep templates, preserving calculations and section order; reconnect these two role templates.
- [x] Verify Damaris and Tunde dashboards on desktop/mobile and light/dark; New order dialog and customer Visit panel entry verified without submitting writes; no console/runtime errors.
- [x] Verify real Tunde session receives only his own sales/orders, and an explicit Ngozi sales read returns no rows; 12 focused tests passed.
- [x] Secure real-account demo switcher with approved 10 switches/owner/minute limit; owner → Damaris → Tunde → owner verified, normal manager/rep forbidden, and flag-off hidden/inert verified with unchanged audit counts. Console clean; 27 new database checks and 23 focused unit tests passed.
- [x] Replace planned-visits denominator with the completed visit count only.

## Current request — disappearing sidebar
- [x] Restore the shared shell on Visits and Giggles Reports without changing data or permissions.
- [x] Verify all visible manager/rep/storekeeper modules, sidebar collapse and report tabs on desktop, plus mobile navigation; no browser errors and 12 focused tests passed.

## Fine-tuning brief (docs/FINETUNE_BRIEF.md)
### Phase 0 — Audit and safety net (no behaviour changes)
- [x] Baseline recorded: bun 23 pass; pglite 868 pass; tsc pass; build pass; lint already failing on main (14,834, mostly formatting)
- [x] docs/FLOWS.md: order → fulfil → acknowledge → ledger → payment → pay-in → remittance; counter sale; stock in; visits
- [x] docs/LEDGER_FINDINGS.md: ledger vs sales (F1–F5) with demo-data examples and a proposed Phase 4 fix
- [x] Characterisation tests: pglite 55 checks, bun 11 tests (sales, ledger, payments, stock, rep cash, targets)
- [x] docs/TEMPLATE_LEFTOVERS.md: Friscon keys, branch wording, unused dashboards
- [x] Decisions (Caleb, 2026-12-08): reps hold no stock; manager confirms cash and transfers and remits everything to the Owner; warehouse payments go through the manager; a sale counts when the customer pays and the rep records it (orders are debt); counter sales to a rep's customer are the rep's; old ORD numbers stay, new sales get a short ID

### Phase 1 — Clean-up, identity and owner screen
- [x] `FEATURES.ownerDashboard` off: the Owner lands on the Manager dashboard, permissions unchanged; owner overview PARKED
- [x] `friscontech-*` browser keys renamed to `giggles-*`, saved values moved on first load (sign-in session was never under a Friscon key)
- [x] Branch wording hidden on ~35 live screens while multi-branch is off (`showBranches()`, `needsBranchPicker()`)
- [x] Six unused components marked PARKED (not deleted)
- [x] README rewritten; business name fixable in Settings (owner-only, tested)
- [x] `npm run demo:refresh`: today's activity for every role, safe to run twice
- [x] Checked as Owner, Manager, Storekeeper and Rep: each sees today's data (Owner and Manager see identical figures)
- [x] Staff onboarding (brief updated after the client call, 8 Dec 2026): a manager invites and onboards; the invitee's account is locked until the Owner confirms it in Approvals (Decline keeps it locked). Owner invites are active at once. Only the Owner switches an account on; a manager can switch one off (migration 0061)
- [x] Invite opens the onboarding form (9 Dec 2026): the onboarding module is on; every invite (Owner's or manager's) emails the 6-step staff form, prefilled. The account stays locked with no role until the Owner approves the submitted form (Team page or Approvals); she never fills it in herself. Password is set on the form's last step. Without the module the 0061 flow applies (migration 0062)
- [x] Invitees stay signed in on the set-password page while their account waits
- [x] Tests: 29 pglite checks in `phase1.test.cjs`, `tests/phase1-staff.test.ts`

### Phase 2 — Theme: turquoise/white light and charcoal dark (redone 9 Dec 2026)
> The first pass (olive, 8 Dec) was replaced after the updated brief made Giggles turquoise.
- [x] Part C1 turquoise palette in `src/styles.css`, every token in both `:root` and `.dark`; new `--accent-bright` (#2EC4B6 / #3DD6C6) for progress fills, always with dark text
- [x] No hard-coded colours in components (exceptions: server error page and printed statement, which open outside the app); drawer overlay on `--overlay`
- [x] Brand mark, favicon, app icon and onboarding PDF in turquoise; red ring dropped from the mark
- [x] Phone browser bar follows the theme (`theme-color` set before paint and on every switch)
- [x] Sales command dashboard (Owner and Manager) re-laid out to the approved design: team sales hero with target progress, owed and cash cards, trend with "Waiting on you" and channel split, rep table. Same figures, same calculations. "Review pay-ins" button shown to the Owner only
- [x] Contrast test: text/background pairs at WCAG AA in both modes, plus a check that no olive is left
- [x] Customers, Sales and Inventory re-laid out to the approved UX Pilot designs: icon stat cards (one filled headline card on Sales and Inventory), filters inside the table card, sentence-case table headers, "Showing x–y of z" paging, Sales chart with gridlines and the peak day marked. Same figures, filters and actions
- [x] Micro-animations (no new packages, all off with reduced motion): buttons press in; sidebar, period switch and tabs slide their highlight; light/dark opens as a circle from the toggle; table rows glide when filtered, fade up when new and fade out when removed; bars slide, columns and chart curves rise from the bottom; cards rise in and the headline figure counts up; the bell rings on new notifications; sign-out asks first; deleting a product or (Owner) a team member offers Undo
- [x] Motion refinements (Caleb, 9 Dec): highlights slide with explicit from → to keyframes (sidebar moves up or down from the module left, never from the top; tabs, period switch and phone tab line slide); every stat figure and the bell badge count up; icons morph (menu ↔ close, sun ↔ moon, show ↔ hide password, copy → tick, filters ↔ close); slides follow direction (pages by sidebar order, tab panels and table pages left/right)

### Phase 3 — Accountant, money chain and finance (started 10 Dec 2026)
> Built in sub-phases, each reported before the next. Payroll (3e) and offline mode (3f) are listed as out of scope in brief Part F; the client asked for them explicitly on 10 Dec.
- [x] 3a. Accountant role and money chain (migration 0063): only the Accountant or the Owner confirms, declines or voids money, cash or transfer; manager acknowledge retired; money waiting notifies the Accountant (the Owner when there is none); only the Owner invites or assigns an Accountant; the Accountant reads the whole business and writes nothing else; manager remittances switched off (`FEATURES.managerRemittances`, the Owner can still clear open ones); demo Accountant "Nnaemaka" (renamed from Emma, migration 0064; `npm run demo:accountant`); `docs/PERMISSIONS.md`; 88 database and 12 screen checks
- [x] 3b. Payments module: Customer payments and Hand-ins tabs in the redesigned layout (cards for total debt, paid by customers, awaiting confirmation, cash with reps; filters for period, customer, who took it, method, status and search; confirm, decline and void in the row). Accountant "Money desk": the queue, customers owe, cash with reps, period cards, paid-by-day chart (cash and transfer, palette validated in both modes), debt by age, who owes most, confirm from the dashboard; Excel analytics workbook (summary, payments, hand-ins, debtors with ageing, by rep, daily, cash with reps). One source of figures: `src/lib/money-desk.ts`; 17 tests
- [x] 3c. Confirmed sales (migration 0065): a rep's collection and every walk-in sale (manager, Owner or warehouse counter) wait for the Accountant; confirming a collection lowers the customer's debt and counts as the rep's sales, confirming walk-in takings makes them count as sales (decline needs a reason; goods stay out). The Accountant records money received in the company account (confirmed as recorded; the customer's rep is told). Dashboards now use the customer page's rule (confirmed payments only, finding F1 fixed). Rep targets count confirmed sales (`FEATURES.confirmedSalesTargets`; off = goods supplied, the old figure). Walk-in sales tab, "Record payment received", confirmed sales by rep chart and table, two new Excel sheets. Old and new figures in the tests; 65 database and 12 screen checks
- [x] 3c+. The agreed flow (migration 0066): orders only inside an open visit; fulfilled = on the way, the rep taps Delivered to make it supplied (debt starts, the Accountant is told); reps record cash only, it stays "With rep" until they tap Remit to accountant, then the Accountant confirms. Rep Today has the Remit button; orders read "On the way" / "Delivered"; sales lines read "Supplied" / "On the way". 25 database and 8 screen checks
- [x] 3d. Tax & filing (migration 0067): tax settings (company TIN/RC, VAT, CIT and development levy, small-company limits, PAYE bands, reliefs, statutory rates; Nigeria Tax Act 2025 defaults, every rate editable by the Accountant or Owner); yearly figures the books don't hold (fixed assets, capital allowances, add-backs, WHT credits); expense tax (input VAT, WHT, allowed or not). Tax & filing page: readiness checklist, filing calendar (NRS, State IRS, PFA, FMBN, NSITF, ITF), income statement and CIT computation, monthly VAT, WHT schedule, PAYE by month and Form H1; one Excel pack (12 sheets). Money desk completed to brief 4.6: confirmed today and this month, pending by customer or rep, exceptions (cash with a rep over a day, waiting over a day, ledger out of balance, paid more than supplied, unmatched transfers), unallocated transfers (record, match, void), bulk confirm in one review step, and a Tax & filing card. The Accountant now reads cost prices. Shortages and daily closes wait for Phase 4's daily close
- [x] 3e. HR and payroll (migration 0067): staff pay (basic, housing, transport, other; rent and other reliefs; TIN, PFA, RSA PIN, NHF number, bank, prefilled from onboarding); **NHF per employee, on by default**; pension per employee; PAYE worked out in the database (same figures on screen); Accountant prepares → submits → Owner approves → marked paid → every employee gets a payslip (PDF) under My payslips; run schedules (register, bank schedule, PAYE, pension, NHF) in Excel; void with a reason, kept on record. Onboarding form asks for TIN, PFA, RSA PIN and NHF number (optional). 88 database and 25 screen checks for 3d/3e
- [x] 3e+. Visit flow complete (migration 0068): Visits is the rep's guided screen (find customer → Check in → Raise order → Cash collected → Check out with outcome and note; live timer; orders raised in the visit); a sticky open-visit bar on every other rep screen; Check in / open visit on the customer page; no location sent. Device and server time on both check-in and check-out; "Cash only" outcome; a visit left open is closed at the end of its day and flagged. Managers see who is in a shop now, durations, orders per visit, flags (under 3 min, left open) and phone-clock drift. Money desk trimmed to four cards (Exceptions and Unallocated behind `FEATURES.deskExceptions` / `deskUnallocated`, off). Sidebar collapse glides. 20 database and 11 screen checks
- [x] 3e++. Sales = confirmed everywhere (migration 0069): `get_sales_report` gains `confirmed` (Accountant-confirmed customer money + confirmed counter takings) and its supplied figures leave out goods still on the way (finding F3 fixed; characterisation updated on purpose: P1 77,000/8 → 50,000/5). Manager/Owner dashboard (confirmed sales, by day, by channel, per rep with supplied beside it), Reports, Sales page (Confirmed sales · Goods supplied · Awaiting confirmation · target on confirmed), team pages, branch targets now count confirmed money; delivered goods read "Supplied". `FEATURES.salesAreConfirmed` (off = the old figures). 19 database and 6 screen checks
- [ ] 3f. Offline mode and sync (service worker + IndexedDB outbox, idempotency keys)
