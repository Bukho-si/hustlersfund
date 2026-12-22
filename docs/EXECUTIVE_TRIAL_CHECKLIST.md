# Executive trial checklist — future seasons

Unmistakably-labelled trial against **isolated fixtures only**. Never run against
live member data. Database integration tests require `YEAR_END_TEST_DB_ISOLATED=true`
and must refuse the live app database (`VITE_SUPABASE_URL`). Browser checks cover
each Seasons button and member enrolment; no destructive action touches a real member.

Run order: open an isolated project, apply migrations `0019`–`0024`, then execute.

## 1. Season lengths — exact cycle counts and deadlines

- Open 38, 40 and 42-week seasons; confirm each generates exactly that many cycles.
- Confirm non-February start and weeks outside 38–42 are rejected.
- Confirm a second overlapping season is rejected.
- Confirm each cycle's deadline/closes-on matches the Tuesday-close / Wednesday 23:59 rule.

## 2. Slot defaults

- One-slot and three-slot members; confirm obligations = `weekly_rate × slots`.
- Delayed settings/profile loading does not double-post obligations.

## 3. Opt-in

- Opt-in, no opt-in, duplicate joining, later joining without retrospective arrears.
- No enrolment ⇒ no new-season obligation; loans remain independent.

## 4. Payments

- Partial, advance and late payments; a verified subscription credits **full** savings.
- Advance coverage tracks week coverage only (savings reconciles to verified payments).

## 5. Slot changes

- Slot relinquishment and dual-approved transfers; correct future dues and profit weights;
  past savings and funded slot-weeks are not erased.

## 6. Carried debt

- Previous-season loans, repayments after archive, members who do not rejoin.
- Debt shows as "previous season", counted once, never duplicated as a second loan.

## 7. Rule A / Rule B

- Rule A principal shortfall carried; Rule B recovery handover; unpaid/waived interest
  is never treated as earnings.

## 8. Reconciliation

- Bank charges, realised interest, non-cash savings offsets and reversals separated correctly.

## 9. Archive / open / rebuild / retry

- 2026 unchanged after archive; next-season savings R0; debt counted once.
- `recalculate_wallet_balance` after archive does **not** resurrect archived savings.

## 10. Season-only previews and closure

- Season-only profit preview; closure blockers; immutable records.
- End Season is blocked while verifications/reconciliation/settlements/transfers are open,
  and shows a clear reason.

## Regression

- Keep financial-rule and access tests. No destructive action on real members.
