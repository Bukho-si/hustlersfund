# Engineering Rules

- Year-end financial mutations use protected database functions and `auth.uid()`; never accept a client-supplied admin identity.
- Fund-wide governance requires main admin roles; loan mutations additionally require the matching loan-type admin role.
- Keep cash loan receipts (`payment_verification`, `admin_record`) separate from non-cash `savings_offset` entries in every report.
- Preserve principal, interest and penalty allocations; unpaid or waived interest is never realised income.
- Pending slot transfers have no financial effect until an atomic, dual-approved database function completes them.
- `deeptask.md` tracks year-end implementation status; `docs/YEAR_END_SETTLEMENT.md` records the business rules.
- Database integration tests run only with `YEAR_END_TEST_DB_ISOLATED=true` and must refuse the app database (`VITE_SUPABASE_URL`); the sandbox holds a live service key, so an unguarded suite writes to production.
- Pending year-end RPC contracts live in `src/lib/yearEndRpc.ts`, derived from Drizzle SQL and using the existing authenticated client; generated types describe deployed schema only, and missing-function errors must never become successful financial results.
- A verified subscription always posts in full to savings; `contribution_obligations` and `advance_credit` only track week coverage and never hold money, so balances reconcile to verified payments.
- Internal SECURITY DEFINER helpers (snapshot, allocation, trigger functions) are revoked from `anon` and `authenticated`; only guarded entry-point functions are callable.
- Legacy season archiving runs in one privileged transaction; its transaction-local flag may only backfill blank payment seasons without changing member or week, while normal payments always require an open week and season enrolment.
- Dependencies stay on the security-fixed majors: `react-router-dom` 7 (still one `BrowserRouter`, no data router), `zod` 4 (read `error.issues`, not `error.errors`) and `@lovable.dev/mcp-js` 3 (tool results must be JSON-typed, no casts).
