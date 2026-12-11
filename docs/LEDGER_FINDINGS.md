# Customer ledger vs sales — Phase 0 findings

**Question (from Caleb):** what a rep records in a customer's ledger does not automatically
add up to sales. Why?

**Short answer:** nothing a rep records goes into a ledger *without* a sales row: every ledger
debit is a completed `sales` line, so no supply is missing from sales totals and nothing is
counted twice. The mismatch people see comes from **five rule differences** about *when* a
supply counts, *whose* sales it is, and *which payments* count. The two that produce
different numbers on screen today are **F1** (two balance rules) and **F2** (counter sales to
a rep's customer). Details, real examples and a proposed fix are below. **Nothing was
changed in this phase.**

Data: demo data loaded 7 Dec 2026 (21 Oct → 7 Dec; 29 customers, 329 orders, 1,004
completed sale lines, 260 customer payments). Every behaviour below is locked in by
`supabase/tests/pglite/characterisation.test.cjs` and `tests/characterisation.test.ts`, so
the Phase 4 fix will have to change those expectations on purpose.

## 1. What a rep can put on a customer's account

| Rep action | RPC | Creates a `sales` row? | On the customer's ledger? |
|---|---|---|---|
| Raise an order | `place_customer_order` | Yes, one per line, status **`pending`** | **No**, not until the storekeeper fulfils it |
| (Storekeeper fulfils it) | `fulfil_customer_order` | Lines become **`completed`**, dated the fulfilment day | **Yes**, as a debit |
| Acknowledge (confirm delivery) | `acknowledge_customer_order` | No change | No change |
| Record a payment | `record_customer_payment` | No | **Yes**, a credit, confirmed at once |

A rep cannot add any other ledger entry: there is no manual debit, credit note or adjustment.
Other people who change a customer's account:
- **Storekeeper counter sale** (`record_warehouse_sale`): a debit.
- **Storekeeper payment** (`record_warehouse_payment`): a credit, but only once confirmed.
- **Owner/manager price change** (`change_order_prices`): changes a debit.
- **Cancel/void**: removes a debit.

The ledger itself is not stored. The customer page computes it in the browser
(`getCustomerLedger` in `src/lib/customer-calculations.ts`):
- **Debits** are the customer's completed `sales` lines, grouped by order.
- **Credits** are the customer's `customer_payments` with status `confirmed`.

## 2. Findings

### F1 — Two different rules for "what the customer owes" *(fixed in Phase 3c)*
> Phase 3c: `customerBalances` now counts confirmed payments only, the same rule as the
> customer page. In the test story both say **₦57,000**.

- **Customer page and customer list** (`getCustomerSummary`): debits − **confirmed** payments.
- **Manager, owner and storekeeper dashboards** (`customerBalances` in `src/lib/dashboard-metrics.ts`): debits − payments **not declined**, so payments still waiting for approval count too.

Rep payments are confirmed at once, so the two rules agree for rep customers. They disagree
whenever a **storekeeper-recorded payment** (always `submitted` first) is waiting for the
manager/Owner.

Real examples, 7 Dec:
| Customer | Debits | Confirmed paid | Customer page says owes | Waiting transfer | Dashboard says owes |
|---|---|---|---|---|---|
| Spar Lekki | ₦7,933,000 | ₦0 | **₦7,933,000** | ₦3,578,000 | **₦4,355,000** |
| Justrite Lekki | ₦5,029,500 | ₦0 | **₦5,029,500** | ₦5,030,000 | **₦0** (₦500 in credit) |

In the test story, the customer page says **₦57,000** owed and the dashboard says **₦52,000**.

### F2 — Counter sales to a rep's customer are not the rep's sales *(allowed today)*
`record_warehouse_sale` accepts **any customer in the branch**, including a rep's assigned
customer. The sale is recorded with `sales_rep_id` = the **storekeeper**.

So the rep sees the debit on their customer's ledger, and the customer's debt goes up. But
the sale counts in the storekeeper's sales, not the rep's sales, dashboard, target or "by
person" report.

In the test story:
- The customer's debits are ₦107,000.
- The rep's sales are ₦102,000.
- The storekeeper's sales are ₦5,000.

In the demo data, all ₦23,912,500 of counter sales went to unassigned big-store customers,
so it hasn't shown yet, but nothing stops it.

The ledger also lists a counter sale as "Order …", although no order exists. The group id
comes from `record_warehouse_sale`, not from `customer_orders`.

### F3 — A supply counts at fulfilment, before the rep confirms delivery *(by design today; differs from the brief)*
- Lines become sales when the **storekeeper fulfils**, and are dated **the fulfilment day**.
- The rep's *Acknowledge* changes nothing.
- An order raised on 30 Nov and fulfilled on 2 Dec counts in **December**, for both targets and reports.

In the demo data, **16 orders worth ₦5,110,900** are fulfilled but not yet acknowledged, and
already count in sales and on ledgers. For example:
- ORD-328, Tunde → Alhaja Ronke Ventures, ₦412,200
- ORD-327, Tunde → Mama Kemi Baby Store, ₦224,000

The brief's Phase 4 definition ("once delivered **and confirmed**") would move these.

### F4 — Pending orders are on no ledger and no total *(by design)*
- While an order waits for the storekeeper, its lines are `pending`.
- Its stock is reserved, but it shows in no sales total and on no ledger.
- The rep sees it only under Orders.

A rep who raised an order and then looks at the customer's balance sees no change. This is
the most likely everyday source of "what I recorded doesn't add up".

### F5 — "Total sales" in the pay-in and remittance maths means walk-ins only *(legacy rule)*
`app_private.rep_total_sales` (SQL) and `getRepTotalSales` (TS) count only sales **without a
customer**. That's correct for what they're used for today: the manager's own walk-in
takings in `submit_manager_remittance` and `remittance-calculations.ts`. But the name says
"total sales", and for a rep it returns **₦0** even after ₦102,000 of customer orders (test
story). No rep screen shows it as "sales" today. It's a trap for future work.

### Checked and fine
- **Double counting:** none. A ledger debit and a sales total come from the same `sales` row. Voided and cancelled lines are left out of both. Promo lines are ₦0 on the ledger and left out of the reports.
- **Missing supplies:** none. Every completed customer line appears in the sales totals (`filterSales`), in `get_sales_report` / `get_product_report`, and on the customer's ledger.
- **Rep sales on the dashboard vs the report:** same rule. The `saleValue` and `saleTotal` maths matches `get_sales_report` when there are no returns. Exchanges are switched off. With returns *and* a discount, the TS rule prorates the discount and the SQL rule doesn't. That's a small difference to fix if exchanges come back.
- **Rep cash:** the rep screen (`getRepBalance`, rep-confirmed collections only) and the manager dashboard (`repToRemit`, all collections not declined) agree for reps today: ₦30,000 in the test story. They would disagree for a payment confirmed under the older Owner-confirmation flow.

### F6 — Stock movements are dated in UTC, sales in Lagos time *(found by the Phase 0 tests)*
`get_product_report` filters stock movements with `created_at::DATE`, which uses the
database's UTC clock. Sales use the business day in Lagos (`app_private.today`). Between
midnight and 1am Lagos time, stock moved "today" is reported under yesterday. The
characterisation checks "P1 stock in / stock out" fail if run in that hour. Fix planned
for Phase 5 (inventory records); it changes no money figures.

## 3. Proposed fix (for Phase 4, after Caleb approves)

1. **One balance rule, in one place:**
   - Use a single function for "customer owes", used by every screen, plus an SQL twin for the reconciliation check.
   - Recommended rule: debits − **confirmed** payments.
   - Show waiting payments separately ("₦3.6M waiting for approval") rather than silently subtracting them.
   - This fixes **F1**.
2. **Decide who gets credit for counter sales to a rep's customer:** *(needs your decision)*
   - **(a)** Keep the storekeeper as seller, but show these lines on the rep's customer page as "Sold at warehouse". Leave them out of the rep's target.
   - **(b)** Credit the assigned rep. This would change targets, so it's out of scope until the accountant's targets work.
   - **(c)** Only allow counter sales to warehouse (unassigned) customers.
   - Recommendation: **(a)** now, with a label on the ledger row instead of "Order …". This fixes **F2** without changing any figure.
3. **When a supply counts** *(needs your decision)*: the brief says "delivered **and confirmed**", but today it's fulfilment. Changing it moves money between days and months, and changes targets. Two options:
   - Keep fulfilment as the sale moment, and show "Awaiting your confirmation" on the rep's screens.
   - Move it to acknowledgement in a migration, with a decision about historic rows. That needs your approval under B4.
   - Recommendation: keep fulfilment, and add the label. This addresses **F3** without changing figures.
4. **Show pending orders on the customer page:** an "Ordered, not yet supplied" line under the balance, not counted in it. This fixes **F4**.
5. **Rename the walk-in helpers:** `rep_total_sales` → `walk_in_sales` in a new migration plus the TS function, and add a test. This fixes **F5**. It's a pure rename, so no figures change.
6. **Reconciliation RPC and manager warning** (brief Phase 4, item 4): built on rule 1.
