# Giggles

Sales, stock and cash control for a diaper distribution business. Sales reps visit
customers and raise orders, the storekeeper fulfils them from the warehouse, the
manager confirms the money reps hand in, and the Owner sees the whole business.

Built with TanStack Start, React, TypeScript and Tailwind. The database is PostgreSQL
(currently hosted on Supabase); every write goes through a database function that
checks who is allowed to do it.

## Run it locally

You need Node.js 22 or newer.

```sh
npm install
cp .env.example .env.local   # then fill in the values
set -a; source .env.local; set +a; npm run dev
```

The `set -a; source …` part makes the server code see the values in `.env.local`.

## Demo data

To give every role a realistic "today" before a demo:

```sh
npm run demo:refresh
```

See [scripts/demo-seed/README.md](scripts/demo-seed/README.md) for the demo accounts and
how the data was built.

## Checks

```sh
npx tsc --noEmit         # types
bun test                 # screen logic
npm run db:test:local    # database rules, on an in-memory PostgreSQL
npm run build
```

## Where things are

- `src/lib/features.ts`: module switches. A module that is off is hidden, not deleted.
- `drizzle/migrations/`: the database schema and functions (append-only).
- `docs/`: flows, ledger findings and the phased fine-tuning plan.

This project also syncs with the [Lovable](https://lovable.dev) editor: changes pushed to
`main` on GitHub show up there.
