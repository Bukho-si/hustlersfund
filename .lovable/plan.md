# Officer Console makeover — build brief for DeepSeek

## What you are approving

The look in the concept screenshot: a navy side menu on computers, a short bottom bar on phones, and a "Today" screen that shows officers what needs attention first.

On approval I save this brief to `docs/ADMIN_UX_MAKEOVER_BUILD_BRIEF.md`, update `roadmap.md` and `deeptask.md`, and commit so DeepSeek can pull it. DeepSeek builds the screens one milestone at a time; I review each push in the preview before the next starts. No screen, member record or money rule changes in this step.

## Ground rules for every milestone

- Screens only. No database migration, no change to a payment, loan, season or settlement function. Any push that contains a file under `drizzle/migrations` or `supabase/migrations` is rejected, because waiting database changes go live with the next database update.
- Permissions stay exactly as they are. The new menu shows a subset of what a role can already open; it never grants a new screen.
- Member screens (Home, Wallet, Pay, Loans, More) must look and behave the same afterwards.
- Every existing officer link keeps working. Old addresses are redirected only after their replacement passes review.
- No new money totals on Today. Counts and existing figures only.
- Nothing is submitted, verified, settled, enrolled or paid on real members during checks.
- Font stays as installed (IBM Plex Sans). A permanent brand font change is a separate owner decision.

## The new menu

| Group | What lives there (existing screens) | Who sees it |
|---|---|---|
| Today | New landing screen | Every officer |
| Payments | Verify payments, verified list | Main officers |
| Members | Member list, exits, slot transfers | Main officers |
| Loans | Petrol loans, personal loans, loan overview, loan reports | Main officers; loan officers see only their loan type |
| Claims | Accident, funeral, loss-of-member, loss-of-beneficiary and general emergency events, payments, reports | Main officers and claims officers for their own area |
| Season | Seasons, weekly cycles, profit preview (preview only) | Main officers |
| Books | Ledger, bank reconciliation, financial reports | Main officers |
| Settings | Settings, contribution amounts, roles, data checks | Main officers |

An officer holding several roles sees every group any of those roles allows. Phones show four destinations plus **More**, chosen from the groups that officer has (main officers: Today, Payments, Members, Loans, More).

## Milestone 1 — Console frame and Today

```text
Computer (1024px and wider)                 Phone
+-----------+---------------------------+   +----------------------+
| H Hustlers| Today        bell  theme  |   | Today    bell  theme |
|           |---------------------------|   |----------------------|
| Today     | 2027 Season · starts 1 Feb|   | Season line          |
| Payments 4| Needs attention           |   | Needs attention      |
| Members   |  > 4 payments to verify   |   |  > 4 payments        |
| Loans   2 |  > 2 loan applications    |   |  > 2 applications    |
| Claims    |  > 1 member awaiting      |   |  > 1 awaiting        |
| Season    | Recent activity (short)   |   | Recent activity      |
| Books     |                           |   |----------------------|
| Settings  |                           |   | Today Pay Mem Loan ⋯ |
+-----------+---------------------------+   +----------------------+
```

1. One menu list that every officer screen reads, built from the existing role rules.
2. A console frame used only on `/admin` screens: side menu on computers with a wide working area (up to about 1200px), bottom bar plus More sheet on phones, one header, no double menus.
3. Today screen:
   - A single season line that says "current week" only when today falls inside an open week; otherwise "starts <date>" or "no open week".
   - "Needs attention" rows, each a count with one tap through to the matching list: payments awaiting verification, loan applications awaiting a decision (only loan types the officer may handle), members awaiting approval, claims payments awaiting verification (only the officer's areas).
   - A short recent-activity list from the existing audit history for main officers.
   - Clear loading, error and "all caught up" states. No charts.
4. Officers land on Today after sign-in. The seven old dashboards stay reachable at their addresses until Today is accepted for each role.
5. Fix the "Access denied" gaps: the nine officer addresses with no permission entry get one that matches who can already use them; loss-of-member and loss-of-beneficiary screens are limited to main officers until the committee names an owner.

Acceptance: phone (390px) and computer (1280px), light and dark; main officer, each single specialist role, and one combined role show the right menu; a blocked address shows Access denied inside the new frame; member screens unchanged; all tests pass.

## Milestone 2 — Payments and Members

- Payments: two tabs (To verify, Verified), search by member, oldest first. Each row opens one panel showing proof, the payment lines (weekly, joining fee, loan repayment, emergency) and the Verify / Reject / History actions that exist today. Computers use a compact table; phones use tappable rows.
- Members: one searchable list with status filters and the existing bulk actions, then a member page gathering that member's payments, loans, season, statement, exit and slot-transfer actions (existing dialogs re-homed, not rewritten).
- Acceptance: amounts and statuses match the old screens side by side; proof that fails to load shows a message; required reasons and action buttons reachable on phones.

## Milestone 3 — Loans and Season

- Loans: one workspace with a loan-type switch (only permitted types) and Applications / Active / History views, keeping the current boards and protected actions. Principal, interest, penalties and savings offsets shown separately.
- Season: Seasons and weekly cycles restyled; exits and slot transfers show real approval states; profit preview stays preview-only; the 2026 archive stays closed.
- Acceptance: a loan officer cannot see or act on the other loan type; no balance is recalculated by the screen.

## Milestone 4 — Books, Claims, Settings and cleanup

- Books: ledger, bank reconciliation and reports in one consistent layout with existing date filters, exports and shareable links. Charts live here. Statement import stays visibly "not available yet".
- Claims: the existing event, payment and report screens grouped under one heading with a type switch.
- Settings: configuration and data tools together; high-impact tools clearly marked.
- Remove the old duplicate dashboards and redirect their addresses only after sign-off.

## What DeepSeek sends back with each push

- One commit range per milestone, with the list of new and changed files.
- Test result (`bun run test --maxWorkers=2`, isolated-database suites left off) and a clean typecheck.
- Phone and computer screenshots, light and dark.
- A note of anything skipped or unsure.

## What I check before accepting a milestone

- The push contains no database files and no change to money-handling code.
- Menu and Today counts for each role in the preview, signed in as an officer, without performing any action.
- Old links, Access denied, member screens, and the test suite.

## Technical details (for DeepSeek)

Current state confirmed in the code:
- `src/components/layout/AppLayout.tsx` wraps member and admin pages in one `max-w-[720px]` column; access check uses `ROUTE_MODULE_MAP[location.pathname]` and skips unmapped paths.
- `src/components/layout/MobileNav.tsx` `getAdminNavItems` returns nine items for main admins and the first matching branch for specialists, so combined roles lose tools.
- `src/App.tsx` has 42 `/admin` routes; `src/lib/roles.ts` has no map entry for `/admin/loan-management`, `/admin/migration-validation`, `/admin/emergency-event/:eventId` and the six `loss-of-member-*` / `loss-of-beneficiary-*` routes. `canAccessRoute` returns false for unmapped routes while `AppLayout` lets them through.
- Sidebar colour tokens (`--sidebar-*`) already exist in `src/index.css`; `--hero` is the navy token. `src/components/ui/sidebar.tsx` availability to be confirmed before use.

Files to add in Milestone 1:
- `src/lib/adminNavigation.ts` — groups, items, required `AdminModule`, icon, optional badge key; `getAdminNav(roles)` returns the union across roles; `matchAdminRoute(pathname)` resolves parameterised paths.
- `src/components/admin-shell/AdminShell.tsx`, `AdminSidebar.tsx`, `AdminBottomNav.tsx`, `AdminPageHeader.tsx`.
- `src/hooks/useAdminQueues.ts` — TanStack Query count queries (`select('id', { count: 'exact', head: true })`) on `payments` (`status in ('submitted','pending_verification')`), pending loans per permitted type, pending `member_profiles`; each gated by `canAccessModule`. Confirm exact table and status names against the existing boards before writing queries.
- `src/pages/admin/AdminToday.tsx`, route `/admin/today`; `getDashboardRoute` returns it for any admin role.
- Tests: `src/test/admin-navigation.test.ts` (each role, combined roles, no item without its module, unmapped routes denied), `src/test/admin-today.test.tsx` (rows hidden without permission, empty and error states).

Rules:
- `AppLayout` keeps its props; when `requireAdmin` is true it renders `AdminShell` instead of the member frame, so the 42 pages need no edit in Milestone 1. Inside the shell, pages keep their own content width until restyled.
- Still one `BrowserRouter`, `react-router-dom` 7, no data router. Filters in URL search params (`useSearchParams`) so Today rows deep-link, e.g. `/admin/verify?status=pending`.
- Semantic tokens only; no raw colours in components. Two radii (`rounded-lg` controls, `rounded-2xl` surfaces). Admin-only styles scoped under the shell so member screens are untouched.
- Do not edit `src/integrations/supabase/*`, `src/lib/yearEndRpc.ts` contracts, or any RPC call signature.
- `e2e/settle-via-savings.spec.ts` must not be run against the app.

## Separate work, not part of this makeover

Savings-settlement verification on isolated data, proof-of-payment file types, bank statement import, recovery committee screens, production profit payout, and the move needed for a Play Store / App Store app.
