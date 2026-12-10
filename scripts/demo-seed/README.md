# Demo data

The demo business ("Giggles") has an Owner plus six staff accounts:

| Account | Role |
|---|---|
| akin.manager@giggles.demo | Manager |
| damaris.store@giggles.demo | Storekeeper |
| tunde.rep@giggles.demo, ngozi.rep@giggles.demo, ibrahim.rep@giggles.demo | Sales reps |
| nnaemaka.accounts@giggles.demo | Accountant (Phase 3; add once with `npm run demo:accountant`) |

Every row is created through the app's own database functions, signed in as the right
person, so stock, money and approvals follow the same rules as real use.

## Before a demo: one command

```sh
npm run demo:refresh
```

This adds **today's** activity, so every role opens the app to a realistic day:

- Reps visit customers, raise orders and record customer payments.
- The storekeeper fulfils most of today's orders (some are left waiting) and makes a counter sale.
- One rep hands in cash, left for the Accountant (Nnaemaka) to confirm.
- The Owner tops up products that are running low and sets this month's rep targets if they are missing (copied from last month).

It is safe to run twice: if today already has demo activity it stops. Use
`npm run demo:refresh -- --force` to add another round.

It only adds activity for today. If you skip some days, those days stay empty; run it on
the morning of each demo.

**Needs, in `.env.local`:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` and `DEMO_PASSWORD`. It only acts in the business the
`@giggles.demo` accounts belong to.

## The other scripts (first load only)

These built the original two months of history. You don't need them for a demo.

| Script | What it did |
|---|---|
| `seed.ts` | Products, customers, staff, and daily visits, orders and payments from 21 Oct |
| `fill.ts` | Restocked mid-November and raised the orders the first pass missed |
| `remit.ts` | Pay-ins and the October and November manager remittances |
| `targets.ts` | Set realistic monthly targets |
| `backdate.sql` | Moved the timestamps of the rows above back to their story dates (dates only) |
