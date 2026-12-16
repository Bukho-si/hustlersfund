
CREATE OR REPLACE FUNCTION public.is_fund_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin', 'super_admin')
  )
$$;

CREATE OR REPLACE FUNCTION public.can_manage_loan(_user_id uuid, _loan_type public.loan_type)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND (
      role IN ('admin', 'super_admin')
      OR role = CASE WHEN _loan_type = 'personal' THEN 'personal_loan_admin'::public.app_role
                     ELSE 'petrol_loan_admin'::public.app_role END
    )
  )
$$;


CREATE OR REPLACE FUNCTION public.apply_loan_penalty(_loan_id uuid, _amount numeric, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_new_balance numeric;
  v_penalty_id uuid;
BEGIN
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Penalty must be greater than zero'; END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO v_loan FROM public.loans WHERE id = _loan_id FOR UPDATE;
  IF NOT FOUND OR v_loan.status NOT IN ('approved', 'disbursed') THEN RAISE EXCEPTION 'Active loan not found'; END IF;
  IF NOT public.can_manage_loan(auth.uid(), v_loan.type) THEN RAISE EXCEPTION 'Not authorised for this loan type'; END IF;
  INSERT INTO public.loan_penalties (loan_id, member_user_id, amount, reason, created_by)
  VALUES (_loan_id, v_loan.member_user_id, _amount, btrim(_reason), auth.uid()) RETURNING id INTO v_penalty_id;
  v_new_balance := ROUND(v_loan.outstanding_balance + _amount, 2);
  UPDATE public.loans SET outstanding_balance = v_new_balance, total_repayable = COALESCE(total_repayable, amount) + _amount, updated_at = now() WHERE id = _loan_id;
  IF v_loan.type = 'personal' THEN
    UPDATE public.personal_loan_schedule SET current_balance = v_new_balance,
      status = CASE WHEN due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END, updated_at = now() WHERE loan_id = _loan_id;
  END IF;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'LOAN_PENALTY_APPLIED', 'loan', _loan_id,
    jsonb_build_object('penalty_id', v_penalty_id, 'member_user_id', v_loan.member_user_id, 'amount', _amount, 'reason', btrim(_reason), 'new_outstanding', v_new_balance));
  RETURN jsonb_build_object('penalty_id', v_penalty_id, 'new_outstanding', v_new_balance);
END;
$$;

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

CREATE OR REPLACE FUNCTION public.write_off_loan(_loan_id uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_principal numeric;
  v_savings numeric;
  v_consumed numeric;
  v_written_off numeric;
  v_waived numeric;
BEGIN
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO v_loan FROM public.loans WHERE id = _loan_id FOR UPDATE;
  IF NOT FOUND OR v_loan.status NOT IN ('approved', 'disbursed') THEN RAISE EXCEPTION 'Active loan not found'; END IF;
  IF NOT public.can_manage_loan(auth.uid(), v_loan.type) THEN RAISE EXCEPTION 'Not authorised for this loan type'; END IF;
  SELECT GREATEST(v_loan.amount - COALESCE(SUM(principal_amount), 0), 0) INTO v_principal FROM public.loan_repayments WHERE loan_id = _loan_id;
  v_waived := GREATEST(v_loan.outstanding_balance - v_principal, 0);
  SELECT contribution_balance INTO v_savings FROM public.member_wallets WHERE member_user_id = v_loan.member_user_id FOR UPDATE;
  v_savings := COALESCE(v_savings, 0);
  v_consumed := LEAST(v_principal, v_savings);
  v_written_off := v_principal - v_consumed;
  UPDATE public.loans SET outstanding_balance = v_principal, status = 'approved'::public.loan_status, updated_at = now() WHERE id = _loan_id;
  UPDATE public.loan_penalties SET waived_at = now() WHERE loan_id = _loan_id AND waived_at IS NULL;
  IF v_consumed > 0 THEN
    UPDATE public.member_wallets SET contribution_balance = contribution_balance - v_consumed, updated_at = now() WHERE member_user_id = v_loan.member_user_id;
    INSERT INTO public.loan_repayments (loan_id, amount, recorded_by, repayment_type, source, principal_amount, interest_amount, penalty_amount)
    VALUES (_loan_id, v_consumed, auth.uid(), 'part_payment', 'savings_offset', v_consumed, 0, 0);
  END IF;
  UPDATE public.loans SET outstanding_balance = 0, status = 'repaid'::public.loan_status,
    written_off_at = now(), write_off_reason = btrim(_reason), write_off_amount = v_written_off, updated_at = now() WHERE id = _loan_id;
  UPDATE public.member_wallets SET
    personal_loan_balance = CASE WHEN v_loan.type = 'personal' THEN GREATEST(personal_loan_balance - v_written_off, 0) ELSE personal_loan_balance END,
    petrol_loan_balance = CASE WHEN v_loan.type = 'petrol' THEN GREATEST(petrol_loan_balance - v_written_off, 0) ELSE petrol_loan_balance END,
    updated_at = now() WHERE member_user_id = v_loan.member_user_id;
  IF v_loan.type = 'personal' THEN
    UPDATE public.personal_loan_schedule SET current_balance = 0, status = 'paid', updated_at = now() WHERE loan_id = _loan_id;
  END IF;
  UPDATE public.member_profiles SET status = 'exited'::public.member_status, profit_share_eligible = false, updated_at = now() WHERE user_id = v_loan.member_user_id;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'RULE_B_BAD_DEBT_WRITE_OFF', 'loan', _loan_id,
    jsonb_build_object('member_user_id', v_loan.member_user_id, 'principal_before', v_principal, 'savings_consumed', v_consumed,
      'bad_debt_principal', v_written_off, 'interest_and_penalties_waived', v_waived, 'reason', btrim(_reason), 'member_exited', true));
  RETURN jsonb_build_object('loan_id', _loan_id, 'savings_consumed', v_consumed,
    'written_off', v_written_off, 'interest_and_penalties_waived', v_waived, 'member_evicted', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.relinquish_member_slots(_member_profile_id uuid, _slots_to_drop integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_profile public.member_profiles%ROWTYPE;
  v_new_slots integer;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _slots_to_drop IS NULL OR _slots_to_drop < 1 THEN RAISE EXCEPTION 'Slots to drop must be positive'; END IF;
  SELECT * INTO v_profile FROM public.member_profiles WHERE id = _member_profile_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
  v_new_slots := v_profile.membership_slots - _slots_to_drop;
  IF v_new_slots < 1 THEN RAISE EXCEPTION 'A member must retain at least one slot'; END IF;
  UPDATE public.member_profiles SET membership_slots = v_new_slots, updated_at = now() WHERE id = _member_profile_id;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'SLOT_RELINQUISHED', 'member_profile', _member_profile_id,
    jsonb_build_object('member_user_id', v_profile.user_id, 'dropped', _slots_to_drop,
      'from', v_profile.membership_slots, 'to', v_new_slots, 'retroactive_arrears', false));
  RETURN jsonb_build_object('member_profile_id', _member_profile_id, 'slots', v_new_slots);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_bank_charge(_org_id uuid DEFAULT NULL, _amount numeric DEFAULT 0, _reason text DEFAULT NULL, _reference text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Charge must be greater than zero'; END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN RAISE EXCEPTION 'A reason is required'; END IF;
  INSERT INTO public.bank_reconciliations (org_id, statement_date, raw_reference, gross_amount, charges_amount, net_amount, reason, status, created_by)
  VALUES (_org_id, CURRENT_DATE, NULLIF(btrim(_reference), ''), 0, _amount, -_amount, btrim(_reason), 'matched', auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'BANK_CHARGE_RECORDED', 'bank_reconciliation', v_id,
    jsonb_build_object('amount', _amount, 'reason', btrim(_reason), 'reference', _reference));
  RETURN jsonb_build_object('recorded', true, 'id', v_id, 'charge', _amount, 'reason', btrim(_reason));
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_deposit(_org_id uuid DEFAULT NULL, _entry_id uuid DEFAULT NULL, _net_amount numeric DEFAULT 0, _charges_amount numeric DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _entry_id IS NULL THEN RAISE EXCEPTION 'A verified payment is required'; END IF;
  IF _net_amount IS NULL OR _net_amount <= 0 THEN RAISE EXCEPTION 'Net deposit must be greater than zero'; END IF;
  IF _charges_amount IS NULL OR _charges_amount < 0 THEN RAISE EXCEPTION 'Charges cannot be negative'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE id = _entry_id AND status = 'verified') THEN RAISE EXCEPTION 'Verified payment not found'; END IF;
  INSERT INTO public.bank_reconciliations (org_id, statement_date, gross_amount, charges_amount, net_amount, status, matched_entry_id, created_by)
  VALUES (_org_id, CURRENT_DATE, _net_amount + _charges_amount, _charges_amount, _net_amount, 'matched', _entry_id, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'BANK_DEPOSIT_RECONCILED', 'bank_reconciliation', v_id,
    jsonb_build_object('payment_id', _entry_id, 'net', _net_amount, 'charges', _charges_amount));
  RETURN jsonb_build_object('matched', true, 'id', v_id, 'entry_id', _entry_id, 'net', _net_amount, 'charges', _charges_amount);
END;
$$;


DROP POLICY IF EXISTS "Members view own penalties and admins view all" ON public.loan_penalties;
CREATE POLICY "Members view own penalties and admins view all" ON public.loan_penalties FOR SELECT TO authenticated
  USING (
    member_user_id = auth.uid()
    OR public.can_manage_loan(auth.uid(), (SELECT type FROM public.loans WHERE id = loan_id))
  );

DROP POLICY IF EXISTS "Admins view slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins view slot transfers" ON public.slot_transfers FOR SELECT TO authenticated
  USING (public.is_fund_admin(auth.uid()));
DROP POLICY IF EXISTS "Admins insert slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins insert slot transfers" ON public.slot_transfers FOR INSERT TO authenticated
  WITH CHECK (public.is_fund_admin(auth.uid()) AND from_member_user_id <> to_member_user_id);

DROP POLICY IF EXISTS "Admins view bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins view bank reconciliations" ON public.bank_reconciliations FOR SELECT TO authenticated
  USING (public.is_fund_admin(auth.uid()));
DROP POLICY IF EXISTS "Admins insert bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins insert bank reconciliations" ON public.bank_reconciliations FOR INSERT TO authenticated
  WITH CHECK (public.is_fund_admin(auth.uid()));
