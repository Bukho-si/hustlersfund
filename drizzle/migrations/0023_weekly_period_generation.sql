-- ============================================================================
-- Future seasons — delivery order #3 (part 2): weekly-period generation.
-- Matches the existing cycle auto-fill: 7-day weeks, deadline on the 4th day
-- at 23:59 (Wednesday for a Sunday start), close 8 days out (next Tuesday).
-- The season's end_date is the financial-close boundary; the final contribution
-- week is start + (weeks-1)*7.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.generate_season_cycles(_season_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season public.seasons%ROWTYPE;
  v_i integer;
  v_week_start date;
  v_count integer := 0;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = _season_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season not found'; END IF;
  IF v_season.status <> 'active' THEN RAISE EXCEPTION 'Season is not active'; END IF;

  -- Idempotent: never duplicate a season's weekly periods.
  IF EXISTS (SELECT 1 FROM public.contribution_cycles WHERE season_id = _season_id) THEN
    RETURN jsonb_build_object('generated', 0, 'season_id', _season_id, 'message', 'cycles already exist');
  END IF;

  FOR v_i IN 0 .. (v_season.weeks - 1) LOOP
    v_week_start := v_season.start_date + (v_i * 7);

    INSERT INTO public.contribution_cycles
      (week_start_date, week_end_date, deadline, closes_on, is_closed, season_id)
    VALUES (
      v_week_start,
      v_week_start + 6,
      (v_week_start + 3)::timestamp + interval '23 hours 59 minutes 59 seconds',
      (v_week_start + 8)::timestamp + interval '23 hours 59 minutes 59 seconds',
      false,
      _season_id
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('generated', v_count, 'season_id', _season_id);
END;
$$;

-- Opening a season also creates its weekly periods.
CREATE OR REPLACE FUNCTION public.open_season(_label text, _start_date date, _weeks integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_end date;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF _label IS NULL OR btrim(_label) = '' THEN
    RAISE EXCEPTION 'A label is required';
  END IF;
  IF _weeks IS NULL OR _weeks < 38 OR _weeks > 42 THEN
    RAISE EXCEPTION 'Weeks must be between 38 and 42';
  END IF;
  IF EXTRACT(MONTH FROM _start_date) <> 2 THEN
    RAISE EXCEPTION 'The season must start in February';
  END IF;

  v_end := _start_date + (_weeks * 7);

  IF EXISTS (SELECT 1 FROM public.seasons s WHERE (s.start_date, s.end_date) OVERLAPS (_start_date, v_end)) THEN
    RAISE EXCEPTION 'The season overlaps an existing season';
  END IF;

  INSERT INTO public.seasons (label, start_date, weeks, end_date, status, created_by)
  VALUES (btrim(_label), _start_date, _weeks, v_end, 'active', auth.uid())
  RETURNING id INTO v_id;

  PERFORM public.generate_season_cycles(v_id);

  RETURN jsonb_build_object('id', v_id, 'end_date', v_end, 'cycles_created', _weeks);
END;
$$;

-- Archiving a completed year also creates the new season's weekly periods.
CREATE OR REPLACE FUNCTION public.archive_completed_season(_label text, _start_date date, _weeks integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_active integer;
  v_season_id uuid;
  v_record_id uuid;
  v_snapshot jsonb;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF _label IS NULL OR btrim(_label) = '' THEN
    RAISE EXCEPTION 'A label is required';
  END IF;
  IF _weeks IS NULL OR _weeks < 38 OR _weeks > 42 THEN
    RAISE EXCEPTION 'Weeks must be between 38 and 42';
  END IF;
  IF EXTRACT(MONTH FROM _start_date) <> 2 THEN
    RAISE EXCEPTION 'The season must start in February';
  END IF;

  SELECT COUNT(*) INTO v_active FROM public.seasons WHERE status = 'active';
  IF v_active > 0 THEN
    RAISE EXCEPTION 'An active season already exists';
  END IF;

  SELECT jsonb_build_object(
    'archive_label', btrim(_label) || ' archive',
    'captured_at', now(),
    'totals', jsonb_build_object(
      'savings_before_reset', (SELECT COALESCE(SUM(contribution_balance), 0) FROM public.member_wallets),
      'advance_credit_before_reset', (SELECT COALESCE(SUM(advance_credit), 0) FROM public.member_wallets),
      'loans_outstanding', (SELECT COALESCE(SUM(outstanding_balance), 0) FROM public.loans WHERE status IN ('approved', 'disbursed')),
      'interest_collected', (SELECT COALESCE(SUM(interest_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'penalties_collected', (SELECT COALESCE(SUM(penalty_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'total_cycles', (SELECT COUNT(*) FROM public.contribution_cycles),
      'members_total', (SELECT COUNT(*) FROM public.member_profiles)
    ),
    'members', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'member_user_id', mp.user_id,
        'full_name', mp.full_name,
        'status', mp.status,
        'savings', COALESCE(mw.contribution_balance, 0),
        'advance_credit', COALESCE(mw.advance_credit, 0),
        'loans_outstanding', COALESCE((
          SELECT SUM(outstanding_balance) FROM public.loans l
          WHERE l.member_user_id = mp.user_id AND l.status IN ('approved', 'disbursed')
        ), 0),
        'profit_share_eligible', mp.profit_share_eligible,
        'slots', mp.membership_slots
      ) ORDER BY mp.full_name), '[]'::jsonb)
      FROM public.member_profiles mp
      LEFT JOIN public.member_wallets mw ON mw.member_user_id = mp.user_id
    ),
    'note', 'Archived amounts are records as captured, not proof of actual payouts. Sharing was completed outside this season workflow.'
  ) INTO v_snapshot;

  UPDATE public.member_wallets SET contribution_balance = 0, advance_credit = 0, updated_at = now();

  UPDATE public.contribution_cycles SET is_closed = true WHERE is_closed = false;

  INSERT INTO public.seasons (label, start_date, weeks, end_date, status, created_by)
  VALUES (btrim(_label), _start_date, _weeks, _start_date + (_weeks * 7), 'active', auth.uid())
  RETURNING id INTO v_season_id;

  PERFORM public.generate_season_cycles(v_season_id);

  INSERT INTO public.season_records (season_id, snapshot, created_by)
  VALUES (v_season_id, v_snapshot, auth.uid())
  RETURNING id INTO v_record_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'SEASON_ARCHIVED_AND_OPENED', 'season', v_season_id,
    jsonb_build_object('record_id', v_record_id, 'weeks', _weeks, 'start_date', _start_date));

  RETURN jsonb_build_object('season_id', v_season_id, 'record_id', v_record_id, 'cycles_created', _weeks);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_season_cycles(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_season(text, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_completed_season(text, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_season_cycles(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_season(text, date, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.archive_completed_season(text, date, integer) TO authenticated, service_role;
