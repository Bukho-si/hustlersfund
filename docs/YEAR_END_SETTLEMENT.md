# Hustlers Fund / Dabu — Year-End Settlement, Reconciliation & Governance Proposal

**Document version:** 2.0  
**Date:** 16 December 2026  
**Audience:** Executive Committee, fund management and development team  
**Implementation companion:** `deeptask.md`

---

## 1. Purpose

The 2026 season exposed four connected operational problems:

1. Subscription amounts were locked to slot multiples, so a member could not always submit the exact amount shown on a bank deposit slip.
2. Repeated monthly interest made some loan balances unaffordable and made realised interest difficult to measure.
3. Members who kept subscriptions up to date but failed to repay loans needed a fair settlement that protected the fund and removed their profit-share eligibility.
4. Members who defaulted on both subscriptions and loans needed a controlled write-off, exit and later recovery process.

These are not four unrelated bugs. They require one settlement and reconciliation process with clear separation between savings, loan principal, interest, penalties, cash receipts, non-cash offsets and bank charges.

### Core principles

- **Bank agreement:** the books must reconcile to actual bank receipts after charges.
- **Fairness and Ubuntu:** no automatic compounding; committee decisions must be explicit and explained.
- **Capital protection:** unpaid interest and defaulted loans must not inflate the dividend pool.
- **Transparent exits:** every departing member receives a complete closing statement for bilateral sign-off.
- **Separate pots:** subscriptions, loan repayments, penalties, joining fees and charges must never be confused.

---

## 2. Confirmed year-end rules

### 2.1 Flexible subscription payments

- Members enter the actual EFT, cash or ATM deposit amount.
- The configured slot amount remains a suggestion, not a lock.
- Quick amounts are derived from the configured weekly subscription amount.
- One deposit slip produces one proof and one admin verification.
- Only the verified subscription portion increases savings. Joining fees, loan repayments, late fines and cash fees remain separate.
- Cycle allocation, advance credit and arrears allocation must be shown clearly as the reconciliation module is completed.

### 2.2 Single upfront interest plus manual penalties

- Personal-loan interest is charged once at disbursement under the configured loan rule.
- Automatic monthly compounding is discontinued.
- The treasurer or authorised official may add a custom Rand penalty after a missed obligation.
- A penalty amount must be positive and have a mandatory committee reason.
- Penalties remain separate from interest in the database, statements and reports.
- Waived penalties remain visible as waived audit records; they are not silently deleted.

**Loan balance equation:**

`Outstanding = principal remaining + interest remaining + active penalties remaining`

**Cash repayment equation:**

`Repayment = principal portion + interest portion + penalty portion`

### 2.3 Rule A — savings-offset settlement

**Condition:** the member is up to date, or substantially up to date, on subscriptions but has not repaid a loan.

1. Calculate outstanding principal, not the total balance including interest.
2. Offset verified savings against that principal.
3. Waive unpaid interest and active penalties.
4. Set `profit_share_eligible = false` for the season.
5. If savings cover the principal, close the loan.
6. If savings are insufficient, consume the available savings and carry the remaining principal forward as an active receivable.
7. Record the offset as non-cash; it must not appear as new money received by the bank or loan fund.
8. Preserve an immutable audit entry containing principal, offset, shortfall, waived amount and the authorised official.

### 2.4 Rule B — total-default write-off

**Condition:** the member defaulted on subscriptions and the loan, and the committee approved eviction and write-off.

1. Consume remaining verified savings against principal.
2. Waive unpaid interest and active penalties.
3. Write off only the unrecovered principal as bad-debt expense.
4. Close the collectible loan balance and mark the member exited and ineligible for profit share.
5. Require a mandatory reason and record the authorised official.
6. Keep the written-off principal available for the follow-up recovery committee.

Unpaid interest is not bad-debt principal and must not be presented as cash lost from the bank.

### 2.5 Profit distribution

**Eligible pool:** only clean, eligible members participate.

**Recommended net profit pool:**

`realised loan interest + realised loan penalties + bank interest − committee-approved fund expenses`

Unpaid or waived interest is excluded.

**Weighting:** slot-cycles actually funded during the season, not simply the member's final slot count. A member who held two slots for part of the year and one slot thereafter receives a proportional share.

The distribution must be previewed and approved before payout. The calculation must not itself mark dividends as paid.

### 2.6 Slot relinquishment

- The new lower slot count applies from the effective change onward.
- No future arrears accrue on relinquished slots.
- Existing obligations are not rewritten retrospectively.
- Contributions already paid remain in savings until year-end.
- The default is forward-only: no automatic mid-season refund.
- Every change records the old count, new count, official and timestamp.

### 2.7 Slot transfer

- A member may transfer slots to another approved member.
- Chairman and Treasurer approval are both required before balances or slot counts change.
- Default valuation is pro-rata: `verified savings ÷ current slots × transferred slots`.
- The server calculates the value at approval time; the browser does not decide the final ledger amount.
- Approval atomically moves contribution equity, updates both slot counts and writes the audit record.
- A pending transfer request has no financial effect.

---

## 3. Governance and recovery

### 3.1 Member exit sign-off

Every voluntary exit, expulsion, suspension exit, death or other departure needs a closing statement containing:

- verified contribution savings;
- joining fees paid, shown separately from refundable savings;
- active loan principal, interest and penalties;
- savings offsets and other adjustments;
- net position: savings less outstanding collectible debt;
- amount refundable or amount formally acknowledged as debt;
- member or representative signature;
- Treasurer or Chairman signature;
- date, reference and immutable statement version.

A downloaded draft is not final sign-off. Final approval requires persisted signatures/acknowledgements and a locked settlement record.

### 3.2 Bad-debt recovery committee

Written-off debt remains available for later recovery because member circumstances change.

1. The recovery committee records each collection against the original written-off loan.
2. Money held by the subcommittee is tracked separately from the main bank account.
3. Remittance to the main fund clears the recovery-in-transit balance.
4. Recovered principal is reported as recovered bad debt, not new weekly subscriptions.
5. The member and main committee receive a transparent recovery history.

---

## 4. Bank reconciliation policy

### 4.1 Gross deposit, charge and net receipt

`Gross member deposit = net bank credit + bank charge`

Example: a R1,000 cash deposit with a R50 bank charge produces a R950 net bank credit. If the committee agrees that the fund absorbs the charge, the member still receives R1,000 subscription credit and the R50 is a fund expense.

Bank charges, cash handling fees and immediate-clearance fees must not be added to member savings.

### 4.2 Twenty-three reconciliation cases

1. Weekly subscriptions by cash, EFT or PayShap.
2. Joining fees.
3. Loan repayments split into principal, interest and penalties.
4. Late repayment penalties.
5. Emergency or bereavement collections when those modules are enabled.
6. Bad-debt recoveries.
7. Loan disbursements.
8. Mid-year handover payouts.
9. Bereavement or funeral payouts.
10. Member-exit refunds.
11. Year-end savings and dividend payouts.
12. ATM and branch cash-deposit charges.
13. EFT, PayShap and immediate-clearance charges.
14. Mobile-money or eWallet charges.
15. Under- and over-deposits.
16. Bounced or reversed transfers.
17. Bank interest earned.
18. Monthly account, online-banking and SMS charges.
19. Cash on hand versus bank balances.
20. One bulk deposit allocated to several members.
21. Unidentified bank credits held in suspense.
22. Unmatched bank debits under investigation.
23. Cent-rounding differences.

### 4.3 Committee choices still required

The following are recommendations, not silently assumed committee approvals:

| Decision | Recommended default |
|---|---|
| Cash deposit charges | Fund absorbs the charge; member receives the full verified deposit credit. |
| Urgent loan clearance charges | Fund records an operational lending cost unless the committee decides the borrower pays. |
| Monthly account and SMS charges | Record as fund operating expenses. |
| Bank interest earned | Include in group income for the approved distribution calculation. |
| Unidentified deposits | Hold in suspense until matched to valid proof. |
| Rule A, Rule B, slot and exit controls | Use the confirmed controls in this document with auditable official approval. |

---

## 5. Implementation status and boundaries

The safe Phase 1 database migration and connected screens provide:

- flexible subscription amounts;
- separated payment routing;
- repayment allocation between principal, interest and penalties;
- disabled monthly compounding;
- atomic committee penalties with mandatory reasons;
- Rule A and Rule B settlement functions using the signed-in admin;
- non-cash savings-offset tracking;
- forward-only slot relinquishment;
- pending slot-transfer records;
- bank-charge recording and verified-deposit reconciliation functions;
- row-level access, grants and audit records.

The following are deliberately not represented as complete:

- final slot-transfer approval and equity movement;
- persisted bilateral exit signatures;
- slot-cycle profit preview and payout;
- CSV statement import and visual matching;
- full double-entry journals;
- bad-debt recovery workflows;
- multi-tenant organisation isolation for the new year-end tables.

See `deeptask.md` for the ordered technical work, acceptance tests and production-safety restrictions.

---

## 6. Non-negotiable controls

- Financial mutations run in protected database functions, not as separate browser updates.
- The official identity comes from the signed-in session; clients cannot supply another admin's identity.
- Rule A and Rule B must never be tested against a real member merely to demonstrate the screen.
- Historical interest-only repayments need review before reclassification; no silent balance rewrite is allowed.
- Cash receipts and savings offsets must remain distinguishable in every report.
- New multi-tenant deployments require organisation-scoped roles and policies before data is shared between stokvels.
- Emergency settlement remains parked until the committee finishes its separate discussion.
