# Giggles permission matrix

Who may do what, by role and module. The database decides (RLS policies and the
`SECURITY DEFINER` functions); the screens only hide what a role cannot do, so no
role sees a button that would fail. Module switches (`src/lib/features.ts`) hide a
module for everyone but never grant anything.

Current as of **Phase 3b** (migration `0063_accountant_role_money_chain`; 3b added screens only). Brief: Part A2
of `docs/FINETUNE_BRIEF.md`.

Key: **V** view · **C** create · **E** edit · **X** void / cancel · **A** approve / confirm · **S** submit / hand in · — none.
"Own" = only their own rows; "branch" = their branch; "all" = the whole business.

## The two chains

- **Money chain:** cash goes rep or storekeeper → **Accountant**. Only the **Accountant
  or the Owner** confirms, declines or voids money, cash or transfer. Managers,
  storekeepers and reps are refused (`42501`). There is no manager acknowledge step any
  more; money waiting notifies the Accountant, or the Owner when the business has no
  active Accountant.
- **Work chain:** rep and storekeeper → manager → Owner. Stock requests and other
  operational submissions go to the manager; the Accountant is never asked.

## Matrix

| Module | Owner | Accountant | Manager | Storekeeper | Sales rep |
|---|---|---|---|---|---|
| Dashboard | V all (lands on the Manager dashboard while `ownerDashboard` is off) | V Money desk: queue, debt by age, cash with reps, Excel export | V branch | V branch | V own |
| Sales | V C E X all | V all | V C branch (walk-ins) | C counter (warehouse) sales, branch | V own; **cannot create, edit or void a sale** |
| Orders | V all; E prices | V all, with list prices | V branch; E prices | V branch; fulfil | V C own; acknowledge delivery |
| Customers and ledgers | V all; E credit limit | V all | V branch | V C E branch | V C E own |
| Visits | V all | — | V branch | — | V C own |
| Inventory, products, stock movements | V C E all | V all | V branch; A stock requests | V C (requests) branch | V availability only |
| **Customer payments (Payments tab)** | V all; **A X**; export | V all; **A X**; export | V branch; export | — | — |
| **Pay-ins / hand-ins (rep → Accountant)** | V all; **A X** | V all; **A X** | V branch (read only) | — | V **S** own |
| **Warehouse payments (storekeeper)** | V all; **A X** | V all; **A X** | V branch (read only) | V **S** branch | — |
| Customer payments (rep) | V all; **A X** | V all; **A X** | V branch | V branch | V C own (waits for the Accountant); V payments on own customers |
| **Walk-in sales takings (3c)** | V all; **A** (confirm or decline) | V all; **A** (confirm or decline) | V branch; C (waits for the Accountant) | V branch; C counter sales (wait for the Accountant) | — |
| **Money received in the company account (3c)** | V; **C** (confirmed on recording) | V; **C** (confirmed on recording) | V branch | — | V on own customers |
| Manager remittances (switched off) | V A (clears any left open) | V (read only) | — while off | — | — |
| Payouts (Owner remittances) | V C E | V (read only, database) | — | — | — |
| Expenses | V C X all | V (database; screen in 3b) | V C X branch | — | — |
| Targets | V C E all | — | V branch (dashboard) | — | V own (dashboard) |
| Team and onboarding | V C E; **only role that invites or makes an Accountant**; confirms every new account | — | V branch; invites reps and storekeepers (Owner confirms) | — | — |
| Approvals | V A all | — | V A branch | V own requests | — |
| Reports | V all | V all | V branch | — | — (own performance on dashboard) |
| Audit log | V all | V own | V branch | V own | V own |
| Settings | V E business | V business details | V business details | V own preferences | V own preferences |
| **Unallocated transfers (3d)** | V; **C**, match, void (reason) | V; **C**, match, void (reason) | — | — | — |
| **Bulk confirm (3d)** | **A** several at once, all or nothing | **A** several at once, all or nothing | — | — | — |
| **Tax settings and the yearly tax pack (3d)** | V E | V E | — | — | — |
| **Expense tax (VAT, WHT, allowed) (3d)** | V E | V E | — | — | — |
| **Product cost prices** | V | V (cost of sales, from 3d) | — | — | — |
| **Staff pay (3e)** | V E all | V E all | — (own only, under My payslips) | own only | own only |
| **Payroll runs (3e)** | V C; **A (approve)**; mark paid; void any (paid: Owner only) | V C, submit, mark paid after approval, void unpaid | — | — | — |
| **Payslips (3e)** | V all | V all | V own, once paid | V own, once paid | V own, once paid |
| Exchanges, branches, promo, supervisor | switched off | — | switched off | switched off | switched off |

## The Accountant

- **Reads** the whole business, read only: payments, customer payments, remittances,
  payouts, expenses, customers, orders (with list prices), sales, stock and movements,
  products, branches, price changes and the business record. Never another business.
- **Writes** only money decisions: `confirm_*`, `decline_*` (with a reason) and `void_*`
  (with a reason) for pay-ins and customer payments; `confirm_walk_in_sale` and
  `decline_walk_in_sale` for walk-in takings; and `record_received_payment` for money
  that reached the company account (Phase 3c). No direct inserts, updates or deletes;
  no stock, customer, sale or staff changes.
- **Phase 3d/3e (migration 0067)** adds the books: tax settings (`save_tax_settings`),
  yearly tax figures (`save_tax_year_inputs`), expense tax (`classify_expense_tax`),
  unallocated transfers (`record_`, `match_`, `void_unallocated_transfer`), bulk confirm
  (`confirm_money_batch`, which calls the single confirm functions so their checks
  apply), staff pay (`save_employee_pay`) and payroll (`prepare_`, `submit_`,
  `mark_payroll_paid`, `void_payroll_run`). Only the **Owner approves payroll**
  (`approve_payroll_run`) and only the Owner voids a paid run. Salaries are not written
  to the audit log. Managers never see pay. Each employee reads their own pay record and
  their own payslips once the run is paid. The Accountant may read product cost prices
  (`get_product_costs`) for cost of sales; managers, storekeepers and reps still cannot.
- **Made only by the Owner:** `create_team_invite`, `approve_onboarding` and
  `update_team_member` refuse the role from anyone else.
- Has a home branch (the database needs one for every staff member) but reads the
  whole business, as the Owner does; reports are business-wide.
- Built for the later Owner and Accountant portal (brief A2b): nothing new assumes one
  user belongs to one business beyond the existing `get_user_tenant_id()`.

## Tests

- Database: `supabase/tests/pglite/phase3.test.cjs` (money chain, who may make an
  Accountant, reads and scope, no direct writes, work chain), run by
  `npm run db:test:local`; older suites updated to the new money rule.
- Screens: `tests/phase3-accountant.test.ts` (buttons and validators match the database
  rules), run by `bun test`.
