-- Corrections applied together with pending migrations 0005-0016.

-- 1. Table access: RLS policies exist but the tables had no grants.
GRANT SELECT ON public.exit_settlements TO authenticated;
GRANT ALL ON public.exit_settlements TO service_role;
GRANT SELECT ON public.contribution_obligations TO authenticated;
GRANT ALL ON public.contribution_obligations TO service_role;

-- 2. Exit snapshot: penalties are already inside loans.outstanding_balance
--    (apply_loan_penalty adds them), and the joining fee is not refundable.
CREATE OR REPLACE FUNCTION public.compute_exit_snapshot(_member_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_savings numeric := 0;
  v_joining numeric := 0;
  v_loan_outstanding numeric := 0;
  v_penalties numeric := 0;
  v_offsets numeric := 0;
BEGIN
  SELECT COALESCE(SUM(contribution_balance), 0), COALESCE(SUM(joining_fee_balance), 0)
    INTO v_savings, v_joining
    FROM public.member_wallets WHERE member_user_id = _member_user_id;

  SELECT COALESCE(SUM(outstanding_balance), 0) INTO v_loan_outstanding
    FROM public.loans WHERE member_user_id = _member_user_id AND status IN ('approved', 'disbursed');

  SELECT COALESCE(SUM(amount), 0) INTO v_penalties
    FROM public.loan_penalties WHERE member_user_id = _member_user_id AND waived_at IS NULL;

  SELECT COALESCE(SUM(r.amount), 0) INTO v_offsets
    FROM public.loan_repayments r
    JOIN public.loans l ON l.id = r.loan_id
    WHERE l.member_user_id = _member_user_id AND r.source = 'savings_offset';

  RETURN jsonb_build_object(
    'member_user_id', _member_user_id,
    'contributions', ROUND(v_savings, 2),
    'joining_fee', ROUND(v_joining, 2),
    'joining_fee_refundable', false,
    'loan_outstanding', ROUND(v_loan_outstanding, 2),
    'penalties', ROUND(v_penalties, 2),
    'penalties_included_in_loan_outstanding', true,
    'savings_offsets', ROUND(v_offsets, 2),
    'net_position', ROUND(v_savings - v_loan_outstanding, 2),
    'captured_at', now()
  );
END;
$$;

-- 3. Coverage tracking only. The verified amount always posts to savings in
--    full; obligations and advance credit record which weeks it covers.
--    Tracking starts once the member has an obligation, so earlier payments
--    never become cover for later cycles.
CREATE OR REPLACE FUNCTION public.allocate_contribution(_member_user_id uuid, _amount numeric)
RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_remaining numeric := COALESCE(_amount, 0);
  v_alloc numeric;
  v_total_alloc numeric := 0;
  v_ob record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.contribution_obligations WHERE member_user_id = _member_user_id
  ) THEN
    RETURN 0;
  END IF;

  FOR v_ob IN
    SELECT id, amount_due
    FROM public.contribution_obligations
    WHERE member_user_id = _member_user_id AND status = 'open'
    ORDER BY due_on NULLS LAST, id
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0.005;
    v_alloc := LEAST(v_remaining, COALESCE(v_ob.amount_due, 0));
    IF v_alloc > 0 THEN
      UPDATE public.contribution_obligations
        SET amount_due = amount_due - v_alloc,
            status = CASE WHEN amount_due - v_alloc <= 0.005 THEN 'paid' ELSE 'open' END
        WHERE id = v_ob.id;
      v_remaining := v_remaining - v_alloc;
      v_total_alloc := v_total_alloc + v_alloc;
    END IF;
  END LOOP;

  IF v_remaining > 0.005 THEN
    UPDATE public.member_wallets
      SET advance_credit = advance_credit + v_remaining, updated_at = now()
      WHERE member_user_id = _member_user_id;
  END IF;

  RETURN ROUND(v_total_alloc, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_payment_verified()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
    IF NEW.base_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'weekly_contribution', NEW.base_amount, NEW.id, 'Weekly subscription payment', NEW.verified_by);
      PERFORM public.allocate_contribution(NEW.member_user_id, NEW.base_amount);
    END IF;
    IF NEW.loan_repayment_amount > 0 THEN
      IF NEW.loan_id IS NULL THEN RAISE EXCEPTION 'A loan is required for a loan repayment'; END IF;
      INSERT INTO public.loan_repayments (loan_id, amount, recorded_by, repayment_type, source, payment_id)
      VALUES (NEW.loan_id, NEW.loan_repayment_amount, NEW.verified_by, COALESCE(NEW.loan_repayment_type, 'part_payment'), 'payment_verification', NEW.id);
    END IF;
    IF NEW.joining_fee_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'joining_fee_payment', NEW.joining_fee_amount, NEW.id, 'Joining fee payment', NEW.verified_by);
    END IF;
    IF NEW.late_fine_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'late_fee', NEW.late_fine_amount, NEW.id, 'Late payment fine', NEW.verified_by);
    END IF;
    IF NEW.cash_fee_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'cash_fee', NEW.cash_fee_amount, NEW.id, 'Cash/ATM deposit fee', NEW.verified_by);
    END IF;
    IF NEW.emergency_total_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'emergency_contribution', NEW.emergency_total_amount, NEW.id, 'Emergency contribution', NEW.verified_by);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 4. Internal helpers are never callable through the API.
REVOKE ALL ON FUNCTION public.compute_exit_snapshot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.allocate_contribution(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_obligations_on_cycle() FROM PUBLIC, anon, authenticated;

-- 5. Ending the term notifies only recorded open obligations. The previous
--    slots x all-cycles estimate ignored join dates and slot changes.
CREATE OR REPLACE FUNCTION public.end_contribution_term()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_cycles_closed integer := 0;
  v_arrears integer := 0;
  r record;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  UPDATE public.contribution_settings SET catch_up_freeze = true WHERE id IS NOT NULL;

  UPDATE public.contribution_cycles SET is_closed = true WHERE is_closed = false;
  GET DIAGNOSTICS v_cycles_closed = ROW_COUNT;

  FOR r IN
    SELECT o.member_user_id AS user_id, SUM(o.amount_due) AS open_due
    FROM public.contribution_obligations o
    JOIN public.member_profiles mp ON mp.user_id = o.member_user_id AND mp.status = 'active'
    WHERE o.status = 'open'
    GROUP BY o.member_user_id
    HAVING SUM(o.amount_due) > 0.01
  LOOP
    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      r.user_id,
      'Term ended — please catch up',
      'The contribution term has ended. Your outstanding subscription shortfall is R'
        || ROUND(r.open_due, 2) || '. Please settle it as soon as possible.',
      'term_closed'
    );
    v_arrears := v_arrears + 1;
  END LOOP;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, metadata_json)
  VALUES (auth.uid(), 'CONTRIBUTION_TERM_ENDED', 'contribution_cycle',
    jsonb_build_object('cycles_closed', v_cycles_closed, 'arrears_notified', v_arrears));

  RETURN jsonb_build_object('cycles_closed', v_cycles_closed, 'arrears_notified', v_arrears);
END;
$$;

REVOKE ALL ON FUNCTION public.end_contribution_term() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_contribution_term() TO authenticated, service_role;

-- 6. Keep the working member statement. Migration 0008's version selects
--    columns d/t/desc_/amt that its first UNION branch never names, so it
--    fails at run time, and the statement screen only knows four entry types.
CREATE OR REPLACE FUNCTION public.get_member_statement(_user_id uuid)
 RETURNS TABLE(entry_date timestamp with time zone, entry_type text, description text, amount numeric, savings_balance numeric, loan_balance numeric)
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
    SELECT COALESCE(p.verified_at, p.submitted_at) AS d, 'contribution'::text AS t, 'Verified payment'::text AS desc_,
      (COALESCE(p.base_amount,0)+COALESCE(p.joining_fee_amount,0)+COALESCE(p.late_fine_amount,0)+COALESCE(p.cash_fee_amount,0)+COALESCE(p.emergency_total_amount,0))::numeric AS amt
    FROM payments p WHERE p.member_user_id = _user_id AND p.status = 'verified'
    UNION ALL
    SELECT COALESCE(l.disbursed_at, l.approved_at, l.requested_at), 'loan', (l.type::text || ' loan issued'), l.amount::numeric
    FROM loans l WHERE l.member_user_id = _user_id AND l.status IN ('approved','disbursed','repaid')
    UNION ALL
    SELECT COALESCE(l.disbursed_at, l.approved_at, l.requested_at), 'interest',
      ('Loan interest (' || COALESCE(l.interest_rate_percent::text,'0') || '%)'),
      COALESCE(l.interest_amount, 0)::numeric
    FROM loans l WHERE l.member_user_id = _user_id AND l.status IN ('approved','disbursed','repaid')
      AND COALESCE(l.interest_amount, 0) > 0
    UNION ALL
    SELECT lr.paid_at, 'repayment', 'Loan repayment', lr.amount::numeric
    FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id WHERE l.member_user_id = _user_id
    UNION ALL
    SELECT COALESCE(s.last_interest_applied_month::timestamptz, s.updated_at), 'interest', 'Additional interest applied',
      GREATEST(s.current_balance - s.original_amount, 0)::numeric
    FROM personal_loan_schedule s WHERE s.member_user_id = _user_id AND (s.current_balance - s.original_amount) > 0
  ),
  signed AS (
    SELECT u.d AS d, u.t AS t, u.desc_ AS desc_, u.amt AS amt,
      CASE WHEN u.t = 'contribution' THEN u.amt ELSE 0 END AS savings_delta,
      CASE u.t
        WHEN 'loan' THEN u.amt
        WHEN 'interest' THEN u.amt
        WHEN 'repayment' THEN -u.amt
        ELSE 0
      END AS loan_delta
    FROM unioned u WHERE u.amt IS NOT NULL AND u.amt <> 0
  ),
  ordered AS (
    SELECT s.d, s.t, s.desc_,
      CASE WHEN s.t = 'repayment' THEN -s.amt ELSE s.amt END AS display_amount,
      SUM(s.savings_delta) OVER (ORDER BY s.d ASC, s.t ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS sav_bal,
      SUM(s.loan_delta) OVER (ORDER BY s.d ASC, s.t ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS loan_bal
    FROM signed s
  )
  SELECT o.d, o.t, o.desc_, o.display_amount, o.sav_bal, o.loan_bal FROM ordered o ORDER BY o.d ASC, o.t ASC;
END;
$function$;