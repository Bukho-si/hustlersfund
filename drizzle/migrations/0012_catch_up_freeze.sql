-- ============================================================================
-- Back-port Dabu contribution model (3/4): catch-up freeze (stop contributions).
-- A real flag that blocks new submissions, instead of only closing cycles.
-- ============================================================================

ALTER TABLE public.contribution_settings
  ADD COLUMN IF NOT EXISTS catch_up_freeze boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_catch_up_freeze(_frozen boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  UPDATE public.contribution_settings
    SET catch_up_freeze = COALESCE(_frozen, false)
    WHERE id IS NOT NULL;

  RETURN jsonb_build_object('catch_up_freeze', COALESCE(_frozen, false));
END;
$$;

REVOKE ALL ON FUNCTION public.set_catch_up_freeze(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_catch_up_freeze(boolean) TO authenticated, service_role;

-- Ending the term now also freezes contributions (single switch).
CREATE OR REPLACE FUNCTION public.end_contribution_term()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_cycles_closed integer := 0;
  v_sub numeric := 0;
  v_total_cycles integer := 0;
  v_arrears integer := 0;
  v_obligation numeric;
  v_shortfall numeric;
  r record;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  UPDATE public.contribution_settings SET catch_up_freeze = true WHERE id IS NOT NULL;

  UPDATE public.contribution_cycles SET is_closed = true WHERE is_closed = false;
  GET DIAGNOSTICS v_cycles_closed = ROW_COUNT;

  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1;
  END IF;

  SELECT COUNT(*) INTO v_total_cycles FROM public.contribution_cycles;

  FOR r IN
    SELECT mp.user_id, mp.membership_slots,
      (SELECT COALESCE(SUM(amount_due), 0) FROM public.contribution_obligations
       WHERE member_user_id = mp.user_id AND status = 'open') AS open_due
    FROM public.member_profiles mp
    WHERE mp.status = 'active'
  LOOP
    -- Use the obligations model for the shortfall when present; otherwise fall
    -- back to the slot-obligation estimate.
    IF COALESCE(r.open_due, 0) > 0.01 THEN
      v_shortfall := r.open_due;
    ELSE
      v_obligation := v_sub * COALESCE(r.membership_slots, 1) * v_total_cycles;
      v_shortfall := v_obligation - (
        SELECT COALESCE(SUM(base_amount), 0) FROM public.payments
        WHERE member_user_id = r.user_id AND status = 'verified'
      );
    END IF;

    IF v_shortfall > 0.01 THEN
      INSERT INTO public.notifications (user_id, title, message, type)
      VALUES (
        r.user_id,
        'Term ended — please catch up',
        'The contribution term has ended. Your outstanding subscription shortfall is R'
          || ROUND(v_shortfall, 2) || '. Please settle it as soon as possible.',
        'term_closed'
      );
      v_arrears := v_arrears + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'cycles_closed', v_cycles_closed,
    'arrears_notified', v_arrears
  );
END;
$$;
