-- ============================================================================
-- End contribution term (stop contributions) + arrears catch-up note.
-- Closes all open cycles and notifies members with a subscription shortfall.
-- ============================================================================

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

  -- Stop contributions: close every open cycle.
  UPDATE public.contribution_cycles SET is_closed = true WHERE is_closed = false;
  GET DIAGNOSTICS v_cycles_closed = ROW_COUNT;

  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1; -- avoid division by zero
  END IF;

  SELECT COUNT(*) INTO v_total_cycles FROM public.contribution_cycles;

  FOR r IN
    SELECT mp.user_id, mp.full_name, mp.membership_slots,
      (SELECT COALESCE(SUM(base_amount), 0) FROM public.payments
       WHERE member_user_id = mp.user_id AND status = 'verified') AS paid
    FROM public.member_profiles mp
    WHERE mp.status = 'active'
  LOOP
    v_obligation := v_sub * COALESCE(r.membership_slots, 1) * v_total_cycles;
    v_shortfall := v_obligation - COALESCE(r.paid, 0);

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

REVOKE ALL ON FUNCTION public.end_contribution_term() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_contribution_term() TO authenticated, service_role;
