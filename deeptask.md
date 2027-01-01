# DEEP TASK — Year-End Settlement & Reconciliation

**Project:** Hustlers Fund / Dabu  
**Updated:** 16 December 2026  
**Policy reference:** `docs/YEAR_END_SETTLEMENT.md`  
**Safe migrations:** `drizzle/migrations/0003_activate_safe_year_end_settlement.sql` and `drizzle/migrations/0004_tighten_year_end_role_access.sql`

This is the ordered implementation and verification handover. It distinguishes working foundations from unfinished workflows. Do not treat a visible dialog as proof that its financial workflow is complete.

---

## 0. Production safety

- Do not run Rule A, Rule B, slot transfers or payouts against real members for a demonstration.
- Use an isolated Remix/staging database or purpose-created test records with a rollback-capable test harness.
- Do not manually rewrite historical balances. Produce a variance report and obtain Bukhosi's approval first.
- Do not run the older Phase 1 SQL manually after the safe migration; the safe migration contains the authoritative function definitions.
- Keep Emergency parked until the committee makes a separate decision.

---

## 1. Activated foundation

### Database

- [x] Added flexible payment routing fields on `payments`.
- [x] Added `principal_amount`, `interest_amount`, `penalty_amount`, `repayment_type`, `source` and `payment_id` on `loan_repayments`.
- [x] Prevented duplicate repayment posting for the same verified payment.
- [x] Added profit-share eligibility and bad-debt fields.
- [x] Added member-visible `loan_penalties` with waiver history.
- [x] Added pending `slot_transfers` and `bank_reconciliations` with grants and RLS.
- [x] Disabled `apply-monthly-interest-daily` and neutralised the compounding function.
- [x] Added central repayment allocation before insert.
- [x] Verified loan payments now create a loan repayment, recalculate the loan and update the wallet/fund through existing triggers.
- [x] Late fees and cash fees no longer inflate `contribution_balance`.
- [x] Savings offsets reduce loan balances without adding cash to loan funds.

### Protected committee functions

- [x] `apply_loan_penalty(loan_id, amount, reason)`
- [x] `settle_loan_from_savings(loan_id)` — Rule A
- [x] `write_off_loan(loan_id, reason)` — Rule B
- [x] `relinquish_member_slots(member_profile_id, slots_to_drop)`
- [x] `record_bank_charge(org_id, amount, reason, reference)`
- [x] `reconcile_deposit(org_id, entry_id, net_amount, charges_amount)`

Each function checks the signed-in session; anonymous execution is revoked. Main fund admins control governance and bank entries, while loan actions also require the matching personal/petrol loan administrator role. The client no longer supplies an admin identity.

### Frontend

- [x] Subscription amount is editable; quick amounts use configured settings.
- [x] Loan-payment submissions retain their repayment type.
- [x] Admin manual repayments submit their repayment type for database allocation.
- [x] Add Penalty uses the atomic function rather than a loan update plus optional audit insert.
- [x] Rule A and Rule B use protected functions.
- [x] Slot relinquishment uses an atomic function with audit logging.
- [x] Bank-charge entries load through TanStack Query and require a reason.
- [x] Exit preview separates joining fees from savings and labels penalties as included in loan balances.
- [x] Pot metrics distinguish cash receipts, savings offsets, interest and penalties.

---

## 2. P0 — verification before production use

### 2.1 Repayment verification matrix

Use test loans covering personal and petrol types.

| Case | Expected result |
|---|---|
| Part payment below principal | Principal portion increases; outstanding falls exactly once. |
| Interest-only payment | Interest is allocated first, then active penalties, then any remainder to principal. |
| Payment above remaining principal but below total balance | Principal is capped; remainder goes to interest/penalties. |
| Full payment | Outstanding becomes zero and status becomes repaid. |
| Overpayment | Entire verification/insert fails; no wallet or fund entry remains. |
| Same payment verified twice | Duplicate posting is prevented. |
| Savings offset | Loan and savings fall; loan-fund cash and bank receipts do not increase. |
| Cash/ATM fee | Fee is audited; subscription savings increase only by `base_amount`. |

Check all related tables after each case: `payments`, `loan_repayments`, `loans`, `personal_loan_schedule`, `wallet_transactions`, `member_wallets`, and the relevant loan-fund table.

### 2.2 Rule A acceptance

Example: principal R2,000; principal repaid R500; interest/penalties R450; savings R900.

- Principal remaining: R1,500.
- Savings offset: R900.
- Carried principal: R600.
- Waived interest/penalties: R450.
- Member profit eligibility: false.
- Cash received from the offset: R0.
- Audit actor: signed-in official.

Repeat with savings greater than principal; the loan must close with no negative savings.

### 2.3 Rule B acceptance

- Mandatory reason enforced.
- Savings are consumed only up to principal.
- `write_off_amount` equals unrecovered principal, not waived interest.
- Loan closes, member exits and profit eligibility becomes false.
- Wallet loan balance does not retain the written-off amount.
- Audit record contains all inputs and results.

### 2.4 Historical data review

- [ ] Review historical repayments initially backfilled as principal, especially slips marked interest-only.
- [ ] Reconcile the previously flagged settled loans with non-zero legacy balances.
- [ ] Export proposed corrections before applying them.
- [ ] Obtain committee approval per member; never silently reclassify history.

### 2.5 Browser and permission checks

- [ ] Signed-out and ordinary-member sessions cannot execute committee functions.
- [ ] Authorised admins can open every new screen without runtime errors.
- [ ] Members can read only their own penalties.
- [ ] Mobile layouts at 390px do not hide confirmation text or mandatory fields.

---

## 3. P1 — complete the financial workflows

### 3.1 Slot-transfer approval

Current UI creates a pending request only.

Build one protected approval function that:

1. Locks the transfer and both member profiles/wallets.
2. Confirms pending status and sufficient slots/savings.
3. Requires distinct Chairman and Treasurer approvals.
4. Recalculates pro-rata value on the server.
5. Moves savings equity atomically.
6. Updates both slot counts and future obligations only.
7. Marks the transfer approved once and writes an immutable audit entry.
8. Prevents self-transfer, double approval and negative balances.

Add pending/approved/rejected views and a rejection reason.

### 3.2 Persisted exit sign-off

Current exit dialog is a draft preview/download.

- [ ] Add exit-settlement records with a reproducible statement snapshot.
- [ ] Record member/representative and official acknowledgements.
- [ ] Generate a reference-numbered PDF with signature blocks.
- [ ] Lock the signed version; corrections require a new version, not an overwrite.
- [ ] Link any refund or acknowledgement-of-debt to the final settlement.

### 3.3 Profit preview and distribution

No production distribution function is activated yet.

- [ ] Calculate slot-cycles actually funded across cycles.
- [ ] Build the pool from realised interest/penalties and approved income/expenses only.
- [ ] Exclude waived/unpaid interest and savings offsets from cash income.
- [ ] Show eligible and excluded members with reasons.
- [ ] Show rounding allocations and total payout before approval.
- [ ] Require committee approval and persist each payout separately.
- [ ] Reset seasonal eligibility deliberately at the new-season opening; do not erase prior-season history.

### 3.4 Bank statement workflow

- [ ] CSV parser with bank-specific mapping and validation.
- [ ] Duplicate-file and duplicate-line detection.
- [ ] Side-by-side suggested matching to verified payments.
- [ ] Gross/net/charge reconciliation with visible variances.
- [ ] Bank-interest entry type, separate from bank charges.
- [ ] Reversals, unidentified deposits and dispute states.
- [ ] Bulk deposits allocated to multiple members.
- [ ] Cash-on-hand versus bank tracking.
- [ ] Immutable reconciliation report export.

### 3.5 Bad-debt recovery

- [ ] Recovery committee assignments and permissions.
- [ ] Collections linked to original write-offs.
- [ ] Recovery-in-transit balance until remitted to the main account.
- [ ] Recovered-bad-debt reporting separate from subscriptions.
- [ ] Member recovery statement and committee audit feed.

---

## 4. P1 — reports and statements

Audit every query that currently sums `loan_repayments.amount` without considering `source` or allocation fields.

- [ ] Separate actual cash collected from non-cash savings offsets.
- [ ] Show principal, interest and penalties collected independently.
- [ ] Show bad-debt principal separately from waived interest/penalties.
- [ ] Update member statements to list penalties and waiver reasons.
- [ ] Reconcile dashboard, admin reports, CSV/Excel/PDF exports and MCP reads to the same definitions.
- [ ] Keep bank balance, loan-fund cash and member-wallet liabilities as distinct figures.

Required control equations:

`Cash loan receipts = payment_verification + admin_record repayments`

`Savings offsets = savings_offset repayments (non-cash)`

`Outstanding = principal remaining + interest remaining + active penalties remaining`

`Net bank receipt = gross deposit − bank charge`

---

## 5. P2 — accounting and multi-tenant readiness

### Double-entry phase

Introduce posted journal entries for bank, savings liability, loan-principal receivable, interest income, penalty income, bank charges, bad-debt expense, recovered bad debt and suspense. Keep the current operational tables as subledgers and reconcile them to journal totals.

### Multi-tenant phase

The new bank table has an optional `org_id`, but optional organisation fields are not tenant isolation.

Before multiple stokvels use these workflows:

- [ ] Add organisation membership to every new financial record that lacks it.
- [ ] Replace global admin checks with organisation-scoped permission checks.
- [ ] Scope every RLS policy and protected function by the caller's organisation.
- [ ] Partition payment-proof and statement storage by organisation.
- [ ] Add organisation-scoped indexes and pagination.
- [ ] Test cross-tenant reads and writes explicitly.
- [ ] Keep platform-owner support access separate, time-limited and audited.

---

## 6. Definition of done for the year-end release

- All P0 tests pass on isolated data with before/after evidence.
- Historical variances have signed committee resolutions.
- Rule A and Rule B reports reconcile to savings, loans and cash without double counting.
- Slot transfers cannot move value before both approvals.
- Exit statements are locked only after bilateral acknowledgement.
- Profit distribution is previewed, balanced and approved before any payout.
- Bank reconciliation explains gross receipts, charges, net receipts and exceptions.
- No ordinary member or anonymous caller can execute an admin financial action.
- All user-facing reports use the same pot and source definitions.

---

## Deployment review — 22 Dec 2026 (migrations 0005–0017 applied)

`0017_year_end_safety_corrections` was applied in the same transaction as 0005–0016. Do not re-introduce what it corrected:

- **0011** stopped verified subscriptions reaching savings (only the amount matched to obligations was posted, and no obligations exist for the 55 existing cycles; advance-credit draw-down never posted to savings). Now: full amount always posts to savings; obligations/advance credit are coverage tracking only and start once a member has an obligation.
- **0008** `get_member_statement` failed at run time (first UNION branch has no `d/t/desc_/amt` aliases) and `Statement.tsx` only labels four entry types. The previous statement was restored. To ship the pot statement: alias the columns, keep the "Additional interest applied" line, and add labels/styles for every new entry type in `Statement.tsx` and `useMemberStatement.ts`.
- **0009/0012** `end_contribution_term` estimated arrears as slots × all cycles − paid (27 of 28 active members, R93,490). It now notifies recorded open obligations only and writes an audit row.
- **0006** `compute_exit_snapshot` was callable by any signed-in user for any member, subtracted penalties twice and refunded the joining fee. Now internal-only; net = savings − loan outstanding.
- **0011** `allocate_contribution` was callable by any signed-in user. Now internal-only.
- **0006/0010** tables had no grants; added.
- Register grid read only the first 1,000 rows; it now pages.

Still open:

- [ ] `approve_slot_transfer` and Rule A change `contribution_balance` directly; `recalculate_wallet_balance` (Admin → Migration Validation) rebuilds balances from `wallet_transactions`, would undo them and re-add late/cash fees to savings. Post these as wallet transactions or retire that tool.
- [ ] `approve_slot_transfer`: reject self-transfers and inactive recipients.
- [ ] Profit preview shows R0 collected because historical repayments were backfilled as principal (§2.4); label suspended members correctly instead of "member exited".
- [ ] No obligations exist for past cycles, so the register shows "not joined" until the first new cycle is created.

## Season archive and 2027 opening — 22 Dec 2026

Migrations `0018`–`0031` are now applied. The one-time archive was executed through Admin → Seasons after browser verification of each server-side correction.

Final verified state:

- Closed `2026 Season`: 55 contribution weeks, all closed; annual record preserves R286,775.00 recorded savings and each member's loan balance. The record explicitly says these are captured records, not proof of actual payouts.
- Active `2027 Season`: 1 February–8 November 2027, 40 Monday-start contribution weeks. Tuesday close is 23:59 SAST and Wednesday payment deadline is 23:59 SAST.
- Current savings and advance-week coverage are R0. Outstanding approved/disbursed loans remain R121,860.13.
- No members were auto-enrolled and no 2027 obligations were created. Members opt in once with their own slot count; future obligations start from the joining week.
- Subscription writes require an open week and matching enrolment. Loan-only payments remain available. PaymentSubmit selects the week containing today, never the latest future week.
- Admin Open Season rejects overlapping/active duplicates, non-February Monday starts and durations outside 38–42 weeks. Close review is scoped to the selected season and enforced again by the server.
- Closure snapshots use season-only issued loans, realised cash interest/penalties, enrolled members and cycle counts; carried outstanding debt remains visible. Contribution freeze is server-enforced for subscriptions, loan repayments stay available, and opening a new season clears the previous freeze.

Archive implementation safeguards:

- Link legacy records before closing their weeks.
- A transaction-local archive flag, enabled only by the guarded archive function, permits blank-season payment backfill without weakening normal closed-week/season or opt-in checks.
- The opening-balance reset is explicitly scoped to all existing wallet rows for safe-update enforcement.

Checks: 107 tests passed; 16 isolated-database financial tests skipped. Signed-in browser checks passed for archive, annual record, member season card, opt-in payment gate, empty enrolments and close review. No real member was enrolled, no 2027 closure was confirmed, and no Rule A/B or payout action was run.


## Database state note — 25 Dec 2026
- `0035_restrict_season_visibility`: `seasons` is readable only by admin roles and members whose profile is not `pending` (was `USING (true)`).
- Applying 0035 also ran the pending journal entries `0033` (loan/emergency `v_cycle_id` fix — reviewed, intended) and `0034` (settle-via-savings rewrite — reviewed as unsafe).
- `0036_restore_settle_loan_from_savings` immediately restored the `0004` definition of `settle_loan_from_savings`. No settlement ran in between. Do not re-apply the 0034 logic: the offset must be applied once, with the waived balance finalised only after the `savings_offset` repayment row passes the active-loan check.
- Any pending journal entry is applied with the next migration, so never push an unreviewed migration file to main.

## Pending for Lovable — 1 Jan 2027

### 1. Settle-via-savings "repaid" path — still needs a correct fix + verification
- Member-visible symptom: "Settle via Savings" takes the savings but the loan still shows as `approved` (not repaid/closed).
- Migration `0034` (DeepSeek's rewrite) was reverted by `0036` as unsafe: it finalised `outstanding_balance`/`status` BEFORE inserting the `savings_offset` repayment row, so the repayment trigger could subtract the offset a second time (double-counting).
- Correct approach (per the review): finalise `outstanding_balance`/`status` only AFTER the `savings_offset` repayment row is inserted, so the offset is applied exactly once. Verify against deeptask §2.2, especially "Repeat with savings greater than principal; the loan must close with no negative savings."
- Do NOT re-apply `0034` as-is.

### 2. Run the P0 integration tests (still 16 skipped)
- `src/test/year-end-settlement.integration.test.ts` and `src/test/season-archive.integration.test.ts` require `YEAR_END_TEST_DB_ISOLATED=true` plus an isolated Supabase project with service/anon keys. This is the executive-trial gate before production use.

### 3. Regenerate `src/integrations/supabase/types.ts`
- After any migration that adds columns/functions (next recovery/carry-forward work will).

### 4. Coming next (DeepSeek builds; migrations will follow for Lovable to apply)
- Recovery + carry-forward debt handling: `debt_action` / `recovery_status` on `loans`; RPCs `hand_loan_to_recovery`, `record_loan_recovery`, `carry_forward_loan`; buttons in `LoanSettlementActions`; an admin recovery/carried-debt register.
- Admin "Flows explained" guide page.
- Member profit-share glimpse under Savings (member-scoped, labelled projected vs collected).

## Officer console makeover — approved 1 Jan 2027
- Build brief: `docs/ADMIN_UX_MAKEOVER_BUILD_BRIEF.md` (supersedes the "proposed" status of `docs/ADMIN_UX_MAKEOVER_COMBINED_PLAN.md`).
- DeepSeek builds one milestone per push, starting with Milestone 1 (console frame + Today). Screens only: a push containing any migration file or a change to money-handling code is rejected.
- Each push comes with the commit range, test and typecheck result, phone/computer light/dark screenshots and a note of anything skipped. Lovable reviews before the next milestone starts.
- Recovery/carry-forward, settlement fix and statement import stay separate from the makeover.
- Status: M1 (console shell + Today), M2 (Payments + Members), M3 (Loans type-switch + Season restyle) and M4 (legacy dashboard redirects + Season restyle) are built and pushed. Remaining follow-ups: unified Claims page (type switch), the `PageHeader` → `AdminPageHeader` swap across the remaining Books/Settings/Claims pages, and phone/computer light/dark visual verification.
