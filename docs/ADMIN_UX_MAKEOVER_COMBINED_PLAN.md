# Admin makeover — repository review and way forward

Date: 1 January 2027
Status: Proposed delivery plan for core-developer consideration; not implementation approval.
Reviewed repository baseline: `1ac29b4`.

## 1. What the developers left

The working tree was clean at review. The two latest commits are documentation, not a console implementation:

- `6d34c9a`: added the “Pending for Lovable” handover to `deeptask.md`.
- `1ac29b4`: added `docs/ADMIN_UX_MAKEOVER_PLAN.md`.

There are two supplied written makeover plans: the repository plan above and the uploaded “Admin & Officers UI/UX Makeover — Plan for Core-Dev Review”. Only the first was in the repository at review. This combined proposal preserves their useful ideas and resolves contradictions through explicit recommendations, not assumed approvals.

Earlier work includes phone-layout improvements to loan boards, larger text, labelled icon buttons, scrollable dialogs, and dependency updates. Those improvements are not the complete makeover.

## 2. What the current code confirms

| Area | Evidence | Consequence |
|---|---|---|
| Shared layout | `AppLayout.tsx` limits admin and member content to 720px | Desktop officers still use a narrow phone-style screen |
| Navigation | `MobileNav.tsx` gives main admins nine horizontally scrolling items | Important tools are off-screen or outside the main menu |
| Combined roles | Specialist navigation returns the first matching role branch | An officer with several roles does not get all their tools in the menu |
| Page structure | `App.tsx` declares 42 admin routes; seven dashboard files exist | Several overlapping homes for the same work |
| Client route checks | Nine admin routes lack entries in `ROUTE_MODULE_MAP`; `AppLayout` checks only mapped paths | Navigation and access-denied behaviour are incomplete; this is not evidence of a server permission bypass |
| Overview | `SuperAdminDashboard.tsx` repeats outstanding-loan figures and mixes charts, totals and quick actions | No clear priority for the next task |
| Season context | Dashboard selects the latest open week, not the week containing today | A future week can be presented as current; the new view must distinguish upcoming from current |
| New console | No `AdminShell`, `AdminToday`, `adminNavigation`, `AdminPayments` or `AdminMemberDetail` implementation found | Foundation and flagship screens remain to be built |
| Bank reconciliation | CSV picker is disabled and labelled as a later phase | Do not present statement import or automatic matching as available |
| Profit preview | Existing page explicitly says preview only, nothing paid | Preserve that message; do not add a payout action in this makeover |

The nine unmapped routes are the six loss-of-member/loss-of-beneficiary event/payment/report routes, `/admin/loan-management`, `/admin/migration-validation`, and `/admin/emergency-event/:eventId`.

## 3. Combined design recommendation

Use the repository plan's visual consistency and the uploaded plan's role-aware shell, route inventory, capability honesty and phased delivery.

- Calm navy and gold financial identity; one dominant action per task view.
- A dedicated officer layout: desktop sidebar, wider working area, phone navigation with no more than four destinations plus More.
- Start with **Today, Payments, Members, Loans, Books, Season, Settings**. Claims remains a parked area, not a promise of a new active workflow.
- Today is a prioritised work list, not another financial report.
- Compact tables on desktop; easy-to-tap lists on phones. Avoid putting every value in a separate card.
- Reuse existing controls and feature actions. Apply admin-only visual tokens so member screens remain unchanged.
- Keep the current installed font during the pilot. IBM Plex Sans appears in the developers' proposals, while saved brand guidance specifies Plus Jakarta Sans; a permanent brand change needs the owner's decision.

The repository plan says “6 workspaces” but lists seven. The uploaded plan lists eight including parked Claims. Use seven active groups for the proposed pilot; revisit naming before implementation, not halfway through it.

## 4. Build order and review gates

### Milestone 1 — officer foundation and Today

1. Inventory every existing admin URL and permission before changing navigation.
2. Build one navigation registry using the union of existing role permissions, including parameterised routes. Do not grant new permissions to fill mapping gaps.
3. Introduce one admin shell without double headers or navigation; keep member layout unchanged. Prefer a shared nested layout as the end state within the existing BrowserRouter.
4. Add Today with pending-payment and permitted loan-application queues, using authenticated count queries and explicit loading/error/empty states.
5. Show current or upcoming season context accurately. Do not introduce newly calculated money totals.
6. Preserve all old URLs. Add redirects only after each replacement has parity and preserves relevant filters.

Review gate: phone and desktop, light and dark; every role and combined-role navigation; denied routes; old links; member screens unchanged. Queue links must open the matching filtered list. Do not redirect all dashboards until Today is verified for those roles.

### Milestone 2 — Payments and Members

- Payments: To verify / Verified, search and filters, oldest-first pending list, proof and payment lines together, clear verify/reject/history actions.
- Preserve current posting and verification calls. Do not invent final allocation previews or silently change editing rules.
- Members: one searchable directory with clear selection/bulk-action controls, then a member detail view for payments, loans, season, statement, exit and transfers.
- Re-home existing actions gradually rather than replacing every dialog at once.

Review gate: displayed amounts and status agree with existing screens; proof loading and errors are visible; mandatory reasons and action buttons remain reachable on phones. Money-changing checks use isolated fixtures only.

### Milestone 3 — Loans and Season

- Bring personal and petrol loans into one workspace with permitted type filters and applications/active/history views.
- Preserve the existing loan boards and protected actions initially; show principal, interest, penalties and non-cash savings offsets separately.
- Restyle Seasons/Cycles and expose existing exit/transfer records with accurate approval states.
- Keep profit distribution preview-only. Keep the completed 2026 archive closed.

Review gate: officers cannot see or act on an unauthorised loan type; combined roles see both permitted types; balances and schedules are not recalculated by presentation code; season actions use existing safeguards.

### Milestone 4 — Books, Settings and cleanup

- Bring ledger, bank reconciliation and reports into a consistent report workspace; retain date filters, export options and deep links.
- Put charts here rather than on Today.
- Keep statement import visibly unavailable until separately implemented and verified.
- Put configuration and data tools under Settings; make high-impact tools clearly identifiable.
- Remove old duplicate page implementations only after their replacements and redirects pass checks.
- Update handover status against actual implementation and deployed capabilities.

Review gate: shared totals use the same definitions, cash and offsets stay separate, exports and links remain usable, and all applicable tests pass.

## 5. Separate financial-safety track

These tasks must not be disguised as a visual makeover or block a read-only shell pilot unnecessarily:

1. **Settlement verification:** `deeptask.md` contains a new claimed settlement symptom and also records that `0036` restored the previous routine after unsafe `0034`. Do not infer a new defect from this note alone. Confirm the deployed function and reproduce persisted balance/status/schedule/savings outcomes on isolated loans before proposing another migration.
2. **Test safety:** integration suites contain isolation guards. The settlement browser test has no equivalent target guard, chooses a generic Settle button and checks only a success message. Do not run it against the app database. Require an isolated app/database, a specific seeded loan and persisted outcome assertions.
3. **Payment proof formats:** verify actual uploaded MIME types against storage rules before claiming HEIC/HEIF/WebP support works end to end. Keep this separate from the admin restyle.
4. **Report definitions and historical variances:** reconcile cash receipts, offsets, principal, realised interest and penalties before showing money KPIs on Today. Historical corrections require committee approval.
5. **Future capabilities:** recovery/carry-forward tools, bank statement matching and production distribution are separate work packages. A visible proposed button is not an implemented capability.
6. **Generated contracts:** refresh generated types only through the platform after confirmed schema changes; never hand-edit them or treat type availability as proof of deployed behaviour.

This review read repository code and documents. It did not query live financial data, execute settlements, submit/verify payments, enrol members, or confirm current storage settings. Earlier deployment notes are historical evidence, not a fresh live-state check.

## 6. Ownership proposal

| Owner | Work |
|---|---|
| Core developers / DeepSeek | Implement one milestone at a time, with screenshots, focused tests, route map and a clear handover |
| Lovable | Review diffs against financial/permission safeguards, check preview screens, run applicable safe tests, and separately review/deploy explicitly approved database work |
| Bukhosi and committee | Confirm labels, parked Claims behaviour, specialist experience and final brand/font choice; accept milestone screens |

No developer should push an unreviewed financial migration to main: pending journal entries can be included with a subsequent database operation. Keep makeover pull/push batches presentation-only unless a financial change is separately approved.

## 7. Proposed decisions before implementation

- Use Today as the officer landing page, with all permitted queues for combined roles.
- Use seven active navigation groups, with Claims parked; decide what claims-only officers should see before redirecting their dashboards.
- Keep role aliases and financial permissions unchanged. Loss-of-member/loss-of-beneficiary ownership needs an explicit role decision, not a guessed mapping.
- Start without new monetary KPIs.
- Review Milestone 1 first, then Payments and Members; do not approve a forty-page rewrite in one batch.

Recommended next delivery: **admin shell + role-aware navigation + Today**. Do not start recovery, new payout controls or another settlement rewrite as part of that delivery.

## 8. What was checked in this review

- Clean working tree at `1ac29b4`; latest commit contents and plan files read.
- Both supplied makeover plans read in full.
- Current layout, navigation, route permissions, dashboard, bank placeholder and preview labels inspected.
- Automated route inventory confirmed 42 admin routes, seven dashboard files and nine unmapped routes.
- No runtime or financial workflow tests were run for this documentation-only review. Implementation acceptance remains future work.