# Giggles ERP — main flows (as built, 7 Dec 2026)

Phase 0 map of what the app does today. For each step: who does it, the screen, the
database function (RPC) it calls, and the rows it writes. Every write goes through an RPC;
RPCs also write an audit row (`activities`) and, where noted, a `notifications` row.
Schema source: `drizzle/migrations/` (same functions are mirrored in `supabase/migrations/`
for the pglite tests).

Roles: **Rep** (sales rep), **SK** (storekeeper), **Mgr** (manager), **Owner**.

---

## 1. Customer order → fulfil → confirm delivery → ledger → payment → pay-in → remittance

| # | Who | Screen | RPC | Writes |
|---|---|---|---|---|
| 1 | Rep | Customers → customer → *New order* (`orders/place-order-dialog.tsx`) | `place_customer_order(customer, items, note, key)` | `customer_orders` (status `pending`, code `ORD-n`); one `sales` row per line with status **`pending`**; `inventory_records.quantity_reserved` += qty; `notifications` to the branch SK |
| 2 | SK | Orders (`orders/orders-page.tsx`) → *Fulfil* | `fulfil_customer_order(order)` | each line `sales.status` → **`completed`**, `sale_date` → **today (fulfilment day)**; reservation released; trigger `process_sale_inventory` → `apply_stock` deducts on-hand (first-expiry-first batches) and writes `inventory_movements` (`sale` / `promo`); order → `fulfilled`; notification to the rep |
| 3 | Rep | Orders → *Acknowledge* | `acknowledge_customer_order(order)` | order → `acknowledged`. **Changes no money or stock** — the sale already counted at step 2 |
| — | Rep / SK / Owner | Orders → *Cancel* (only while `pending`) | `cancel_customer_order(order, reason)` | lines → `voided`; reservation released; order → `cancelled` |
| — | Owner | Orders → *Void* (after fulfilment) | `void_customer_order(order, reason)` | lines → `voided`; stock back on hand + batches (`order_void` movements); order → `voided` |
| — | Owner / Mgr | Orders → *Change prices* | `change_order_prices(order, lines, reason)` | rewrites `sales.unit_price` (never above list price); `order_price_changes` row (Owner/Mgr only can read) |
| 4 | — | Customer page → *Ledger* tab (`customers/customer-detail-page.tsx`) | none — computed in the browser by `getCustomerLedger` (`lib/customer-calculations.ts`); rep screens add `get_assigned_customer_ledgers` | **Debits** = completed `sales` lines of the customer grouped by order; **credits** = `customer_payments` with status `confirmed` |
| 5 | Rep | Customer page → *Record payment* | `record_customer_payment(customer, amount, method, ref, date, order, note, key)` | `customer_payments` with status **`confirmed` at once**, `confirmed_by` = the rep |
| 6 | Rep | Payments (`payments/payment-page.tsx`) → *Pay in* | `submit_payment(date, cash, transfer, ref, note, key)` | `payments` (`PAY-n`, status `submitted`); refused above the rep's balance (`rep_collected − rep_paid_in`); notification to the manager |
| 7a | Mgr | Payments → *Confirm* (cash-only pay-in) | `confirm_payment(id)` | `payments.status` → `confirmed` |
| 7b | Mgr then **Owner** | Payments → *Acknowledge* (transfer) → Owner *Confirm* | `acknowledge_payment(id, ref, proof)` → `confirm_payment(id)` | `submitted` → `acknowledged` → `confirmed`. **The Owner confirms rep transfers directly** (see Phase 3 note) |
| 8 | Mgr | Remittance (`remittances/remittance-page.tsx`) | `submit_manager_remittance(period, cash, transfer, ref, note)` | `manager_remittances` (`submitted`): received = branch pay-ins acknowledged/confirmed in the month **+ the manager's own walk-in sales** − expenses − earlier remittances |
| 9 | Owner | Owner remittance (`remittances/owner-remittance-page.tsx`) | `confirm_manager_remittance(id)` / decline | `manager_remittances.status` → `confirmed` |

## 2. Warehouse counter sale (SK)

| # | Who | Screen | RPC | Writes |
|---|---|---|---|---|
| 1 | SK | Customers → *Warehouse sale* (`customers/warehouse-sale-dialog.tsx`) | `record_warehouse_sale(date, customer?, walk-in name/phone, items, key)` | `sales` rows, status `completed`, **`sales_rep_id` = the storekeeper**, list price only, `order_id` = a new group id (no `customer_orders` row); stock deducted + `sale` movements. The customer can be **any customer in the branch, including a rep's assigned customer** |
| 2 | SK | Customer page → *Record payment* | `record_warehouse_payment(customer, amount, method, ref, date, note, key)` | `customer_payments` with status **`submitted`** (not confirmed); notification to the manager |
| 3 | Mgr (cash) / Mgr then **Owner** (transfer) | Payments | `confirm_customer_payment` / `acknowledge_customer_payment` → `confirm_customer_payment` | `submitted` → (`acknowledged`) → `confirmed`. Only then does the customer page count it |

## 3. Stock in → (issue to rep) → rep stock in hand

| # | Who | Screen | RPC | Writes |
|---|---|---|---|---|
| 1a | Owner | Inventory → *Add stock* (`inventory/add-stock-dialog.tsx`) | `add_stock(branch, product, qty, note, batch, expiry, emergency, reason, key)` | applied at once: `approval_requests` (applied), `inventory_records` on-hand +, `stock_batches`, `inventory_movements` (`stock_added`) |
| 1b | SK | same | same | `approval_requests` **pending**; nothing on hand until the manager approves (an *emergency* addition applies at once and is reviewed later) |
| 2 | Mgr | Approvals (`approvals/approvals-page.tsx`) | `approve_requests(ids)` / `reject_request(id, reason)` | applies the addition as in 1a |
| — | Owner / SK (own branch) | Inventory → *Adjust* | `adjust_stock(inventory, counted, reason)` | on-hand set to the count; `adjustment` movement |
| 3 | — | **Issue to rep: retired.** Migration 0048 replaced stock requests with customer orders: the SK fulfils each order straight from warehouse stock (flow 1, step 2). The `stock_requests` table and its `stock_issued` movements stay as read-only history; there is no screen or RPC that issues stock to a rep today, so **reps hold no stock in hand**. |

## 4. Customer visit

| # | Who | Screen | RPC | Writes |
|---|---|---|---|---|
| 1 | Rep | Visits (`visits/visits-page.tsx`, `visits/visit-panel.tsx`) → *Check in* | `check_in_visit(customer, lat, lng, accuracy, client time, key)` | `customer_visits` (check-in time = phone time, never in the future; GPS); only own customers; one open visit at a time |
| 2 | Rep | *Check out* with outcome | `check_out_visit(visit, lat, lng, outcome, note, client time, key)` | check-out time, GPS, outcome `order_taken` / `no_order` / `follow_up`. An "order taken" outcome **does not create an order** — the rep raises it separately (flow 1) |
| 3 | Owner / Mgr | Visits, dashboards | read only | Mgr/Owner see all visits; a rep sees only their own |

---

## Notes for later phases (found while mapping)

- **Brief vs code — rep stock in hand (flow 3).** The brief (A2, Phase 7, Part E) assumes the SK issues stock to reps and reps hold stock. The code retired that in migration 0048. Needs a decision before any phase builds "Stock in your hand" or "Issue to rep".
- **Brief vs code — hand-off chain (Phase 3).** Today the **Owner** confirms rep transfer pay-ins (flow 1, step 7b) and warehouse customer transfers (flow 2, step 3) directly, after the manager acknowledges. The brief says only the manager submits to the Owner.
- **A sale counts at fulfilment, not at the rep's confirmation** (flow 1, steps 2–3). The brief's Phase 4 definition says "once delivered and confirmed". See `docs/LEDGER_FINDINGS.md` (F3).
- **Two Supabase browser clients:** `src/lib/supabase.ts` (26 importers, storage key `friscontech-public`) and `src/integrations/supabase/client.ts` (Lovable-generated, 4 importers). Relevant to Phase 1's storage-key rename and the later move to plain PostgreSQL.
