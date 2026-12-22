-- ============================================================================
-- Future seasons — delivery order #2 (part 1): make season separation real.
-- New entities are stamped with the active season; loans keep an original
-- season and repayments a receipt season for cross-season reporting.
-- ============================================================================

-- Carried-debt / cross-season reporting: original loan season + receipt season.
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);
ALTER TABLE public.loan_repayments
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);

CREATE INDEX IF NOT EXISTS idx_loans_season ON public.loans(season_id);
CREATE INDEX IF NOT EXISTS idx_loan_repayments_season ON public.loan_repayments(season_id);

-- Active season helper (internal).
CREATE OR REPLACE FUNCTION public.active_season_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id FROM public.seasons WHERE status = 'active' ORDER BY created_at DESC LIMIT 1
$$;

-- Stamp the active season on new cycles.
CREATE OR REPLACE FUNCTION public.stamp_season_on_cycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.season_id IS NULL THEN
    NEW.season_id := public.active_season_id();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_season_on_cycle ON public.contribution_cycles;
CREATE TRIGGER trg_stamp_season_on_cycle
  BEFORE INSERT ON public.contribution_cycles
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_cycle();

-- Payments inherit their cycle's season, else the active season.
CREATE OR REPLACE FUNCTION public.stamp_season_on_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.season_id IS NULL AND NEW.cycle_id IS NOT NULL THEN
    SELECT season_id INTO NEW.season_id FROM public.contribution_cycles WHERE id = NEW.cycle_id;
  END IF;
  IF NEW.season_id IS NULL THEN
    NEW.season_id := public.active_season_id();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_season_on_payment ON public.payments;
CREATE TRIGGER trg_stamp_season_on_payment
  BEFORE INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_payment();

-- Loans (original season) and repayments (receipt season) get the active season.
CREATE OR REPLACE FUNCTION public.stamp_season_on_loan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.season_id IS NULL THEN
    NEW.season_id := public.active_season_id();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_season_on_loan ON public.loans;
CREATE TRIGGER trg_stamp_season_on_loan
  BEFORE INSERT ON public.loans
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_loan();

DROP TRIGGER IF EXISTS trg_stamp_season_on_repayment ON public.loan_repayments;
CREATE TRIGGER trg_stamp_season_on_repayment
  BEFORE INSERT ON public.loan_repayments
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_loan();

-- Obligations inherit their cycle's season.
CREATE OR REPLACE FUNCTION public.create_obligations_on_cycle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_sub numeric;
  v_obligation numeric;
  v_draw numeric;
  v_member record;
BEGIN
  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1;
  END IF;

  FOR v_member IN
    SELECT mp.user_id, COALESCE(mp.membership_slots, 1) AS slots,
           COALESCE(mw.advance_credit, 0) AS credit
    FROM public.member_profiles mp
    LEFT JOIN public.member_wallets mw ON mw.member_user_id = mp.user_id
    WHERE mp.status = 'active'
  LOOP
    v_obligation := v_sub * v_member.slots;
    v_draw := LEAST(v_member.credit, v_obligation);

    IF v_draw > 0 THEN
      UPDATE public.member_wallets
        SET advance_credit = advance_credit - v_draw, updated_at = now()
        WHERE member_user_id = v_member.user_id;
    END IF;

    INSERT INTO public.contribution_obligations (cycle_id, member_user_id, season_id, amount_due, due_on, status)
    VALUES (
      NEW.id,
      v_member.user_id,
      NEW.season_id,
      v_obligation - v_draw,
      NEW.deadline::date,
      CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- Internal helpers are never callable through the API.
REVOKE ALL ON FUNCTION public.active_season_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_season_on_cycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_season_on_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_season_on_loan() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_obligations_on_cycle() FROM PUBLIC, anon, authenticated;
