CREATE OR REPLACE FUNCTION public.get_personal_loan_interest_schedule(_loan_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_loan record;
  v_schedule record;
  v_total_repaid numeric;
  v_itemised_interest numeric;
  v_late_interest numeric;
  v_carried_interest numeric;
  v_opening_balance numeric;
  v_months_late integer;
  v_start_month date;
  v_end_month date;
  v_months jsonb;
BEGIN
  SELECT l.*, mp.full_name INTO v_loan
  FROM public.loans l
  LEFT JOIN public.member_profiles mp ON mp.user_id = l.member_user_id
  WHERE l.id = _loan_id AND l.type = 'personal';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Personal loan not found';
  END IF;
  IF v_loan.member_user_id <> (select auth.uid())
     AND NOT public.has_any_admin_role((select auth.uid())) THEN
    RAISE EXCEPTION 'Not authorised to view this loan schedule';
  END IF;

  SELECT * INTO v_schedule FROM public.personal_loan_schedule WHERE loan_id = _loan_id;
  SELECT COALESCE(SUM(amount), 0) INTO v_total_repaid FROM public.loan_repayments WHERE loan_id = _loan_id;
  SELECT COALESCE(SUM(interest_amount), 0) INTO v_itemised_interest
  FROM public.personal_loan_interest_entries WHERE loan_id = _loan_id;

  v_late_interest := v_loan.outstanding_balance + v_total_repaid - COALESCE(v_loan.total_repayable, v_loan.amount);
  v_carried_interest := v_late_interest - v_itemised_interest;
  v_opening_balance := COALESCE(v_loan.total_repayable, v_loan.amount) + v_carried_interest;
  v_start_month := date_trunc('month', COALESCE(v_loan.approved_at, v_loan.requested_at))::date;
  v_end_month := date_trunc('month', now())::date;

  v_months_late := GREATEST(
    COALESCE(v_schedule.months_late, 0),
    CASE
      WHEN v_loan.status IN ('approved', 'disbursed') AND v_loan.due_date < CURRENT_DATE THEN
        (EXTRACT(YEAR FROM age(CURRENT_DATE, v_loan.due_date::date)) * 12
         + EXTRACT(MONTH FROM age(CURRENT_DATE, v_loan.due_date::date)))::integer
      ELSE 0
    END
  );

  WITH months AS (
    SELECT generate_series(v_start_month, v_end_month, interval '1 month')::date AS month
  ), interest AS (
    SELECT interest_month AS month, SUM(interest_amount) AS amount,
           string_agg(DISTINCT reason, ' • ') FILTER (WHERE reason IS NOT NULL) AS details
    FROM public.personal_loan_interest_entries
    WHERE loan_id = _loan_id
    GROUP BY interest_month
  ), repayments AS (
    SELECT date_trunc('month', paid_at)::date AS month, SUM(amount) AS amount
    FROM public.loan_repayments
    WHERE loan_id = _loan_id
    GROUP BY date_trunc('month', paid_at)::date
  ), rows AS (
    SELECT m.month,
           COALESCE(i.amount, 0) AS interest_added,
           COALESCE(r.amount, 0) AS repayments,
           i.details,
           v_opening_balance + SUM(COALESCE(i.amount, 0) - COALESCE(r.amount, 0))
             OVER (ORDER BY m.month ROWS UNBOUNDED PRECEDING) AS closing_balance
    FROM months m
    LEFT JOIN interest i ON i.month = m.month
    LEFT JOIN repayments r ON r.month = m.month
  )
  SELECT jsonb_agg(jsonb_build_object(
    'month', month,
    'interest_added', interest_added,
    'repayments', repayments,
    'closing_balance', closing_balance,
    'details', details,
    'is_after_due', v_loan.due_date IS NOT NULL AND month > date_trunc('month', v_loan.due_date)::date
  ) ORDER BY month) INTO v_months
  FROM rows;

  RETURN jsonb_build_object(
    'loan', jsonb_build_object(
      'id', v_loan.id,
      'member_name', v_loan.full_name,
      'principal', v_loan.amount,
      'upfront_interest', COALESCE(v_loan.interest_amount, 0),
      'total_repayable', COALESCE(v_loan.total_repayable, v_loan.amount),
      'outstanding_balance', v_loan.outstanding_balance,
      'total_repaid', v_total_repaid,
      'late_interest', v_late_interest,
      'carried_interest', v_carried_interest,
      'itemised_interest', v_itemised_interest,
      'opening_balance', v_opening_balance,
      'due_date', v_loan.due_date,
      'status', v_loan.status,
      'months_late', v_months_late,
      'interest_cap', v_loan.amount * 1.5,
      'schedule_balance', v_schedule.current_balance,
      'needs_review', (
        (v_loan.status = 'repaid' AND v_loan.outstanding_balance > 0)
        OR (v_schedule.id IS NOT NULL AND abs(v_schedule.current_balance - v_loan.outstanding_balance) > 0.01)
        OR (v_loan.outstanding_balance + v_total_repaid > v_loan.amount * 1.5 + 0.01)
      )
    ),
    'months', COALESCE(v_months, '[]'::jsonb)
  );
END;
$function$;