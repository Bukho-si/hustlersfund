-- ============================================================================
-- Task 7 — Member mini-statement pot standardisation (deeptask.md §4)
-- Separate cash repayments vs savings offsets, principal/interest/penalty, and
-- show penalties + waiver reasons as distinct lines.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_member_statement(_user_id uuid)
 RETURNS TABLE(entry_date timestamptz, entry_type text, description text, amount numeric, savings_balance numeric, loan_balance numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF auth.uid() <> _user_id AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  WITH unioned AS (
    -- Weekly subscription (savings) — base amount only.
    SELECT COALESCE(p.verified_at, p.submitted_at), 'contribution'::text, 'Weekly subscription'::text,
      COALESCE(p.base_amount, 0)::numeric
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified' AND COALESCE(p.base_amount, 0) > 0

    UNION ALL
    SELECT COALESCE(p.verified_at, p.submitted_at), 'joining_fee', 'Joining fee', COALESCE(p.joining_fee_amount, 0)::numeric
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified' AND COALESCE(p.joining_fee_amount, 0) > 0

    UNION ALL
    SELECT COALESCE(p.verified_at, p.submitted_at), 'late_fine', 'Late payment fine', COALESCE(p.late_fine_amount, 0)::numeric
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified' AND COALESCE(p.late_fine_amount, 0) > 0

    UNION ALL
    SELECT COALESCE(p.verified_at, p.submitted_at), 'cash_fee', 'Cash/ATM deposit fee', COALESCE(p.cash_fee_amount, 0)::numeric
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified' AND COALESCE(p.cash_fee_amount, 0) > 0

    UNION ALL
    SELECT COALESCE(p.verified_at, p.submitted_at), 'emergency', 'Emergency contribution', COALESCE(p.emergency_total_amount, 0)::numeric
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified' AND COALESCE(p.emergency_total_amount, 0) > 0

    UNION ALL
    -- Loan issued.
    SELECT COALESCE(l.disbursed_at, l.approved_at, l.requested_at), 'loan', (l.type::text || ' loan issued'), l.amount::numeric
    FROM loans l WHERE l.member_user_id = _user_id AND l.status IN ('approved', 'disbursed', 'repaid')

    UNION ALL
    -- Upfront interest.
    SELECT COALESCE(l.disbursed_at, l.approved_at, l.requested_at), 'interest', ('Loan interest (' || COALESCE(l.interest_rate_percent::text, '0') || '%)'), COALESCE(l.interest_amount, 0)::numeric
    FROM loans l WHERE l.member_user_id = _user_id AND l.status IN ('approved', 'disbursed', 'repaid') AND COALESCE(l.interest_amount, 0) > 0

    UNION ALL
    -- Cash principal repayment.
    SELECT lr.paid_at, 'principal_repayment', 'Loan principal repayment', COALESCE(lr.principal_amount, 0)::numeric
    FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id
    WHERE l.member_user_id = _user_id AND lr.source <> 'savings_offset' AND COALESCE(lr.principal_amount, 0) > 0

    UNION ALL
    -- Cash interest repayment.
    SELECT lr.paid_at, 'interest_repayment', 'Loan interest repayment', COALESCE(lr.interest_amount, 0)::numeric
    FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id
    WHERE l.member_user_id = _user_id AND lr.source <> 'savings_offset' AND COALESCE(lr.interest_amount, 0) > 0

    UNION ALL
    -- Cash penalty repayment.
    SELECT lr.paid_at, 'penalty_repayment', 'Loan penalty repayment', COALESCE(lr.penalty_amount, 0)::numeric
    FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id
    WHERE l.member_user_id = _user_id AND lr.source <> 'savings_offset' AND COALESCE(lr.penalty_amount, 0) > 0

    UNION ALL
    -- Non-cash savings offset.
    SELECT lr.paid_at, 'savings_offset', 'Savings offset (non-cash)', lr.amount::numeric
    FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id
    WHERE l.member_user_id = _user_id AND lr.source = 'savings_offset'

    UNION ALL
    -- Applied penalty with reason.
    SELECT lp.created_at, 'penalty', ('Penalty: ' || COALESCE(lp.reason, '')), lp.amount::numeric
    FROM loan_penalties lp WHERE lp.member_user_id = _user_id AND lp.waived_at IS NULL

    UNION ALL
    -- Waived penalty with reason.
    SELECT lp.waived_at, 'penalty_waived', ('Penalty waived: ' || COALESCE(lp.reason, '')), lp.amount::numeric
    FROM loan_penalties lp WHERE lp.member_user_id = _user_id AND lp.waived_at IS NOT NULL
  ),
  signed AS (
    SELECT d, t, desc_, amt,
      CASE
        WHEN t = 'contribution' THEN amt
        WHEN t = 'savings_offset' THEN -amt
        ELSE 0
      END AS savings_delta,
      CASE t
        WHEN 'loan' THEN amt
        WHEN 'interest' THEN amt
        WHEN 'penalty' THEN amt
        WHEN 'principal_repayment' THEN -amt
        WHEN 'interest_repayment' THEN -amt
        WHEN 'penalty_repayment' THEN -amt
        WHEN 'savings_offset' THEN -amt
        WHEN 'penalty_waived' THEN -amt
        ELSE 0
      END AS loan_delta
    FROM unioned WHERE amt IS NOT NULL AND amt <> 0
  ),
  ordered AS (
    SELECT d, t, desc_,
      CASE
        WHEN t IN ('principal_repayment', 'interest_repayment', 'penalty_repayment', 'savings_offset', 'penalty_waived') THEN -amt
        ELSE amt
      END AS display_amount,
      SUM(savings_delta) OVER (ORDER BY d ASC, t ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS sav_bal,
      SUM(loan_delta) OVER (ORDER BY d ASC, t ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS loan_bal
    FROM signed
  )
  SELECT d, t, desc_, display_amount, sav_bal, loan_bal FROM ordered ORDER BY d ASC, t ASC;
END;
$function$;
