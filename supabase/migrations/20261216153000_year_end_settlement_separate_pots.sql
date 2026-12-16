-- ============================================================================
-- Year-End Settlement & Bank Reconciliation — Phase 1
-- Separate payment pots, settlement data model, cron disable, RPCs.
-- ============================================================================

-- 1. Separate-pots payment routing -------------------------------------------
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS loan_repayment_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loan_id uuid,
  ADD COLUMN IF NOT EXISTS loan_type text CHECK (loan_type IN ('petrol', 'personal'));

CREATE INDEX IF NOT EXISTS idx_payments_loan_id ON public.payments(loan_id);

-- 2. Loan repayment principal/interest split ---------------------------------
ALTER TABLE public.loan_repayments
  ADD COLUMN IF NOT EXISTS principal_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_amount numeric NOT NULL DEFAULT 0;

-- Backfill: existing repayments are treated as principal (interest was never split).
UPDATE public.loan_repayments
SET principal_amount = amount
WHERE principal_amount = 0 AND amount > 0;

-- 3. Profit-share eligibility on member profiles -----------------------------
ALTER TABLE public.member_profiles
  ADD COLUMN IF NOT EXISTS profit_share_eligible boolean NOT NULL DEFAULT true;

-- 4. Bad-debt write-off fields on loans --------------------------------------
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS written_off_at timestamptz,
  ADD COLUMN IF NOT EXISTS write_off_reason text,
  ADD COLUMN IF NOT EXISTS write_off_amount numeric;

-- 5. Slot transfers ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.slot_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_member_user_id uuid NOT NULL,
  to_member_user_id uuid NOT NULL,
  slots integer NOT NULL DEFAULT 1 CHECK (slots > 0),
  pro_rata_value numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by_chairman uuid,
  approved_by_treasurer uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_slot_transfers_from ON public.slot_transfers(from_member_user_id);
CREATE INDEX IF NOT EXISTS idx_slot_transfers_to ON public.slot_transfers(to_member_user_id);

ALTER TABLE public.slot_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins view slot transfers" ON public.slot_transfers FOR SELECT USING (is_admin(auth.uid()));
DROP POLICY IF EXISTS "Admins insert slot transfers" ON public.slot_transfers;
CREATE POLICY "Admins insert slot transfers" ON public.slot_transfers FOR INSERT WITH CHECK (is_admin(auth.uid()));

-- 6. Bank reconciliation -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bank_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  statement_date date,
  raw_reference text,
  gross_amount numeric NOT NULL DEFAULT 0,
  charges_amount numeric NOT NULL DEFAULT 0,
  net_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'matched', 'disputed')),
  matched_entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_status ON public.bank_reconciliations(status);

ALTER TABLE public.bank_reconciliations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins view bank reconciliations" ON public.bank_reconciliations FOR SELECT USING (is_admin(auth.uid()));
DROP POLICY IF EXISTS "Admins insert bank reconciliations" ON public.bank_reconciliations;
CREATE POLICY "Admins insert bank reconciliations" ON public.bank_reconciliations FOR INSERT WITH CHECK (is_admin(auth.uid()));

-- 7. Disable compounding interest cron ---------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('apply-monthly-interest-daily');
  END IF;
END $$;

-- Neutralize the accrual function (compounding is deactivated per committee).
CREATE OR REPLACE FUNCTION public.accrue_personal_loan_interest()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Compounding interest is deactivated. Interest is now flat upfront + manual penalties.
  RETURN jsonb_build_object('disabled', true, 'message', 'Compounding interest deactivated by year-end settlement policy');
END;
$$;

-- 8. Fix payment verification trigger for separate pots ----------------------
CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_payment_verified()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'verified' AND (OLD.status IS DISTINCT FROM 'verified') THEN
    -- Weekly subscription (savings pot only)
    IF NEW.base_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (NEW.member_user_id, 'weekly_contribution', NEW.base_amount, NEW.id, 'Weekly subscription payment', NEW.verified_by);
    END IF;

    -- Loan repayment (own pot — NEVER contributions)
    IF NEW.loan_repayment_amount > 0 THEN
      INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
      VALUES (
        NEW.member_user_id,
        CASE WHEN NEW.loan_type = 'petrol' THEN 'petrol_loan_repayment'::wallet_transaction_type
             ELSE 'personal_loan_repayment'::wallet_transaction_type END,
        NEW.loan_repayment_amount,
        NEW.loan_id,
        COALESCE(NEW.loan_type, 'loan') || ' loan repayment',
        NEW.verified_by
      );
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

-- 9. Settlement RPCs ---------------------------------------------------------

-- Rule A: settle defaulted loan from member savings, waive interest, forfeit profit share.
CREATE OR REPLACE FUNCTION public.settle_loan_from_savings(_loan_id uuid, _admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan loans%ROWTYPE;
  v_principal numeric;
  v_savings numeric;
  v_offset numeric;
  v_shortfall numeric;
BEGIN
  SELECT * INTO v_loan FROM loans WHERE id = _loan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  v_principal := COALESCE(v_loan.outstanding_balance, 0);
  SELECT COALESCE(contribution_balance, 0) INTO v_savings
    FROM member_wallets WHERE member_user_id = v_loan.member_user_id;
  v_offset := LEAST(v_principal, v_savings);
  v_shortfall := v_principal - v_offset;

  -- Consume savings against principal
  IF v_offset > 0 THEN
    UPDATE member_wallets
      SET contribution_balance = contribution_balance - v_offset, updated_at = now()
      WHERE member_user_id = v_loan.member_user_id;

    INSERT INTO wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
    VALUES (
      v_loan.member_user_id,
      CASE WHEN v_loan.type = 'petrol' THEN 'petrol_loan_repayment'::wallet_transaction_type
           ELSE 'personal_loan_repayment'::wallet_transaction_type END,
      v_offset, v_loan.id, 'Rule A savings-offset settlement', _admin_id
    );
  END IF;

  -- Waive all interest, carry shortfall as active principal
  UPDATE loans
    SET interest_amount = 0,
        total_repayable = amount,
        outstanding_balance = v_shortfall,
        status = CASE WHEN v_shortfall <= 0 THEN 'repaid'::loan_status ELSE 'approved'::loan_status END,
        updated_at = now()
    WHERE id = _loan_id;

  -- Forfeit annual profit share
  UPDATE member_profiles
    SET profit_share_eligible = false, updated_at = now()
    WHERE user_id = v_loan.member_user_id;

  RETURN jsonb_build_object(
    'loan_id', _loan_id,
    'principal', v_principal,
    'savings_offset', v_offset,
    'shortfall_carried', v_shortfall,
    'profit_share_forfeited', true
  );
END;
$$;

-- Rule B: write off a total defaulter to bad debt and evict.
CREATE OR REPLACE FUNCTION public.write_off_loan(_loan_id uuid, _admin_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan loans%ROWTYPE;
  v_savings numeric;
  v_consumed numeric;
  v_written_off numeric;
BEGIN
  SELECT * INTO v_loan FROM loans WHERE id = _loan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  SELECT COALESCE(contribution_balance, 0) INTO v_savings
    FROM member_wallets WHERE member_user_id = v_loan.member_user_id;
  v_consumed := LEAST(COALESCE(v_loan.outstanding_balance, 0), v_savings);
  v_written_off := COALESCE(v_loan.outstanding_balance, 0) - v_consumed;

  -- Consume remaining small savings against principal
  IF v_consumed > 0 THEN
    UPDATE member_wallets
      SET contribution_balance = contribution_balance - v_consumed, updated_at = now()
      WHERE member_user_id = v_loan.member_user_id;
  END IF;

  -- Write off the rest, zero interest, mark loan repaid/written-off
  UPDATE loans
    SET interest_amount = 0,
        outstanding_balance = 0,
        status = 'repaid'::loan_status,
        written_off_at = now(),
        write_off_reason = _reason,
        write_off_amount = v_written_off,
        updated_at = now()
    WHERE id = _loan_id;

  -- Evict member and exclude from dividend pool
  UPDATE member_profiles
    SET status = 'exited'::member_status,
        profit_share_eligible = false,
        updated_at = now()
    WHERE user_id = v_loan.member_user_id;

  RETURN jsonb_build_object(
    'loan_id', _loan_id,
    'savings_consumed', v_consumed,
    'written_off', v_written_off,
    'member_evicted', true
  );
END;
$$;

-- Slot-weighted profit distribution (simplified pool for Phase 1).
CREATE OR REPLACE FUNCTION public.distribute_profit(_org_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_interest numeric := 0;
  v_penalties numeric := 0;
  v_pool numeric := 0;
  v_total_slots numeric := 0;
  v_paid_out numeric := 0;
  r record;
BEGIN
  -- Realized interest (upfront, already collected) + penalties.
  SELECT COALESCE(SUM(interest_amount), 0) INTO v_interest FROM loan_repayments;
  SELECT COALESCE(SUM(late_fine_amount), 0) INTO v_penalties FROM payments WHERE status = 'verified';
  v_pool := v_interest + v_penalties;

  SELECT COALESCE(SUM(membership_slots), 0) INTO v_total_slots
    FROM member_profiles WHERE status = 'active' AND profit_share_eligible = true;

  IF v_total_slots <= 0 THEN
    RETURN jsonb_build_object('distributed', false, 'reason', 'no eligible members');
  END IF;

  FOR r IN
    SELECT user_id, membership_slots
    FROM member_profiles
    WHERE status = 'active' AND profit_share_eligible = true
  LOOP
    v_paid_out := v_paid_out + (v_pool * r.membership_slots / v_total_slots);
  END LOOP;

  RETURN jsonb_build_object(
    'distributed', true,
    'pool', v_pool,
    'interest', v_interest,
    'penalties', v_penalties,
    'eligible_slots', v_total_slots,
    'paid_out', v_paid_out
  );
END;
$$;

-- Record a bank charge against the bank balance (5010 conceptual).
CREATE OR REPLACE FUNCTION public.record_bank_charge(
  _org_id uuid DEFAULT NULL,
  _amount numeric DEFAULT 0,
  _reason text DEFAULT NULL,
  _reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO bank_reconciliations (org_id, statement_date, raw_reference, gross_amount, charges_amount, net_amount, status)
  VALUES (_org_id, CURRENT_DATE, _reference, 0, _amount, -_amount, 'matched');
  RETURN jsonb_build_object('recorded', true, 'charge', _amount, 'reason', _reason);
END;
$$;

-- Match a ledger payment to a bank statement line.
CREATE OR REPLACE FUNCTION public.reconcile_deposit(
  _org_id uuid DEFAULT NULL,
  _entry_id uuid DEFAULT NULL,
  _net_amount numeric DEFAULT 0,
  _charges_amount numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO bank_reconciliations (org_id, statement_date, gross_amount, charges_amount, net_amount, status, matched_entry_id)
  VALUES (_org_id, CURRENT_DATE, _net_amount + _charges_amount, _charges_amount, _net_amount, 'matched', _entry_id);
  RETURN jsonb_build_object('matched', true, 'entry_id', _entry_id, 'net', _net_amount, 'charges', _charges_amount);
END;
$$;
