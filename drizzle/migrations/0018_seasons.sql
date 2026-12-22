-- ============================================================================
-- Seasons: members choose the contribution weeks, admin closes the season and
-- preserves an immutable annual record.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  start_date date NOT NULL,
  weeks integer NOT NULL CHECK (weeks > 0),
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.season_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id),
  snapshot jsonb NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view seasons" ON public.seasons;
CREATE POLICY "Admins view seasons" ON public.seasons FOR SELECT TO authenticated USING (public.is_fund_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins view season records" ON public.season_records;
CREATE POLICY "Admins view season records" ON public.season_records FOR SELECT TO authenticated USING (public.is_fund_admin(auth.uid()));

GRANT SELECT ON public.seasons TO authenticated;
GRANT SELECT ON public.season_records TO authenticated;
GRANT ALL ON public.seasons TO service_role;
GRANT ALL ON public.season_records TO service_role;

-- Open a season: label, start date and the number of weeks members will contribute.
CREATE OR REPLACE FUNCTION public.open_season(_label text, _start_date date, _weeks integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF _label IS NULL OR btrim(_label) = '' THEN RAISE EXCEPTION 'A label is required'; END IF;
  IF _weeks IS NULL OR _weeks < 1 THEN RAISE EXCEPTION 'Weeks must be positive'; END IF;

  INSERT INTO public.seasons (label, start_date, weeks, end_date, created_by)
  VALUES (btrim(_label), _start_date, _weeks, _start_date + (_weeks * 7), auth.uid())
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'end_date', _start_date + (_weeks * 7));
END;
$$;

-- Close a season and preserve an immutable annual record.
CREATE OR REPLACE FUNCTION public.close_season(_season_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season public.seasons%ROWTYPE;
  v_snapshot jsonb;
  v_record_id uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = _season_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season not found'; END IF;
  IF v_season.status = 'closed' THEN RAISE EXCEPTION 'Season already closed'; END IF;

  SELECT jsonb_build_object(
    'season_label', v_season.label,
    'start_date', v_season.start_date,
    'end_date', v_season.end_date,
    'weeks', v_season.weeks,
    'closed_at', now(),
    'totals', jsonb_build_object(
      'savings', (SELECT COALESCE(SUM(contribution_balance), 0) FROM public.member_wallets),
      'advance_credit_coverage', (SELECT COALESCE(SUM(advance_credit), 0) FROM public.member_wallets),
      'loans_issued', (SELECT COALESCE(SUM(amount), 0) FROM public.loans WHERE status IN ('approved', 'disbursed', 'repaid')),
      'loans_outstanding', (SELECT COALESCE(SUM(outstanding_balance), 0) FROM public.loans WHERE status IN ('approved', 'disbursed')),
      'interest_collected', (SELECT COALESCE(SUM(interest_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'penalties_collected', (SELECT COALESCE(SUM(penalty_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'active_members', (SELECT COUNT(*) FROM public.member_profiles WHERE status = 'active'),
      'total_cycles', (SELECT COUNT(*) FROM public.contribution_cycles)
    ),
    'members', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'member_user_id', mp.user_id,
        'full_name', mp.full_name,
        'savings', COALESCE(mw.contribution_balance, 0),
        'advance_credit_coverage', COALESCE(mw.advance_credit, 0),
        'loans_outstanding', COALESCE((
          SELECT SUM(outstanding_balance) FROM public.loans l
          WHERE l.member_user_id = mp.user_id AND l.status IN ('approved', 'disbursed')
        ), 0),
        'profit_share_eligible', mp.profit_share_eligible,
        'slots', mp.membership_slots
      ) ORDER BY mp.full_name), '[]'::jsonb)
      FROM public.member_profiles mp
      LEFT JOIN public.member_wallets mw ON mw.member_user_id = mp.user_id
      WHERE mp.status = 'active'
    )
  ) INTO v_snapshot;

  INSERT INTO public.season_records (season_id, snapshot, created_by)
  VALUES (_season_id, v_snapshot, auth.uid())
  RETURNING id INTO v_record_id;

  UPDATE public.seasons SET status = 'closed', closed_at = now() WHERE id = _season_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'SEASON_CLOSED', 'season', _season_id, jsonb_build_object('record_id', v_record_id));

  RETURN jsonb_build_object('season_id', _season_id, 'record_id', v_record_id);
END;
$$;

REVOKE ALL ON FUNCTION public.open_season(text, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_season(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_season(text, date, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_season(uuid) TO authenticated, service_role;
