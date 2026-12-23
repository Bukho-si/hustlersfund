ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS emergency_due_id uuid REFERENCES public.emergency_dues(id);

CREATE INDEX IF NOT EXISTS idx_payments_emergency_due_id
  ON public.payments(emergency_due_id) WHERE emergency_due_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.submit_member_payment(
  _category text,
  _amount numeric,
  _method text,
  _proof_file_url text,
  _notes text DEFAULT NULL,
  _loan_id uuid DEFAULT NULL,
  _loan_repayment_type text DEFAULT NULL,
  _emergency_due_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member uuid := auth.uid();
  v_settings record;
  v_cycle record;
  v_loan record;
  v_due record;
  v_profile record;
  v_season_id uuid;
  v_slots integer;
  v_cash_fee numeric := 0;
  v_base numeric := 0;
  v_joining numeric := 0;
  v_loan_amount numeric := 0;
  v_emergency_amount numeric := 0;
  v_loan_type text := NULL;
  v_remaining numeric;
  v_payment_id uuid;
  v_today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  IF v_member IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _category NOT IN ('weekly', 'joining_fee', 'loan', 'emergency') THEN
    RAISE EXCEPTION 'Choose a valid payment category';
  END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount <> round(_amount, 2) THEN
    RAISE EXCEPTION 'Enter a valid amount with at most two decimal places';
  END IF;
  IF _method NOT IN ('eft', 'cash_atm') THEN RAISE EXCEPTION 'Choose a valid payment method'; END IF;
  IF _proof_file_url IS NULL OR btrim(_proof_file_url) = '' THEN
    RAISE EXCEPTION 'Proof of payment is required';
  END IF;
  IF position('/payment-proofs/' || v_member::text || '/' in _proof_file_url) = 0 THEN
    RAISE EXCEPTION 'Proof of payment must belong to the signed-in member';
  END IF;

  SELECT * INTO v_settings FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contribution settings are not configured'; END IF;
  IF _method = 'cash_atm' THEN v_cash_fee := COALESCE(v_settings.cash_atm_fee_amount, 0); END IF;
  v_season_id := public.active_season_id();

  IF _category IN ('weekly', 'joining_fee') THEN
    IF COALESCE(v_settings.catch_up_freeze, false) THEN RAISE EXCEPTION 'Contributions are frozen'; END IF;
    IF v_season_id IS NULL THEN RAISE EXCEPTION 'No active season is open'; END IF;

    SELECT e.slots INTO v_slots
      FROM public.season_enrolments e
      WHERE e.season_id = v_season_id AND e.member_user_id = v_member;
    IF NOT FOUND THEN RAISE EXCEPTION 'Join this season before submitting a contribution'; END IF;

    SELECT c.id, c.season_id INTO v_cycle
      FROM public.contribution_cycles c
      WHERE c.season_id = v_season_id
        AND c.is_closed = false
        AND c.week_start_date <= v_today
        AND c.week_end_date >= v_today
      ORDER BY c.week_start_date DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'No open contribution week'; END IF;
  END IF;

  IF _category = 'weekly' THEN
    IF EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.member_user_id = v_member AND p.cycle_id = v_cycle.id
        AND COALESCE(p.base_amount, 0) > 0
        AND p.status IN ('submitted', 'pending_verification', 'verified')
    ) THEN RAISE EXCEPTION 'A weekly payment already exists for this contribution week'; END IF;
    v_base := _amount;

  ELSIF _category = 'joining_fee' THEN
    SELECT p.membership_slots, p.joining_fee_paid_total INTO v_profile
      FROM public.member_profiles p WHERE p.user_id = v_member;
    IF NOT FOUND THEN RAISE EXCEPTION 'Member profile not found'; END IF;
    v_remaining := GREATEST(
      (COALESCE(v_settings.joining_fee_amount, 0) * COALESCE(v_slots, v_profile.membership_slots, 1))
      - COALESCE(v_profile.joining_fee_paid_total, 0), 0
    );
    IF v_remaining <= 0 THEN RAISE EXCEPTION 'Your joining fee is already fully paid'; END IF;
    IF _amount > v_remaining THEN RAISE EXCEPTION 'Joining-fee payment exceeds the remaining balance'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.member_user_id = v_member AND COALESCE(p.joining_fee_amount, 0) > 0
        AND p.status IN ('submitted', 'pending_verification')
    ) THEN RAISE EXCEPTION 'A joining-fee payment is already awaiting verification'; END IF;
    v_joining := _amount;

  ELSIF _category = 'loan' THEN
    IF _loan_id IS NULL THEN RAISE EXCEPTION 'Choose a loan'; END IF;
    SELECT * INTO v_loan FROM public.loans l
      WHERE l.id = _loan_id AND l.member_user_id = v_member
        AND l.status IN ('approved', 'disbursed') AND l.outstanding_balance > 0
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active loan not found'; END IF;
    IF _amount > v_loan.outstanding_balance THEN RAISE EXCEPTION 'Loan payment exceeds the outstanding balance'; END IF;
    IF COALESCE(_loan_repayment_type, 'part_payment') NOT IN ('interest_only', 'part_payment', 'full_payment') THEN
      RAISE EXCEPTION 'Choose a valid loan repayment type';
    END IF;
    IF _loan_repayment_type = 'full_payment' AND _amount <> v_loan.outstanding_balance THEN
      RAISE EXCEPTION 'Full settlement must equal the outstanding balance';
    END IF;
    v_loan_amount := _amount;
    v_loan_type := v_loan.type::text;

  ELSE
    IF _emergency_due_id IS NULL THEN RAISE EXCEPTION 'Choose an emergency contribution'; END IF;
    SELECT d.id, d.amount_due, d.amount_paid, e.title INTO v_due
      FROM public.emergency_dues d
      JOIN public.emergency_events e ON e.id = d.event_id
      WHERE d.id = _emergency_due_id AND d.member_user_id = v_member
        AND e.status = 'active' AND d.amount_paid < d.amount_due
      FOR UPDATE OF d;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active emergency contribution not found'; END IF;
    v_remaining := v_due.amount_due - v_due.amount_paid;
    IF _amount > v_remaining THEN RAISE EXCEPTION 'Emergency payment exceeds the remaining contribution'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.member_user_id = v_member AND p.emergency_due_id = _emergency_due_id
        AND p.status IN ('submitted', 'pending_verification')
    ) THEN RAISE EXCEPTION 'An emergency payment is already awaiting verification for this event'; END IF;
    v_emergency_amount := _amount;
  END IF;

  INSERT INTO public.payments (
    member_user_id, cycle_id, method, base_amount, loan_repayment_amount,
    loan_id, loan_type, loan_repayment_type, joining_fee_amount,
    late_fine_amount, cash_fee_amount, emergency_total_amount, emergency_due_id,
    total_amount, proof_file_url, notes, status, season_id
  ) VALUES (
    v_member, v_cycle.id, _method::public.payment_method, v_base, v_loan_amount,
    CASE WHEN _category = 'loan' THEN _loan_id ELSE NULL END,
    v_loan_type,
    CASE WHEN _category = 'loan' THEN COALESCE(_loan_repayment_type, 'part_payment') ELSE NULL END,
    v_joining, 0, v_cash_fee, v_emergency_amount,
    CASE WHEN _category = 'emergency' THEN _emergency_due_id ELSE NULL END,
    _amount + v_cash_fee, _proof_file_url, NULLIF(btrim(_notes), ''), 'submitted', v_season_id
  ) RETURNING id INTO v_payment_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (v_member, 'PAYMENT_SUBMITTED', 'payment', v_payment_id,
    jsonb_build_object('category', _category, 'amount', _amount, 'method', _method));

  RETURN jsonb_build_object('payment_id', v_payment_id, 'total_amount', _amount + v_cash_fee, 'status', 'submitted');
END;
$$;

REVOKE ALL ON FUNCTION public.submit_member_payment(text,numeric,text,text,text,uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_member_payment(text,numeric,text,text,text,uuid,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_member_payment_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'service_role' OR public.has_any_admin_role(auth.uid()) THEN RETURN NEW; END IF;
  IF OLD.member_user_id = auth.uid()
     AND OLD.status = 'submitted' AND NEW.status = 'withdrawn'
     AND (to_jsonb(NEW) - 'status' - 'updated_at') = (to_jsonb(OLD) - 'status' - 'updated_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Members may only withdraw a submitted payment without changing its details';
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_member_payment_update ON public.payments;
CREATE TRIGGER trg_protect_member_payment_update
  BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.protect_member_payment_update();

REVOKE ALL ON FUNCTION public.protect_member_payment_update() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_payment_verified()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_loan_balance numeric;
  v_due record;
  v_new_paid numeric;
BEGIN
  IF NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified' THEN
    IF NEW.base_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'weekly_contribution', NEW.base_amount, NEW.id, 'Weekly subscription payment', NEW.verified_by);
      PERFORM public.allocate_contribution(NEW.member_user_id, NEW.base_amount);
    END IF;

    IF NEW.loan_repayment_amount > 0 THEN
      IF NEW.loan_id IS NULL THEN RAISE EXCEPTION 'A loan is required for a loan repayment'; END IF;
      SELECT l.outstanding_balance INTO v_loan_balance FROM public.loans l
        WHERE l.id = NEW.loan_id AND l.member_user_id = NEW.member_user_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'The repayment loan does not belong to this member'; END IF;
      IF NEW.loan_repayment_amount > v_loan_balance THEN RAISE EXCEPTION 'Loan payment exceeds the current outstanding balance'; END IF;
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

      IF NEW.emergency_due_id IS NOT NULL THEN
        SELECT d.* INTO v_due FROM public.emergency_dues d
          WHERE d.id = NEW.emergency_due_id AND d.member_user_id = NEW.member_user_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'The emergency due does not belong to this member'; END IF;
        IF NEW.emergency_total_amount > (v_due.amount_due - v_due.amount_paid) THEN
          RAISE EXCEPTION 'Emergency payment exceeds the current remaining contribution';
        END IF;
        v_new_paid := v_due.amount_paid + NEW.emergency_total_amount;
        UPDATE public.emergency_dues
          SET amount_paid = v_new_paid,
              status = CASE WHEN v_new_paid >= amount_due THEN 'paid'::public.emergency_due_status ELSE 'partially_paid'::public.emergency_due_status END
          WHERE id = v_due.id;
        INSERT INTO public.emergency_payment_history (due_id, member_user_id, amount, payment_date, recorded_by, notes)
        VALUES (v_due.id, NEW.member_user_id, NEW.emergency_total_amount, COALESCE(NEW.verified_at, now()), NEW.verified_by, 'Member payment ' || NEW.id::text);
        INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
        VALUES (NEW.verified_by, 'EMERGENCY_PAYMENT_VERIFIED', 'emergency_due', v_due.id,
          jsonb_build_object('payment_id', NEW.id, 'amount', NEW.emergency_total_amount));
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.create_wallet_txn_on_payment_verified() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Users can insert their own payments" ON public.payments;
REVOKE INSERT ON public.payments FROM anon, authenticated;
