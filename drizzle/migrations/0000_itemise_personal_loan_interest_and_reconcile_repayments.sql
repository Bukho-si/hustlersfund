CREATE TABLE public.personal_loan_interest_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  member_user_id uuid NOT NULL,
  interest_month date NOT NULL,
  opening_balance numeric NOT NULL CHECK (opening_balance >= 0),
  interest_amount numeric NOT NULL,
  closing_balance numeric NOT NULL CHECK (closing_balance >= 0),
  source text NOT NULL CHECK (source IN ('automatic', 'manual')),
  reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX personal_loan_interest_entries_loan_month_idx
  ON public.personal_loan_interest_entries(loan_id, interest_month);
CREATE UNIQUE INDEX personal_loan_interest_entries_automatic_month_idx
  ON public.personal_loan_interest_entries(loan_id, interest_month)
  WHERE source = 'automatic';

GRANT SELECT ON public.personal_loan_interest_entries TO authenticated;
GRANT ALL ON public.personal_loan_interest_entries TO service_role;

ALTER TABLE public.personal_loan_interest_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members and admins can view personal loan interest entries"
ON public.personal_loan_interest_entries FOR SELECT
TO authenticated
USING (
  member_user_id = (select auth.uid())
  OR public.has_any_admin_role((select auth.uid()))
);

INSERT INTO public.personal_loan_interest_entries (
  loan_id, member_user_id, interest_month, opening_balance,
  interest_amount, closing_balance, source, reason, created_by, created_at
)
SELECT
  l.id,
  l.member_user_id,
  date_trunc('month', a.created_at)::date,
  (a.metadata_json->>'previous_outstanding')::numeric,
  (a.metadata_json->>'new_interest')::numeric - (a.metadata_json->>'previous_interest')::numeric,
  (a.metadata_json->>'new_outstanding')::numeric,
  'manual',
  nullif(concat_ws(' • ', a.metadata_json->>'cause', a.metadata_json->>'reason'), ''),
  a.actor_user_id,
  a.created_at
FROM public.audit_log a
JOIN public.loans l ON l.id = a.entity_id AND l.type = 'personal'
WHERE a.action = 'adjust_personal_loan_interest'
  AND a.metadata_json ? 'previous_outstanding'
  AND a.metadata_json ? 'new_outstanding'
  AND a.metadata_json ? 'previous_interest'
  AND a.metadata_json ? 'new_interest'
  AND (a.metadata_json->>'previous_outstanding')::numeric >= 0
  AND (a.metadata_json->>'new_outstanding')::numeric >= 0;

CREATE OR REPLACE FUNCTION public.recalculate_loan_on_repayment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_loan record;
  v_total_repaid numeric;
  v_remaining numeric;
BEGIN
  SELECT id, type, total_repayable, due_date, outstanding_balance, status
  INTO v_loan
  FROM public.loans
  WHERE id = NEW.loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF NEW.amount <= 0 THEN
    RAISE EXCEPTION 'Repayment must be greater than zero';
  END IF;

  IF v_loan.type = 'personal' THEN
    IF v_loan.outstanding_balance <= 0 THEN
      RAISE EXCEPTION 'This loan is already settled';
    END IF;
    IF NEW.amount > v_loan.outstanding_balance + 0.005 THEN
      RAISE EXCEPTION 'Repayment exceeds the outstanding balance';
    END IF;

    v_remaining := GREATEST(v_loan.outstanding_balance - NEW.amount, 0);

    INSERT INTO public.personal_loan_schedule (
      loan_id, member_user_id, due_date, original_amount, current_balance, status
    )
    SELECT
      v_loan.id, l.member_user_id, COALESCE(v_loan.due_date, now())::date,
      COALESCE(v_loan.total_repayable, l.amount), v_remaining,
      CASE
        WHEN v_remaining <= 0 THEN 'paid'
        WHEN v_loan.due_date < CURRENT_DATE THEN 'late'
        ELSE 'pending'
      END
    FROM public.loans l
    WHERE l.id = v_loan.id
    ON CONFLICT DO NOTHING;

    UPDATE public.personal_loan_schedule
    SET current_balance = v_remaining,
        status = CASE
          WHEN v_remaining <= 0 THEN 'paid'
          WHEN due_date < CURRENT_DATE THEN 'late'
          ELSE 'pending'
        END,
        updated_at = now()
    WHERE loan_id = v_loan.id;
  ELSE
    SELECT COALESCE(SUM(amount), 0) INTO v_total_repaid
    FROM public.loan_repayments
    WHERE loan_id = NEW.loan_id;
    v_remaining := GREATEST(COALESCE(v_loan.total_repayable, 0) - v_total_repaid, 0);
  END IF;

  UPDATE public.loans
  SET outstanding_balance = v_remaining,
      status = CASE
        WHEN v_remaining <= 0 THEN 'repaid'::public.loan_status
        WHEN status = 'repaid' AND v_remaining > 0 THEN 'approved'::public.loan_status
        ELSE status
      END,
      updated_at = now()
  WHERE id = NEW.loan_id;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accrue_personal_loan_interest()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  rec record;
  v_months_late integer;
  v_month_index integer;
  v_current_month date := date_trunc('month', now())::date;
  v_interest_month date;
  v_opening numeric;
  v_interest numeric;
  v_closing numeric;
  v_cap numeric;
  v_processed integer := 0;
  v_updated integer := 0;
BEGIN
  FOR rec IN
    SELECT s.*, l.amount AS principal, l.member_user_id AS loan_member_id
    FROM public.personal_loan_schedule s
    JOIN public.loans l ON l.id = s.loan_id
    WHERE l.type = 'personal'
      AND l.status IN ('approved', 'disbursed')
      AND l.outstanding_balance > 0
      AND s.status <> 'paid'
      AND s.current_balance > 0
      AND s.due_date < CURRENT_DATE
  LOOP
    v_processed := v_processed + 1;
    v_months_late := GREATEST(0,
      (EXTRACT(YEAR FROM age(CURRENT_DATE, rec.due_date)) * 12
       + EXTRACT(MONTH FROM age(CURRENT_DATE, rec.due_date)))::integer
    );

    IF v_months_late <= COALESCE(rec.months_late, 0) THEN
      IF rec.status <> 'late' THEN
        UPDATE public.personal_loan_schedule
        SET status = 'late', updated_at = now()
        WHERE id = rec.id;
      END IF;
      CONTINUE;
    END IF;

    v_opening := rec.current_balance;
    v_cap := rec.principal * 1.5;

    FOR v_month_index IN COALESCE(rec.months_late, 0) + 1 .. v_months_late LOOP
      v_interest_month := date_trunc(
        'month', rec.due_date + (v_month_index || ' months')::interval
      )::date;

      IF EXISTS (
        SELECT 1 FROM public.personal_loan_interest_entries
        WHERE loan_id = rec.loan_id
          AND interest_month = v_interest_month
          AND source = 'automatic'
      ) THEN
        CONTINUE;
      END IF;

      v_interest := ROUND(LEAST(
        v_opening * 0.15,
        GREATEST(v_cap - v_opening, 0)
      )::numeric, 2);
      v_closing := v_opening + v_interest;

      INSERT INTO public.personal_loan_interest_entries (
        loan_id, member_user_id, interest_month, opening_balance,
        interest_amount, closing_balance, source, reason
      ) VALUES (
        rec.loan_id, rec.loan_member_id, v_interest_month, v_opening,
        v_interest, v_closing, 'automatic',
        CASE WHEN v_interest = 0 THEN '1.5× principal cap reached' ELSE '15% monthly late interest' END
      );

      v_opening := v_closing;
    END LOOP;

    UPDATE public.personal_loan_schedule
    SET current_balance = v_opening,
        months_late = v_months_late,
        last_interest_applied_month = v_current_month,
        status = 'late',
        updated_at = now()
    WHERE id = rec.id;

    UPDATE public.loans l
    SET outstanding_balance = v_opening,
        updated_at = now()
    WHERE l.id = rec.loan_id;

    v_updated := v_updated + 1;
  END LOOP;

  RETURN jsonb_build_object('processed', v_processed, 'updated', v_updated, 'run_at', now());
END;
$function$;

CREATE OR REPLACE FUNCTION public.adjust_personal_loan_interest(
  _loan_id uuid,
  _new_interest numeric,
  _reason text,
  _cause text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_loan record;
  v_repaid numeric;
  v_principal_remaining numeric;
  v_previous_interest numeric;
  v_new_balance numeric;
BEGIN
  IF NOT public.has_any_admin_role((select auth.uid())) THEN
    RAISE EXCEPTION 'Not authorised to adjust loan interest';
  END IF;
  IF _new_interest IS NULL OR _new_interest < 0 THEN
    RAISE EXCEPTION 'Interest must be a non-negative number';
  END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN
    RAISE EXCEPTION 'A reason is required';
  END IF;

  SELECT * INTO v_loan FROM public.loans
  WHERE id = _loan_id AND type = 'personal'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Personal loan not found';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_repaid
  FROM public.loan_repayments WHERE loan_id = _loan_id;

  v_principal_remaining := GREATEST(v_loan.amount - v_repaid, 0);
  v_previous_interest := GREATEST(v_loan.outstanding_balance - v_principal_remaining, 0);
  v_new_balance := ROUND(v_principal_remaining + _new_interest, 2);

  INSERT INTO public.personal_loan_schedule (
    loan_id, member_user_id, due_date, original_amount, current_balance, status
  ) VALUES (
    _loan_id, v_loan.member_user_id, COALESCE(v_loan.due_date, now())::date,
    COALESCE(v_loan.total_repayable, v_loan.amount), v_new_balance,
    CASE WHEN v_new_balance <= 0 THEN 'paid' WHEN v_loan.due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END
  )
  ON CONFLICT DO NOTHING;

  UPDATE public.personal_loan_schedule
  SET current_balance = v_new_balance,
      status = CASE WHEN v_new_balance <= 0 THEN 'paid' WHEN due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END,
      updated_at = now()
  WHERE loan_id = _loan_id;

  INSERT INTO public.personal_loan_interest_entries (
    loan_id, member_user_id, interest_month, opening_balance,
    interest_amount, closing_balance, source, reason, created_by
  ) VALUES (
    _loan_id, v_loan.member_user_id, date_trunc('month', now())::date,
    v_loan.outstanding_balance, _new_interest - v_previous_interest,
    v_new_balance, 'manual', nullif(concat_ws(' • ', _cause, btrim(_reason)), ''), auth.uid()
  );

  UPDATE public.loans
  SET outstanding_balance = v_new_balance,
      status = CASE
        WHEN v_new_balance <= 0 THEN 'repaid'::public.loan_status
        WHEN status = 'repaid' THEN 'approved'::public.loan_status
        ELSE status
      END,
      updated_at = now()
  WHERE id = _loan_id;

  INSERT INTO public.audit_log (
    actor_user_id, action, entity_type, entity_id, metadata_json
  ) VALUES (
    auth.uid(), 'adjust_personal_loan_interest', 'loan', _loan_id,
    jsonb_build_object(
      'member_user_id', v_loan.member_user_id,
      'previous_outstanding', v_loan.outstanding_balance,
      'previous_interest', v_previous_interest,
      'new_interest', _new_interest,
      'new_outstanding', v_new_balance,
      'cause', _cause,
      'reason', btrim(_reason)
    )
  );

  RETURN jsonb_build_object('loan_id', _loan_id, 'new_outstanding', v_new_balance);
END;
$function$;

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
           SUM(v_opening_balance + COALESCE(i.amount, 0) - COALESCE(r.amount, 0))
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

REVOKE EXECUTE ON FUNCTION public.adjust_personal_loan_interest(uuid, numeric, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adjust_personal_loan_interest(uuid, numeric, text, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_personal_loan_interest_schedule(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_personal_loan_interest_schedule(uuid) TO authenticated, service_role;