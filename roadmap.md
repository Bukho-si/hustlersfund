# Year-end loan correction

- [x] Fix personal-loan interest and repayment calculations so balances and statuses stay consistent.
- [x] Add an admin loan-by-loan schedule showing due dates, missed months, monthly interest and repayments.
- [x] Verify the calculations against existing loans without silently changing historical member balances.
- [ ] Review flagged historical loans; changing those balances requires Bukhosi's confirmation.
- [x] Activate safe year-end payment routing, penalties, settlements, slot reductions and bank-charge recording.
- [x] Write the master year-end proposal and `deeptask.md` implementation handover.
- [x] Verify the activated screens and run focused tests without changing real member balances.
- [ ] Complete the P0/P1 verification and unfinished workflows listed in `deeptask.md`; destructive settlement tests require isolated data.
- [x] Fix multi-slot payment defaults; verify delayed profile/settings, custom amounts and submitted totals without live writes.
- [ ] Resolve existing year-end app-check failures: generated Cloud definitions do not include the register, exit, transfer, contribution-freeze and profit-preview calls used by the screens. Requires a separately reviewed schema/workflow alignment; do not bypass types or activate financial routines as part of the payment-default fix.
