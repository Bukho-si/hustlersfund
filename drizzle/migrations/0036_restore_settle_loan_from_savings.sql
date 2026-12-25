-- 0034 was applied as a pending journal entry alongside 0035 although it had been
-- reviewed as unsafe (it finalises the balance before the savings_offset repayment
-- row, which the repayment triggers then subtract again or reject).
-- Restore the definition from 0004_tighten_year_end_role_access verbatim.
CREATE OR REPLACE FUNCTION public.settle_loan_from_savings(_loan_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_principal numeric;
  v_savings numeric;
  v_offset numeric;
  v_shortfall numeric;
  v_waived numeric;
BEGIN
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  SELECT * INTO v_loan FROM public.loans WHERE id = _loan_id FOR UPDATE;
  IF NOT FOUND OR v_loan.status NOT IN ('approved', 'disbursed') THEN RAISE EXCEPTION 'Active loan not found'; END IF;
  IF NOT public.can_manage_loan(auth.uid(), v_loan.type) THEN RAISE EXCEPTION 'Not authorised for this loan type'; END IF;
  SELECT GREATEST(v_loan.amount - COALESCE(SUM(principal_amount), 0), 0) INTO v_principal FROM public.loan_repayments WHERE loan_id = _loan_id;
  v_waived := GREATEST(v_loan.outstanding_balance - v_principal, 0);
  SELECT contribution_balance INTO v_savings FROM public.member_wallets WHERE member_user_id = v_loan.member_user_id FOR UPDATE;
  v_savings := COALESCE(v_savings, 0);
  v_offset := LEAST(v_principal, v_savings);
  v_shortfall := v_principal - v_offset;
  UPDATE public.loans SET outstanding_balance = v_principal, status = 'approved'::public.loan_status, updated_at = now() WHERE id = _loan_id;
  UPDATE public.loan_penalties SET waived_at = now() WHERE loan_id = _loan_id AND waived_at IS NULL;
  IF v_offset > 0 THEN
    UPDATE public.member_wallets SET contribution_balance = contribution_balance - v_offset, updated_at = now() WHERE member_user_id = v_loan.member_user_id;
    INSERT INTO public.loan_repayments (loan_id, amount, recorded_by, repayment_type, source, principal_amount, interest_amount, penalty_amount)
    VALUES (_loan_id, v_offset, auth.uid(), 'part_payment', 'savings_offset', v_offset, 0, 0);
  ELSE
    UPDATE public.loans SET outstanding_balance = v_shortfall,
      status = CASE WHEN v_shortfall <= 0 THEN 'repaid'::public.loan_status ELSE 'approved'::public.loan_status END,
      updated_at = now() WHERE id = _loan_id;
    IF v_loan.type = 'personal' THEN
      UPDATE public.personal_loan_schedule SET current_balance = v_shortfall,
        status = CASE WHEN v_shortfall <= 0 THEN 'paid' WHEN due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END,
        updated_at = now() WHERE loan_id = _loan_id;
    END IF;
  END IF;
  UPDATE public.member_profiles SET profit_share_eligible = false, updated_at = now() WHERE user_id = v_loan.member_user_id;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'RULE_A_SAVINGS_OFFSET', 'loan', _loan_id,
    jsonb_build_object('member_user_id', v_loan.member_user_id, 'principal_before', v_principal, 'savings_offset', v_offset,
      'shortfall_carried', v_shortfall, 'interest_and_penalties_waived', v_waived, 'profit_share_forfeited', true));
  RETURN jsonb_build_object('loan_id', _loan_id, 'principal', v_principal, 'savings_offset', v_offset,
    'shortfall_carried', v_shortfall, 'interest_and_penalties_waived', v_waived, 'profit_share_forfeited', true);
END;
$$;

REVOKE ALL ON FUNCTION public.settle_loan_from_savings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_loan_from_savings(uuid) TO authenticated, service_role;