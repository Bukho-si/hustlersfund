-- ============================================================================
-- Future seasons — delivery order #2 (part 2): durable R0 boundary.
-- wallet_transactions get a season; balance rebuilds only count the current
-- season's contributions so archived savings cannot reappear.
-- ============================================================================

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_season ON public.wallet_transactions(season_id);

-- Stamp the active season on new wallet transactions.
CREATE OR REPLACE FUNCTION public.stamp_season_on_wallet_txn()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.season_id IS NULL THEN
    NEW.season_id := public.active_season_id();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_season_on_wallet_txn ON public.wallet_transactions;
CREATE TRIGGER trg_stamp_season_on_wallet_txn
  BEFORE INSERT ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_wallet_txn();

-- Rebuild a member's wallet respecting the season boundary. Late/cash fees no
-- longer inflate savings (matching the live trigger).
CREATE OR REPLACE FUNCTION public.recalculate_wallet_balance(_member_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_contribution numeric := 0;
  v_joining numeric := 0;
  v_petrol numeric := 0;
  v_personal numeric := 0;
  v_emergency numeric := 0;
  v_season uuid;
BEGIN
  v_season := public.active_season_id();

  IF v_season IS NOT NULL THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_contribution
      FROM public.wallet_transactions
      WHERE member_user_id = _member_user_id
        AND transaction_type = 'weekly_contribution'
        AND season_id = v_season;
  ELSE
    SELECT COALESCE(SUM(amount), 0) INTO v_contribution
      FROM public.wallet_transactions
      WHERE member_user_id = _member_user_id
        AND transaction_type = 'weekly_contribution';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_joining
    FROM public.wallet_transactions
    WHERE member_user_id = _member_user_id AND transaction_type = 'joining_fee_payment';

  SELECT COALESCE(SUM(CASE WHEN transaction_type = 'petrol_loan_issued' THEN amount
                           WHEN transaction_type = 'petrol_loan_repayment' THEN -amount ELSE 0 END), 0) INTO v_petrol
    FROM public.wallet_transactions
    WHERE member_user_id = _member_user_id AND transaction_type IN ('petrol_loan_issued', 'petrol_loan_repayment');

  SELECT COALESCE(SUM(CASE WHEN transaction_type = 'personal_loan_issued' THEN amount
                           WHEN transaction_type = 'personal_loan_repayment' THEN -amount ELSE 0 END), 0) INTO v_personal
    FROM public.wallet_transactions
    WHERE member_user_id = _member_user_id AND transaction_type IN ('personal_loan_issued', 'personal_loan_repayment');

  SELECT COALESCE(SUM(amount), 0) INTO v_emergency
    FROM public.wallet_transactions
    WHERE member_user_id = _member_user_id
      AND transaction_type IN ('funeral_contribution', 'accident_contribution', 'emergency_contribution');

  INSERT INTO public.member_wallets (member_user_id, contribution_balance, joining_fee_balance, petrol_loan_balance, personal_loan_balance, emergency_contributions_total, updated_at)
  VALUES (_member_user_id, v_contribution, v_joining, v_petrol, v_personal, v_emergency, now())
  ON CONFLICT (member_user_id) DO UPDATE SET
    contribution_balance = v_contribution,
    joining_fee_balance = v_joining,
    petrol_loan_balance = v_petrol,
    personal_loan_balance = v_personal,
    emergency_contributions_total = v_emergency,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_season_on_wallet_txn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalculate_wallet_balance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_wallet_balance(uuid) TO authenticated, service_role;
