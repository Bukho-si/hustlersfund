-- ============================================================================
-- Future seasons — delivery order #4: season selector (backend).
-- Registers, arrears and profit preview accept an optional season; null = all-time.
-- ============================================================================

DROP FUNCTION IF EXISTS public.member_register();
DROP FUNCTION IF EXISTS public.treasurer_arrears_register();
DROP FUNCTION IF EXISTS public.preview_profit_distribution();

CREATE OR REPLACE FUNCTION public.member_register(_season_id uuid DEFAULT NULL)
RETURNS TABLE(member_user_id uuid, full_name text, cycle_id uuid, week_start_date date, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  RETURN QUERY
  SELECT m.user_id, m.full_name, c.id, c.week_start_date::date,
    CASE
      WHEN o.id IS NULL THEN 'not_joined'
      WHEN o.status = 'paid' THEN 'paid'
      WHEN o.due_on < current_date THEN 'default'
      ELSE 'not_due'
    END AS status
  FROM public.member_profiles m
  CROSS JOIN public.contribution_cycles c
  LEFT JOIN public.contribution_obligations o ON o.member_user_id = m.user_id AND o.cycle_id = c.id
  WHERE m.status = 'active'
    AND (_season_id IS NULL OR c.season_id = _season_id)
  ORDER BY m.full_name, c.week_start_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.treasurer_arrears_register(_season_id uuid DEFAULT NULL)
RETURNS TABLE(member_user_id uuid, full_name text, cycle_id uuid, due_on date, amount_due numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  RETURN QUERY
  SELECT o.member_user_id, mp.full_name, o.cycle_id, o.due_on, o.amount_due
  FROM public.contribution_obligations o
  JOIN public.member_profiles mp ON mp.user_id = o.member_user_id
  WHERE o.status = 'open' AND o.due_on < current_date
    AND (_season_id IS NULL OR o.season_id = _season_id)
  ORDER BY mp.full_name, o.due_on;
END;
$$;

CREATE OR REPLACE FUNCTION public.preview_profit_distribution(_season_id uuid DEFAULT NULL)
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

  SELECT COALESCE(SUM(interest_amount), 0) INTO v_interest_collected
    FROM public.loan_repayments
    WHERE source IN ('payment_verification', 'admin_record')
      AND (_season_id IS NULL OR season_id = _season_id);
  SELECT COALESCE(SUM(penalty_amount), 0) INTO v_penalties_collected
    FROM public.loan_repayments
    WHERE source IN ('payment_verification', 'admin_record')
      AND (_season_id IS NULL OR season_id = _season_id);
  v_pool_collected := v_interest_collected + v_penalties_collected;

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
  IF v_sub <= 0 THEN v_sub := 1; END IF;

  SELECT COALESCE(SUM(f.funded_slot_cycles), 0) INTO v_total_weight
  FROM public.member_profiles mp
  JOIN (
    SELECT member_user_id, SUM(base_amount) / v_sub AS funded_slot_cycles
    FROM public.payments
    WHERE status = 'verified' AND (_season_id IS NULL OR season_id = _season_id)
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
    FROM public.payments
    WHERE status = 'verified' AND (_season_id IS NULL OR season_id = _season_id)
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

REVOKE ALL ON FUNCTION public.member_register(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.treasurer_arrears_register(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.preview_profit_distribution(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_register(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.treasurer_arrears_register(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preview_profit_distribution(uuid) TO authenticated, service_role;
