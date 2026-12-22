# Seasons, member opt-in and a safe fresh start

## Agreed outcome

2026 stays closed and read-only. The next season starts with R0 savings for each member; unpaid loans remain owed and visible. Officials set a February start and 38–42 contribution weeks, with 40 as the default. Each member chooses whether to join and confirms their slots. We will not redo completed sharing or invent historical payout receipts.

## Confirmed current state

- The Seasons screen has Open Season, End Season and View Record controls.
- Its pending database change creates seasons and annual snapshots, but the live Lovable Cloud database has neither season tables nor the opening/closing functions.
- The pending snapshot uses all-time totals and active members only; it does not isolate a season or reset savings.
- Live records contain 55 contribution cycles, none marked closed. This is a software-record gap, not evidence that the club has not already finished the year.
- Recorded savings currently total R286,775 across 41 wallets. There are 32 approved/disbursed loans with R121,860.13 recorded outstanding. These are existing app figures, not certified closing balances or newly approved debts.

## 1. Preserve 2026 before changing the opening view

Add a dedicated, official-only “Archive completed 2026” review rather than running the ordinary future-season close.

- Preview every member’s recorded savings, coverage and debt, including inactive and exited members.
- Preserve existing payments, loan allocations, fees, bank charges, slot changes and audit references. Keep missing records and uncertainties visibly labelled.
- State that sharing was completed outside this new season workflow; archived amounts are records as captured, not proof of actual payouts.
- Require explicit confirmation of the archive and R0 next-season savings. Save the snapshot, close legacy contribution periods and create the opening boundary together, exactly once.
- Do not delete historical transactions, mark unrecorded payouts as paid, automatically waive loans or run Rule A/B against real members.
- Block ordinary changes to closed-season contributions. Any later debt repayment must remain possible, with a new dated entry linked to its original loan and without rewriting the archived snapshot.

## 2. Make season separation real

All new contribution cycles, enrolments, obligations and money entries must have an unambiguous season association. Existing history remains available under 2026.

- Current savings starts at R0 through an explicit, audited opening boundary; it is not an unexplained deletion of the old wallet balance.
- Balance rebuilds, statements and dashboards must respect that boundary, so historical payments cannot reappear as 2027 savings.
- Advance coverage and contribution obligations start fresh for the new season. Joining-fee history is retained.
- Retain old loan identity, principal/interest/penalty allocations, repayments and outstanding debt. Show “Debt from previous season” separately from new borrowing; never duplicate debt as a second loan.
- Existing debt does not disappear if a member declines to join. Previously agreed Rule A/B recovery handovers stay a distinct committee process, not an automatic consequence of this opening reset.
- Show an explicit season selector in relevant registers, statements, reports and profit previews. All-time reporting must be clearly labelled.

## 3. Finish the official Seasons controls

- Open Season validates the label, February start and 38–42 whole weeks, prevents overlapping contribution seasons and previews the final contribution date.
- Create exactly the agreed number of weekly periods, following the existing Tuesday close/Wednesday 23:59 South African deadline rule. Document the distinction between the final contribution week and the later financial close.
- Opening enrolment does not reset balances again; the archived-to-new-season boundary is applied only once.
- Show member enrolments, slots, expected subscriptions, recorded savings, cash earnings and outstanding loans for the selected season.
- End Season first opens a review: outstanding verifications, unresolved reconciliation, settlements/recovery handovers and payout recording. It must not claim money was paid merely because a snapshot was saved.
- Future closure requires the applicable review and approvals to be complete, locks contributions and preserves a season-only annual record. Unfinished requirements show a clear reason and remain blocked.
- View Record displays the immutable annual record and its completeness notes. Handle loading, errors, cancelled actions and repeated clicks without false success.

## 4. Let members opt in

Add a “My Season” area showing dates, weeks, weekly rate and the member’s slot-based total.

- “Join Season” confirms slots and records the member’s own enrolment once. Officials can see who has joined and who has not.
- No enrolment means no new-season subscription obligation. Loan obligations remain independent.
- Later enrolment starts obligations from its effective contribution week, not before the member joined.
- Slot changes use dated, approved history; they affect future weekly dues without erasing past savings or funded slot-weeks. Preserve the existing transfer approval requirement.
- Show current savings, paid-ahead coverage, arrears and previous-season debt separately. Members can read their own archived financial record, not other members’ private statements.

## 5. Trial before live financial actions

Provide an unmistakably labelled executive trial using isolated fixtures, never live member mutations. Cover:

1. 38-, 40- and 42-week seasons with exact cycle counts and deadlines.
2. One-slot and three-slot defaults, including delayed settings/profile loading.
3. Opt-in, no opt-in, duplicate joining and later joining without retrospective arrears.
4. Partial, advance and late payments; verified subscriptions credited fully to savings.
5. Slot relinquishment and dual-approved transfers; correct future dues and profit weights.
6. Previous-season loans, repayments after archive and members who do not rejoin.
7. Rule A principal shortfall and Rule B recovery handovers without treating unpaid interest as earnings.
8. Bank charges, realised interest, non-cash offsets and reversals separated correctly.
9. Archive/open/rebuild/retry: 2026 unchanged, 2027 savings R0, debt counted once.
10. Season-only profit preview, closure blockers and immutable records.

Keep regression tests for financial rules and access. Database integration tests require YEAR_END_TEST_DB_ISOLATED=true and must refuse the live app database. Browser checks cover each Seasons button and member enrolment; no destructive action is exercised on real members.

## Technical details

- First audit all money-writing functions, triggers and balance rebuild paths before introducing the opening boundary. Verify pending migration history before applying the season change and additive corrections together.
- Reuse the existing Seasons structure; add season enrolments and dated slot history where required. Add nullable season references to existing entities rather than renaming or dropping existing columns.
- Keep an original loan’s season plus each repayment’s receipt season so cross-season collections are correctly reported.
- Opening/archiving/closing use protected, transactional database functions deriving the actor from auth.uid(). Enforce fund-admin governance, member-owned enrolment, row-level access, locks and idempotency on the server.
- Revoke internal helper execution, index season/member lookups and aggregate report totals in the database. Paginate growing registers.
- Enforce closed-season and enrolment rules in every applicable write path, not just disabled buttons. Do not silently weaken existing permissions.
- Preserve actual bank/cash fund balances: the savings-season reset is not a new bank payment or a fund top-up.
- Update authenticated RPC contracts, documentation and task tracking as implementation proceeds. Keep the existing app stack and visual style.

## Delivery order

DeepSeek is handling implementation at the owner's request. Use this plan as the review checklist, not permission for a parallel implementation. When its changes arrive, inspect the repository and live deployment separately, report gaps, and verify the season controls and member opt-in before recommending any live financial action.

1. Season schema and archive/opening-boundary rules with automated tests.
2. Season-aware contributions, balances and carried debt across all affected paths.
3. Working official Seasons controls and member opt-in.
4. Season-aware records and executive trial checks.
5. Only after trials pass, present the live 2026 archive review and future-season setup for explicit official confirmation.

No live financial reset or completed-year archive is executed merely by approving this development plan.
