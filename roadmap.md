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
- [ ] Decisions needed before Phase 1/4/7: rep stock in hand (retired in 0048), hand-off chain (Owner confirms transfers today), sale moment, counter sales to rep customers
