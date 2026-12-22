-- ============================================================================
-- Back-port Dabu contribution model (2/4): FIFO allocation + advance credit.
-- On verification, base_amount settles open obligations oldest-first; any
-- excess parks in advance credit. Only the settled portion posts to savings.
-- ============================================================================

-- Allocate a verified contribution FIFO against open obligations. Returns the
-- amount that settled obligations; the remainder is parked in advance credit.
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

-- Payment verification now allocates the subscription portion FIFO.
CREATE OR REPLACE FUNCTION public.create_wallet_txn_on_payment_verified()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_allocated numeric;
BEGIN
  IF NEW.status = 'verified' AND (OLD.status IS DISTINCT FROM 'verified') THEN
    IF NEW.base_amount > 0 THEN
      v_allocated := public.allocate_contribution(NEW.member_user_id, NEW.base_amount);
      IF v_allocated > 0 THEN
        INSERT INTO public.wallet_transactions (member_user_id, transaction_type, amount, reference_id, description, created_by)
        VALUES (NEW.member_user_id, 'weekly_contribution', v_allocated, NEW.id, 'Weekly subscription payment', NEW.verified_by);
      END IF;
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
