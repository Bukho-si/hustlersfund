# Hustlers Fund

A stokvel management app for South African Uber drivers. It tracks weekly
savings contributions, petrol and personal loans, emergency (bereavement /
accident) collections, and — at season end — settlement, bank reconciliation,
and profit distribution.

> **⚠️ Safety.** Never test Rule A, Rule B, slot transfers, or payouts against
> real members. Use an isolated/staging database with purpose-created test
> records. Financial mutations must run through protected database functions,
> never as ad-hoc browser updates. Do not reactivate monthly compounding
> interest, and keep the Emergency module parked until the committee decides.

## Current functionality

- Weekly subscription savings with flexible (editable) deposit amounts.
- Petrol and personal loan boards with a multi-admin workflow.
- Itemised personal-loan interest and repayment schedules.
- Year-end settlement:
  - **Rule A** — savings-offset settlement (`settle_loan_from_savings`).
  - **Rule B** — bad-debt write-off and member exit (`write_off_loan`).
  - Committee penalties with mandatory reasons (`apply_loan_penalty`).
  - Slot relinquishment and pending slot transfers.
  - Bank-charge recording and verified-deposit reconciliation.
  - Per-pot financial metrics (savings vs petrol vs personal loans).

## Tech stack

- Vite + React 18 + TypeScript
- shadcn/ui + Tailwind CSS
- Supabase (Postgres, Auth, RLS, Realtime, Edge Functions, Storage)
- Drizzle ORM for database migrations
- TanStack Query
- Vitest for tests

## Local setup

1. Install a runtime: Node.js 18+ (or Bun).
2. Install dependencies:

   ```sh
   npm install        # or: bun install
   ```

3. Set environment variables. Copy the `.env` example values into `.env`:

   ```sh
   VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
   VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
   ```

4. Start the dev server:

   ```sh
   npm run dev
   ```

### Environment variables

| Variable | Used for | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase REST/Realtime endpoint | Required |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser Supabase client | Required; safe to ship to the client |
| `VITE_SUPABASE_PROJECT_ID` | Supabase project reference | Optional |
| `LOVABLE_DB_MIGRATION_URL` | Drizzle migration target (Lovable pipeline) | Server-side only |
| `SUPABASE_SERVICE_ROLE_KEY` | **Integration tests only** | Never expose to the browser |

## Commands

```sh
npm run dev          # start the Vite dev server
npm run build        # production build
npm run preview      # preview the production build
npm run lint         # eslint
npm run test         # vitest (unit tests; DB integration tests skip without a service key)
npm run test:watch   # vitest in watch mode
npx tsc --noEmit -p tsconfig.app.json   # TypeScript typecheck
```

## Architecture

```
src/
  components/        # UI components (shadcn/ui wrappers + feature components)
  hooks/             # data + state hooks (TanStack Query)
  lib/               # pure helpers (currency, roles, personal-loan schedule)
  pages/             # route pages (member + admin)
  integrations/supabase/  # generated types + Supabase client
  test/              # unit + integration tests
supabase/
  functions/         # Deno Edge Functions (create-member, apply_monthly_interest, mcp…)
  migrations/        # legacy Supabase CLI migrations (historical; see below)
drizzle/
  schema.ts          # Drizzle schema (auto-generated, do not edit)
  migrations/        # ACTIVE migration source of truth (see below)
docs/
  YEAR_END_SETTLEMENT.md   # business rules (authoritative)
deeptask.md          # implementation status + acceptance criteria (authoritative)
AGENTS.md            # engineering rules
```

## Database migrations

**Drizzle is the active migration source of truth.** Migrations live in
`drizzle/migrations/` and are tracked by `drizzle/migrations/meta/_journal.json`.

- The safe year-end settlement migrations are
  `0003_activate_safe_year_end_settlement.sql` and
  `0004_tighten_year_end_role_access.sql`.
- Lovable applies these automatically using `LOVABLE_DB_MIGRATION_URL`
  (see `drizzle.config.ts`). To apply manually:

  ```sh
  npx drizzle-kit migrate
  ```

- **Do not** run the legacy files under `supabase/migrations/` manually — they
  predate the safe settlement migration and are not authoritative. The older
  Phase-1 settlement SQL was removed to avoid overriding the safe function
  definitions.

## Documentation

- [`deeptask.md`](./deeptask.md) — ordered implementation and verification handover.
- [`docs/YEAR_END_SETTLEMENT.md`](./docs/YEAR_END_SETTLEMENT.md) — the confirmed business rules.
- [`AGENTS.md`](./AGENTS.md) — engineering rules for financial changes.

## Testing financial workflows

The year-end financial behaviour is covered by integration tests in
`src/test/` that run against an **isolated** database. They require
`YEAR_END_TEST_DB_ISOLATED=true`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
to be set; otherwise they are skipped. They also refuse to run when
`SUPABASE_URL` is the app's own database (`VITE_SUPABASE_URL`).

Never point these tests at a production database.
