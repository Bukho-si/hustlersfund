-- ============================================================================
-- Task 6 — Profit share preview (deeptask.md §3.3)
-- Compute-only: funded slot-cycles, realised-income pool, eligibility preview.
-- It never marks dividends as paid.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.preview_profit_distribution()
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_interest numeric := 0;
  v_penalties numeric := 0;
  v_pool numeric := 0;
  v_sub numeric := 0;
  v_total_weight numeric := 0;
  v_members jsonb := '[]';
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  -- Realised income only: cash-collected interest + penalties.
  -- Excludes savings_offset (non-cash) and waived/unpaid interest.
  SELECT COALESCE(SUM(interest_amount), 0) INTO v_interest
    FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record');
  SELECT COALESCE(SUM(penalty_amount), 0) INTO v_penalties
    FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record');
  v_pool := v_interest + v_penalties;

  -- Weekly subscription amount per slot (configured).
  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1; -- avoid division by zero
  END IF;

  -- Total weight across eligible members only.
  SELECT COALESCE(SUM(f.funded_slot_cycles), 0) INTO v_total_weight
  FROM public.member_profiles mp
  JOIN (
    SELECT member_user_id, SUM(base_amount) / v_sub AS funded_slot_cycles
    FROM public.payments WHERE status = 'verified'
    GROUP BY member_user_id
  ) f ON f.member_user_id = mp.user_id
  WHERE mp.profit_share_eligible = true AND mp.status = 'active';

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'member_user_id', mp.user_id,
      'full_name', mp.full_name,
      'eligible', (mp.profit_share_eligible AND mp.status = 'active'),
      'disqualification_reason', CASE
        WHEN mp.status <> 'active' THEN 'member exited'
        WHEN mp.profit_share_eligible = false THEN 'profit share forfeited (Rule A/B)'
        ELSE NULL END,
      'funded_slot_cycles', ROUND(COALESCE(f.funded_slot_cycles, 0), 4),
      'payout', CASE
        WHEN mp.profit_share_eligible AND mp.status = 'active'
          THEN ROUND(v_pool * COALESCE(f.funded_slot_cycles, 0) / NULLIF(v_total_weight, 0), 2)
        ELSE 0 END
    )
    ORDER BY mp.full_name
  ), '[]'::jsonb) INTO v_members
  FROM public.member_profiles mp
  LEFT JOIN (
    SELECT member_user_id, SUM(base_amount) / v_sub AS funded_slot_cycles
    FROM public.payments WHERE status = 'verified'
    GROUP BY member_user_id
  ) f ON f.member_user_id = mp.user_id;

  RETURN jsonb_build_object(
    'pool', ROUND(v_pool, 2),
    'interest', ROUND(v_interest, 2),
    'penalties', ROUND(v_penalties, 2),
    'total_weight', ROUND(v_total_weight, 4),
    'members', v_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_profit_distribution() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_profit_distribution() TO authenticated, service_role;
