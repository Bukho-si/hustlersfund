# Year-end loan correction

- [ ] Review DeepSeek’s season implementation against the approved plan once its handover is complete; verify deployment, member opt-in, all season controls, R0 opening savings and preserved debt without live financial resets.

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
