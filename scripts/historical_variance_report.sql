-- ============================================================================
-- Historical variance report — year-end settlement (READ-ONLY)
--
-- Identifies historical repayments and loans whose recorded allocation may be
-- wrong, and proposes member-by-member corrections. NOTHING here applies a
-- change; every section is a SELECT. Export each section to CSV and obtain
-- Bukhosi / committee approval before applying any correction.
--
-- Authoritative policy: deeptask.md §2.4 and docs/YEAR_END_SETTLEMENT.md.
--
-- Run against an isolated/staging database or read-only replica, not production.
-- ============================================================================

-- 1. Repayments whose principal/interest/penalty split does not equal the total
--    (allocation mismatch or unallocated remainder).
SELECT
  mp.full_name AS member,
  l.type AS loan_type,
  r.id AS repayment_id,
  r.loan_id,
  r.amount,
  COALESCE(r.principal_amount, 0) AS principal,
  COALESCE(r.interest_amount, 0) AS interest,
  COALESCE(r.penalty_amount, 0) AS penalty,
  r.repayment_type,
  r.source,
  r.paid_at,
  ROUND(
    r.amount - (COALESCE(r.principal_amount,0) + COALESCE(r.interest_amount,0) + COALESCE(r.penalty_amount,0)),
    2
  ) AS unallocated
FROM public.loan_repayments r
JOIN public.loans l ON l.id = r.loan_id
LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
WHERE ABS(
  r.amount - (COALESCE(r.principal_amount,0) + COALESCE(r.interest_amount,0) + COALESCE(r.penalty_amount,0))
) > 0.01
ORDER BY mp.full_name, r.paid_at;

-- 2. Interest-only repayments recorded entirely as principal (the historical
--    backfill treated every old repayment as principal; these need re-review).
SELECT
  mp.full_name AS member,
  l.type AS loan_type,
  r.id AS repayment_id,
  r.loan_id,
  r.amount,
  COALESCE(r.principal_amount, 0) AS principal_recorded,
  COALESCE(r.interest_amount, 0) AS interest_recorded,
  r.paid_at,
  'proposed: reclassify R' || r.amount || ' from principal to interest (requires approval)' AS proposed_correction
FROM public.loan_repayments r
JOIN public.loans l ON l.id = r.loan_id
LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
WHERE r.repayment_type = 'interest_only'
  AND COALESCE(r.interest_amount, 0) = 0
  AND COALESCE(r.principal_amount, 0) > 0
ORDER BY mp.full_name, r.paid_at;

-- 3. Loans marked repaid that still carry a non-zero outstanding balance
--    (legacy balance that must be explained or written off before payout).
SELECT
  mp.full_name AS member,
  l.id AS loan_id,
  l.type AS loan_type,
  l.amount AS principal,
  COALESCE(l.interest_amount, 0) AS upfront_interest,
  COALESCE(l.total_repayable, l.amount) AS total_repayable,
  l.outstanding_balance,
  l.status,
  l.written_off_at,
  l.write_off_reason,
  (SELECT COALESCE(SUM(amount), 0) FROM public.loan_repayments r WHERE r.loan_id = l.id) AS total_repaid
FROM public.loans l
LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
WHERE l.status = 'repaid'
  AND COALESCE(l.outstanding_balance, 0) > 0.01
ORDER BY mp.full_name, l.id;

-- 4. Loans whose outstanding balance exceeds the 1.5× principal cap
--    (review before the year-end close).
SELECT
  mp.full_name AS member,
  l.id AS loan_id,
  l.type AS loan_type,
  l.amount AS principal,
  l.outstanding_balance,
  ROUND(l.amount * 1.5, 2) AS interest_cap,
  ROUND(l.outstanding_balance - l.amount * 1.5, 2) AS over_cap
FROM public.loans l
LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
WHERE COALESCE(l.outstanding_balance, 0) > l.amount * 1.5 + 0.01
ORDER BY mp.full_name, l.id;

-- 5. Schedule vs loan balance mismatches (personal loans) — the two sources of
--    truth disagree, so the member's statement needs reconciliation.
SELECT
  mp.full_name AS member,
  l.id AS loan_id,
  l.outstanding_balance AS loan_outstanding,
  s.current_balance AS schedule_balance,
  ROUND(l.outstanding_balance - COALESCE(s.current_balance, 0), 2) AS difference,
  s.status AS schedule_status,
  s.months_late
FROM public.loans l
JOIN public.personal_loan_schedule s ON s.loan_id = l.id
LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
WHERE l.type = 'personal'
  AND ABS(l.outstanding_balance - COALESCE(s.current_balance, 0)) > 0.01
ORDER BY mp.full_name, l.id;
