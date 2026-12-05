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
- [ ] Secure real-account demo switcher and switching/security verification — awaiting approval for a database-backed rate limiter (no built-in limiter).
- [ ] Planned visit denominator — existing visits data records check-ins only; no plan count is available.

## Current request — disappearing sidebar
- [x] Restore the shared shell on Visits and Giggles Reports without changing data or permissions.
- [x] Verify all visible manager/rep/storekeeper modules, sidebar collapse and report tabs on desktop, plus mobile navigation; no browser errors and 12 focused tests passed.
