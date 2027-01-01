# Current priorities

- [x] Review both admin makeover plans against the repository and save the combined way forward in `docs/ADMIN_UX_MAKEOVER_COMBINED_PLAN.md` for core-developer review.
- [x] Owner approved the officer console makeover on 1 Jan 2027; build brief saved in `docs/ADMIN_UX_MAKEOVER_BUILD_BRIEF.md`.
- [ ] Milestone 1 (console frame + Today) — DeepSeek builds; Lovable reviews the push before Milestone 2 starts.
- [ ] Milestone 2 (Payments + Members) — waits on Milestone 1 sign-off.
- [ ] Milestone 3 (Loans + Season) — waits on Milestone 2 sign-off.
- [ ] Milestone 4 (Books, Claims, Settings, cleanup) — waits on Milestone 3 sign-off.

## Earlier year-end and member work (historical checklist; use the combined plan for current priorities)

- [x] Confirm and fix verified part payments hiding joining-fee and emergency remainders; retain pending-payment and weekly duplicate safeguards.
- [x] Review the non-enrolled loan finding against the current category-based submission path; old direct-insert evidence is obsolete. The separate pending 0033 deployment remains outside this finding's code fix.

- [x] Apply the reviewed season schema with opt-in, Wednesday-deadline, closed-period and payment safeguards.
- [x] Archive the existing records under a closed 2026 season and open 2027 on 1 February for 40 weeks; verify R0 current savings and unchanged loan debt.
- [x] Finish the archive/season UI, verify member and official screens, and run tests.

- [x] Fix personal-loan interest and repayment calculations so balances and statuses stay consistent.
- [x] Add an admin loan-by-loan schedule showing due dates, missed months, monthly interest and repayments.
- [x] Verify the calculations against existing loans without silently changing historical member balances.
- [ ] Review flagged historical loans; changing those balances requires Bukhosi's confirmation.
- [x] Activate safe year-end payment routing, penalties, settlements, slot reductions and bank-charge recording.
- [x] Write the master year-end proposal and `deeptask.md` implementation handover.
- [x] Verify the activated screens and run focused tests without changing real member balances.
- [ ] Complete the P0/P1 verification and unfinished workflows listed in `deeptask.md`; destructive settlement tests require isolated data.
- [x] Fix multi-slot payment defaults; verify delayed profile/settings, custom amounts and submitted totals without live writes.
- [x] Resolve year-end app-check failures using explicit pending SQL contracts on the existing client, preserve server errors, and handle older settings/transfer rows without editing generated types or activating financial routines.
- [ ] Review and deploy pending year-end SQL workflows against isolated data before using register, exit, transfer, contribution-freeze or profit-preview actions live; compile-time contracts do not establish deployment or financial correctness.
- [x] Redesign the member home around current payment status and season progress; simplify the wallet and navigation, with a prominent always-visible Pay action.
- [ ] Remove repeated member-screen content and unify Pay for available weekly, joining-fee, loan and emergency payments with custom amounts, proof and server-side validation.
