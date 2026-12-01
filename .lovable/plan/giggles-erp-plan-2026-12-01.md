# Giggles ERP plan

Status note: steps 1–4 have already been built (see "Status"). Steps 5–6 are not started.

## 1. Feature switches (nothing deleted)
One switch per module, all off by default: Supervisor, Staff onboarding (guarantor forms, ID uploads), Stock exchanges, Promo goods, Multi-branch, Original reports screen. Off hides the module from menus, dashboards, buttons and role pickers, and its pages show "not found". Code and data stay; turning a switch on brings the module back.

## 2. Storekeeper replaces Supervisor
- Storekeeper can create and edit customers, record a sale from warehouse stock, and record customer payments.
- Storekeeper payments go into the existing chain: manager confirms, then manager remits to owner.
- Reps keep creating customers, placing orders and recording payments.
- New team members: "Invite team member" (name, email, phone, role) sends an email to set a password. Owner can invite managers, storekeepers and reps; managers can invite storekeepers and reps. Pending invites can be revoked.

## 3. Customer channel
Required "Modern trade" / "General trade" choice on customer create and edit; shown as a badge and usable as a filter on the customer list.

## 4. Rep visits
On a customer's page the rep taps Check in (time + location) and Check out (outcome: order taken / no order / follow-up, optional note). A Visits page shows, per day, a count per rep and a timeline with times. Reps see only their own.

## 5. Product categories
Newborn, Small, Medium, Large, XL, Pants, Wipes — picked from a list on the product form.

## 6. Reports (exactly two)
- Sales: total, by day, by channel, by person (rep or storekeeper).
- Products: units and value sold, stock in, stock out, current stock.
- Both filter by date range, product, category and channel.

## 7. Redesign (next)
Giggles ERP name everywhere; warm coral main colour, mint/teal second, sunny yellow highlight, cream background, warm charcoal text; Nunito; rounder cards and soft shadows; top menu bar on desktop; bottom tabs for reps and storekeepers on phones; "today" dashboards per role (rep: visits, sales, stock, cash to remit; storekeeper: sales, payments, stock; manager: sales by channel, rep leaderboard, approvals; owner: revenue trend, channel split, stock value, cash position). Money as ₦ with thousands separators.

## 8. Later: offline mode
Every new save carries a one-time key so a retried or queued save never doubles up.

## Build order
1. Switches → 2. invites and storekeeper permissions → 3. channel, visits, categories, reports → 4. redesign and dashboards → 5. signed-in check of each role → later offline mode.

## Risks
- Sign-up now has a second path (invites); a bug there could block new staff — covered by database tests.
- Old products with categories outside the new list keep working but must be re-categorised when edited.
- Switches only hide screens; the database rules still decide who can do what.

## Status
- Done: switches, invites, storekeeper sale/payment, channel, visits, categories, both reports, database tests (841 passing earlier), typecheck clean.
- Not checked: the signed-in screens in the browser.
- Not started: redesign (step 7) and role dashboards.

## Technical details
- Switches: `src/lib/features.ts`. Database changes in new files 0054–0058 only; no existing migration edited; all writes via RPCs with `p_idempotency_key`.
- Invite email sent by a server function with the admin client after `create_team_invite` checks the caller's role; signup trigger reads role from `team_invites`.
