-- Year-End Settlement & Bank Reconciliation — Safe Phase 1

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS loan_repayment_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loan_id uuid,
  ADD COLUMN IF NOT EXISTS loan_type text CHECK (loan_type IN ('petrol', 'personal')),
  ADD COLUMN IF NOT EXISTS loan_repayment_type text CHECK (loan_repayment_type IN ('interest_only', 'part_payment', 'full_payment'));
CREATE INDEX IF NOT EXISTS idx_payments_loan_id ON public.payments(loan_id);

ALTER TABLE public.loan_repayments
  ADD COLUMN IF NOT EXISTS principal_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS penalty_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS repayment_type text NOT NULL DEFAULT 'part_payment' CHECK (repayment_type IN ('interest_only', 'part_payment', 'full_payment')),
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'admin_record' CHECK (source IN ('payment_verification', 'admin_record', 'savings_offset')),
  ADD COLUMN IF NOT EXISTS payment_id uuid;

UPDATE public.loan_repayments
SET principal_amount = amount, interest_amount = 0, penalty_amount = 0
WHERE principal_amount = 0 AND interest_amount = 0 AND penalty_amount = 0 AND amount > 0;
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_repayments_payment_id ON public.loan_repayments(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_loan_repayments_source ON public.loan_repayments(source);

ALTER TABLE public.member_profiles ADD COLUMN IF NOT EXISTS profit_share_eligible boolean NOT NULL DEFAULT true;
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS written_off_at timestamptz,
  ADD COLUMN IF NOT EXISTS write_off_reason text,
  ADD COLUMN IF NOT EXISTS write_off_amount numeric;

CREATE TABLE IF NOT EXISTS public.loan_penalties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  member_user_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  created_by uuid NOT NULL,
  waived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loan_penalties_loan_id ON public.loan_penalties(loan_id);
CREATE INDEX IF NOT EXISTS idx_loan_penalties_member ON public.loan_penalties(member_user_id);
GRANT SELECT ON public.loan_penalties TO authenticated;
GRANT ALL ON public.loan_penalties TO service_role;
ALTER TABLE public.loan_penalties ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members view own penalties and admins view all" ON public.loan_penalties;
CREATE POLICY "Members view own penalties and admins view all" ON public.loan_penalties FOR SELECT TO authenticated
  USING (member_user_id = auth.uid() OR public.has_any_admin_role(auth.uid()));

CREATE TABLE IF NOT EXISTS public.slot_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_member_user_id uuid NOT NULL,
  to_member_user_id uuid NOT NULL,
  slots integer NOT NULL DEFAULT 1 CHECK (slots > 0),
  pro_rata_value numeric NOT NULL DEFAULT 0 CHECK (pro_rata_value >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by_chairman uuid,
  approved_by_treasurer uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_slot_transfers_from ON public.slot_transfers(from_member_user_id);
CREATE INDEX IF NOT EXISTS idx_slot_transfers_to ON public.slot_transfers(to_member_user_id);
CREATE INDEX IF NOT EXISTS idx_slot_transfers_status ON public.slot_transfers(status);
GRANT SELECT, INSERT ON public.slot_transfers TO authenticated;
GRANT ALL ON public.slot_transfers TO service_role;
ALTER TABLE public.slot_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins view slot transfers" ON public.slot_transfers FOR SELECT TO authenticated USING (public.has_any_admin_role(auth.uid()));
DROP POLICY IF EXISTS "Admins insert slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins insert slot transfers" ON public.slot_transfers FOR INSERT TO authenticated WITH CHECK (
  public.has_any_admin_role(auth.uid()) AND from_member_user_id <> to_member_user_id
);

CREATE TABLE IF NOT EXISTS public.bank_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  statement_date date NOT NULL DEFAULT CURRENT_DATE,
  raw_reference text,
  gross_amount numeric NOT NULL DEFAULT 0,
  charges_amount numeric NOT NULL DEFAULT 0 CHECK (charges_amount >= 0),
  net_amount numeric NOT NULL DEFAULT 0,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'matched', 'disputed')),
  matched_entry_id uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_status ON public.bank_reconciliations(status);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_org ON public.bank_reconciliations(org_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_reconciliations_matched_entry ON public.bank_reconciliations(matched_entry_id) WHERE matched_entry_id IS NOT NULL;
GRANT SELECT, INSERT ON public.bank_reconciliations TO authenticated;
GRANT ALL ON public.bank_reconciliations TO service_role;
ALTER TABLE public.bank_reconciliations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins view bank reconciliations" ON public.bank_reconciliations FOR SELECT TO authenticated USING (public.has_any_admin_role(auth.uid()));
DROP POLICY IF EXISTS "Admins insert bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins insert bank reconciliations" ON public.bank_reconciliations FOR INSERT TO authenticated WITH CHECK (public.has_any_admin_role(auth.uid()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'apply-monthly-interest-daily') THEN
    PERFORM cron.unschedule('apply-monthly-interest-daily');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.accrue_personal_loan_interest()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN jsonb_build_object('disabled', true, 'message', 'Compounding interest is deactivated; use upfront interest and committee-approved penalties');
END;
$$;

CREATE OR REPLACE FUNCTION public.split_loan_repayment_amount()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_principal_repaid numeric;
  v_penalty_repaid numeric;
  v_principal_remaining numeric;
  v_interest_remaining numeric;
  v_penalty_remaining numeric;
  v_left numeric;
BEGIN
  IF NEW.amount IS NULL OR NEW.amount <= 0 THEN RAISE EXCEPTION 'Repayment must be greater than zero'; END IF;
  SELECT * INTO v_loan FROM public.loans WHERE id = NEW.loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found'; END IF;
  IF v_loan.outstanding_balance <= 0 OR v_loan.status NOT IN ('approved', 'disbursed') THEN RAISE EXCEPTION 'This loan is not active'; END IF;
  IF NEW.amount > v_loan.outstanding_balance + 0.005 THEN RAISE EXCEPTION 'Repayment exceeds the outstanding balance'; END IF;

  IF NEW.source = 'savings_offset' THEN
    NEW.principal_amount := NEW.amount;
    NEW.interest_amount := 0;
    NEW.penalty_amount := 0;
    NEW.repayment_type := 'part_payment';
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(principal_amount), 0), COALESCE(SUM(penalty_amount), 0)
  INTO v_principal_repaid, v_penalty_repaid FROM public.loan_repayments WHERE loan_id = NEW.loan_id;
  SELECT GREATEST(COALESCE(SUM(amount), 0) - v_penalty_repaid, 0) INTO v_penalty_remaining
  FROM public.loan_penalties WHERE loan_id = NEW.loan_id AND waived_at IS NULL;
  v_principal_remaining := GREATEST(v_loan.amount - v_principal_repaid, 0);
  v_interest_remaining := GREATEST(v_loan.outstanding_balance - v_principal_remaining - v_penalty_remaining, 0);

  IF NEW.repayment_type = 'interest_only' THEN
    NEW.interest_amount := LEAST(NEW.amount, v_interest_remaining);
    v_left := NEW.amount - NEW.interest_amount;
    NEW.penalty_amount := LEAST(v_left, v_penalty_remaining);
    NEW.principal_amount := v_left - NEW.penalty_amount;
  ELSE
    NEW.principal_amount := LEAST(NEW.amount, v_principal_remaining);
    v_left := NEW.amount - NEW.principal_amount;
    NEW.interest_amount := LEAST(v_left, v_interest_remaining);
    NEW.penalty_amount := v_left - NEW.interest_amount;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_split_loan_repayment_amount ON public.loan_repayments;
CREATE TRIGGER trg_split_loan_repayment_amount BEFORE INSERT ON public.loan_repayments FOR EACH ROW EXECUTE FUNCTION public.split_loan_repayment_amount();

CREATE OR REPLACE FUNCTION public.recalculate_loan_on_repayment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan record;
  v_remaining numeric;
BEGIN
  SELECT id, type, total_repayable, due_date, outstanding_balance, status INTO v_loan FROM public.loans WHERE id = NEW.loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found'; END IF;
  IF NEW.amount <= 0 THEN RAISE EXCEPTION 'Repayment must be greater than zero'; END IF;
  IF v_loan.outstanding_balance <= 0 THEN RAISE EXCEPTION 'This loan is already settled'; END IF;
  IF NEW.amount > v_loan.outstanding_balance + 0.005 THEN RAISE EXCEPTION 'Repayment exceeds the outstanding balance'; END IF;
  v_remaining := ROUND(GREATEST(v_loan.outstanding_balance - NEW.amount, 0), 2);

  IF v_loan.type = 'personal' THEN
    INSERT INTO public.personal_loan_schedule (loan_id, member_user_id, due_date, original_amount, current_balance, status)
    SELECT l.id, l.member_user_id, COALESCE(l.due_date, now())::date, COALESCE(l.total_repayable, l.amount), v_remaining,
      CASE WHEN v_remaining <= 0 THEN 'paid' WHEN l.due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END
    FROM public.loans l WHERE l.id = v_loan.id ON CONFLICT DO NOTHING;
    UPDATE public.personal_loan_schedule SET current_balance = v_remaining,
      status = CASE WHEN v_remaining <= 0 THEN 'paid' WHEN due_date < CURRENT_DATE THEN 'late' ELSE 'pending' END,
      updated_at = now() WHERE loan_id = v_loan.id;
  END IF;

  UPDATE public.loans SET outstanding_balance = v_remaining,
    status = CASE WHEN v_remaining <= 0 THEN 'repaid'::public.loan_status WHEN status = 'repaid' THEN 'approved'::public.loan_status ELSE status END,
    updated_at = now() WHERE id = NEW.loan_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_wallet_on_transaction()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.member_wallets (member_user_id) VALUES (NEW.member_user_id) ON CONFLICT (member_user_id) DO NOTHING;
  IF NEW.transaction_type = 'weekly_contribution' THEN
    UPDATE public.member_wallets SET contribution_balance = contribution_balance + NEW.amount, updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type = 'joining_fee_payment' THEN
    UPDATE public.member_wallets SET joining_fee_balance = joining_fee_balance + NEW.amount, updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type = 'petrol_loan_issued' THEN
    UPDATE public.member_wallets SET petrol_loan_balance = petrol_loan_balance + NEW.amount, updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type = 'petrol_loan_repayment' THEN
    UPDATE public.member_wallets SET petrol_loan_balance = GREATEST(petrol_loan_balance - NEW.amount, 0), updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type = 'personal_loan_issued' THEN
    UPDATE public.member_wallets SET personal_loan_balance = personal_loan_balance + NEW.amount, updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type = 'personal_loan_repayment' THEN
    UPDATE public.member_wallets SET personal_loan_balance = GREATEST(personal_loan_balance - NEW.amount, 0), updated_at = now() WHERE member_user_id = NEW.member_user_id;
  ELSIF NEW.transaction_type IN ('funeral_contribution', 'accident_contribution', 'emergency_contribution') THEN
    UPDATE public.member_wallets SET emergency_contributions_total = emergency_contributions_total + NEW.amount, updated_at = now() WHERE member_user_id = NEW.member_user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_loan_repayment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_loan_type public.loan_type;
  v_member_user_id uuid;
BEGIN
  SELECT type, member_user_id INTO v_loan_type, v_member_user_id FROM public.loans WHERE id = NEW.loan_id;
  INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
  VALUES (v_member_user_id,
    CASE WHEN v_loan_type = 'petrol' THEN 'petrol_loan_repayment'::public.wallet_transaction_type ELSE 'personal_loan_repayment'::public.wallet_transaction_type END,
    NEW.amount, NEW.loan_id,
    CASE WHEN NEW.source = 'savings_offset' THEN 'Rule A savings-offset settlement' ELSE v_loan_type || ' loan repayment' END,
    NEW.recorded_by);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_personal_fund_on_repayment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_loan_type text;
BEGIN
  IF NEW.source = 'savings_offset' THEN RETURN NEW; END IF;
  SELECT type INTO v_loan_type FROM public.loans WHERE id = NEW.loan_id;
  IF v_loan_type = 'personal' THEN
    UPDATE public.personal_loan_fund SET current_balance = current_balance + NEW.amount, last_updated = now() WHERE id IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_petrol_fund_on_repayment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_loan_type text;
BEGIN
  IF NEW.source = 'savings_offset' THEN RETURN NEW; END IF;
  SELECT type INTO v_loan_type FROM public.loans WHERE id = NEW.loan_id;
  IF v_loan_type = 'petrol' THEN
    UPDATE public.petrol_fund SET current_balance = current_balance + NEW.amount, last_updated = now() WHERE id IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_payment_verified()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
    IF NEW.base_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'weekly_contribution', NEW.base_amount, NEW.id, 'Weekly subscription payment', NEW.verified_by);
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
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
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
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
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
  IF NOT public.has_any_admin_role(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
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

REVOKE ALL ON FUNCTION public.apply_loan_penalty(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_loan_from_savings(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.write_off_loan(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.relinquish_member_slots(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_bank_charge(uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reconcile_deposit(uuid, uuid, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_loan_penalty(uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_loan_from_savings(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.write_off_loan(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.relinquish_member_slots(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_bank_charge(uuid, numeric, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_deposit(uuid, uuid, numeric, numeric) TO authenticated, service_role;
