-- ============================================================================
-- Profit preview v2: collected vs outstanding, plus projected year-end pool.
-- Collected = realised cash income; Outstanding = still-to-collect interest +
-- active penalties; Projected = collected + outstanding. Never marks paid.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.preview_profit_distribution()
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_interest_collected numeric := 0;
  v_penalties_collected numeric := 0;
  v_pool_collected numeric := 0;
  v_interest_outstanding numeric := 0;
  v_penalties_outstanding numeric := 0;
  v_pool_outstanding numeric := 0;
  v_pool_projected numeric := 0;
  v_sub numeric := 0;
  v_total_weight numeric := 0;
  v_members jsonb := '[]';
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  -- Collected (realised cash income).
  SELECT COALESCE(SUM(interest_amount), 0) INTO v_interest_collected
    FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record');
  SELECT COALESCE(SUM(penalty_amount), 0) INTO v_penalties_collected
    FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record');
  v_pool_collected := v_interest_collected + v_penalties_collected;

  -- Outstanding (still to collect, assuming full repayment).
  SELECT COALESCE(SUM(interest_amount), 0) INTO v_interest_outstanding
    FROM public.loans WHERE status IN ('approved', 'disbursed');
  v_interest_outstanding := GREATEST(v_interest_outstanding - v_interest_collected, 0);

  SELECT COALESCE(SUM(amount), 0) INTO v_penalties_outstanding
    FROM public.loan_penalties WHERE waived_at IS NULL;
  v_penalties_outstanding := GREATEST(v_penalties_outstanding - v_penalties_collected, 0);

  v_pool_outstanding := v_interest_outstanding + v_penalties_outstanding;
  v_pool_projected := v_pool_collected + v_pool_outstanding;

  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1;
  END IF;

  SELECT COALESCE(SUM(f.funded_slot_cycles), 0) INTO v_total_weight
  FROM public.member_profiles mp
  JOIN (
    SELECT member_user_id, SUM(base_amount) / v_sub AS funded_slot_cycles
    FROM public.payments WHERE status = 'verified'
    GROUP BY member_user_id
  ) f ON f.member_user_id = mp.user_id
  WHERE mp.profit_share_eligible = true AND mp.status = 'active';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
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
        THEN ROUND(v_pool_collected * COALESCE(f.funded_slot_cycles, 0) / NULLIF(v_total_weight, 0), 2)
      ELSE 0 END,
    'projected_payout', CASE
      WHEN mp.profit_share_eligible AND mp.status = 'active'
        THEN ROUND(v_pool_projected * COALESCE(f.funded_slot_cycles, 0) / NULLIF(v_total_weight, 0), 2)
      ELSE 0 END
  ) ORDER BY mp.full_name), '[]'::jsonb) INTO v_members
  FROM public.member_profiles mp
  LEFT JOIN (
    SELECT member_user_id, SUM(base_amount) / v_sub AS funded_slot_cycles
    FROM public.payments WHERE status = 'verified'
    GROUP BY member_user_id
  ) f ON f.member_user_id = mp.user_id;

  RETURN jsonb_build_object(
    'interest_collected', ROUND(v_interest_collected, 2),
    'penalties_collected', ROUND(v_penalties_collected, 2),
    'pool_collected', ROUND(v_pool_collected, 2),
    'interest_outstanding', ROUND(v_interest_outstanding, 2),
    'penalties_outstanding', ROUND(v_penalties_outstanding, 2),
    'pool_outstanding', ROUND(v_pool_outstanding, 2),
    'pool_projected', ROUND(v_pool_projected, 2),
    'total_weight', ROUND(v_total_weight, 4),
    'members', v_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_profit_distribution() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_profit_distribution() TO authenticated, service_role;
