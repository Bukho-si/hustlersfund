# LOVETASK — Year-End Settlement & Bank Reconciliation (Hustlers Fund)

Handoff / build spec for the `hustlersfund` repo. This doc is the single source of truth
for the year-end settlement work. Frontend skeletons are built by hand; Lovable can fill
the remaining UI from the specs below.

> Status: **Building** — Phase 1 (DB + routing) first, then frontend skeletons.

---

## 0. Non-negotiable principles

1. **Separate pots.** Petrol loans, personal loans, and emergency each have their own pot.
   A payment for a loan/emergency must **never** land in `contribution_balance` (weekly savings).
2. **No hardcoded amounts.** `contribution_settings` + `loan_settings` tables are the source
   of truth. Remove `R150 × slots` style locks and hardcoded fallbacks.
3. **Per-pot metrics.** Reports must show each pot separately (see §4).
4. **Emergency is PARKED** — not in scope until committee finishes discussion.

---

## 1. Payment routing (the root bug — fix first)

**Bug:** `src/pages/PaymentSubmit.tsx` writes a loan repayment into `payments.base_amount`.
On verification, trigger `create_wallet_txn_on_payment_verified` posts `base_amount` as
`weekly_contribution` → it lands in the contributions pot.

**Fix:**
- Add to `payments`: `loan_repayment_amount numeric default 0`, `loan_id uuid`, `loan_type text`.
- Trigger routes by field:
  - `base_amount` → `weekly_contribution` (savings pot)
  - `loan_repayment_amount` → `petrol_loan_repayment` / `personal_loan_repayment`
  - `emergency_total_amount` → `emergency_contribution`
  - `joining_fee_amount` → `joining_fee_payment`
  - `late_fine_amount` → `late_fee`
- Form: loan-repayment mode writes to `loan_repayment_amount` (not `base_amount`).

---

## 2. Data model changes (migration `20261216153000_*.sql`)

- `payments.loan_repayment_amount`, `payments.loan_id`, `payments.loan_type`
- `loan_repayments.principal_amount`, `loan_repayments.interest_amount` (interest collected)
- `member_profiles.profit_share_eligible boolean default true`
- `loans.written_off_at`, `loans.write_off_reason`, `loans.write_off_amount` (bad debt)
- `slot_transfers` table (from/to member, slots, pro_rata_value, approvers, status)
- `bank_reconciliations` table (statement_date, raw_reference, gross/charges/net, status, matched_entry_id)
- Disable `apply-monthly-interest-daily` cron + neutralize `accrue_personal_loan_interest`
- Fix `create_wallet_txn_on_payment_verified`

---

## 3. Settlement RPCs (backend)

| RPC | Behaviour |
|---|---|
| `settle_loan_from_savings(loan_id, admin_id)` | Rule A — deduct principal from member savings, waive interest, forfeit profit share, carry shortfall |
| `write_off_loan(loan_id, admin_id, reason)` | Rule B — consume small savings, write off rest to bad debt, evict member |
| `distribute_profit(org_id)` | slot-weighted dividend to `profit_share_eligible` members |
| `record_bank_charge(org_id, amount, reason, reference)` | bank fee → `5010` |
| `reconcile_deposit(org_id, entry_id, net, charges)` | match ledger payment to bank statement line |

---

## 4. Per-pot metrics (replace `useFinancialSummary` / `useDashboardFinancials`)

Each figure reads from its own pot — no cross-contamination:

| Metric | Source |
|---|---|
| Total weekly subs | `SUM(payments.base_amount)` verified |
| Loans issued | `SUM(loans.amount)` split by `type` (petrol vs personal) |
| Total collected | `SUM(loan_repayments.amount)` split by `type` |
| Interest expected | `SUM(loans.interest_amount)` (upfront) split by `type` |
| Interest collected | `SUM(loan_repayments.interest_amount)` split by `type` |
| Petrol issued / interest | petrol-only slices of the above |
| Outstanding | `SUM(loans.outstanding_balance)` split by `type` |

---

## 5. Frontend skeletons

### 5.1 Contribute / Payment form (`src/pages/PaymentSubmit.tsx`)
- Editable amount field (replace `R150 × slots` lock) + quick-chips: `[R150] [R300] [R600] [Pay Arrears]`.
- Keep purpose: subscription vs loan repayment routed to the right pot.

### 5.2 Admin Personal Loans board (`src/components/personal-loans/`)
- `AddPenaltyDialog.tsx` — custom Rand amount + mandatory reason.
- Settlement actions on `PersonalLoanCard`:
  - "Settle via Savings (Rule A)" → `settle_loan_from_savings`
  - "Write Off as Bad Debt (Rule B)" → `write_off_loan`

### 5.3 Admin Member Management (`src/pages/admin/AdminMembers.tsx`)
- `RelinquishSlotDialog.tsx` — drop a slot, immediate, no retroactive arrears.
- `SlotTransferDialog.tsx` — bilateral transfer (Chairman/Treasurer sign-off), pro-rata valuation.
- `MemberExitDialog.tsx` — closing statement (contributions, joining fee, loan, penalties, net position) → settlement slip.

### 5.4 Bank Reconciliation module (`src/pages/admin/AdminBankReconciliation.tsx`)
- Upload bank statement CSV.
- Side-by-side matching screen (bank credits vs member slips).
- 1-click monthly bank charge / interest earned recording.

---

## 6. Out of scope (parked)

- Emergency settlement (committee still chatting).
- Full double-entry chart-of-accounts journal (future phase).
