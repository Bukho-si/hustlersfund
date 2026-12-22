-- Permit only the guarded archive transaction to backfill blank payment seasons.

CREATE OR REPLACE FUNCTION public.stamp_season_on_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_cycle record;
BEGIN
  IF NEW.cycle_id IS NOT NULL THEN
    SELECT id, season_id, is_closed INTO v_cycle
      FROM public.contribution_cycles WHERE id = NEW.cycle_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contribution week not found'; END IF;

    -- Only the privileged archive function enables this transaction-local path.
    -- It may backfill a previously blank season without changing member or week.
    IF current_setting('app.season_archive', true) = 'on' AND TG_OP = 'UPDATE' THEN
      IF OLD.season_id IS NULL
         AND OLD.member_user_id = NEW.member_user_id
         AND OLD.cycle_id = NEW.cycle_id THEN
        IF NEW.season_id IS DISTINCT FROM v_cycle.season_id THEN
          RAISE EXCEPTION 'Archive season does not match the contribution week';
        END IF;
        RETURN NEW;
      END IF;
    END IF;

    IF v_cycle.is_closed THEN RAISE EXCEPTION 'This contribution week is closed'; END IF;
    IF EXISTS (SELECT 1 FROM public.seasons WHERE id = v_cycle.season_id AND status = 'closed') THEN
      RAISE EXCEPTION 'This season is closed';
    END IF;
    IF NEW.season_id IS NOT NULL AND NEW.season_id <> v_cycle.season_id THEN
      RAISE EXCEPTION 'Payment season does not match the contribution week';
    END IF;
    NEW.season_id := v_cycle.season_id;
    IF v_cycle.season_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.season_enrolments
      WHERE season_id = v_cycle.season_id AND member_user_id = NEW.member_user_id
    ) THEN
      RAISE EXCEPTION 'Join this season before submitting a subscription';
    END IF;
  END IF;

  IF NEW.season_id IS NULL THEN NEW.season_id := public.active_season_id(); END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_completed_season(_label text, _start_date date, _weeks integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_archive_id uuid;
  v_season_id uuid;
  v_record_id uuid;
  v_snapshot jsonb;
  v_archive_start date;
  v_archive_end date;
  v_archive_weeks integer;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  PERFORM set_config('app.season_archive', 'on', true);
  IF _label IS NULL OR btrim(_label) = '' THEN RAISE EXCEPTION 'A label is required'; END IF;
  IF _weeks IS NULL OR _weeks < 38 OR _weeks > 42 THEN RAISE EXCEPTION 'Weeks must be between 38 and 42'; END IF;
  IF EXTRACT(MONTH FROM _start_date) <> 2 OR EXTRACT(ISODOW FROM _start_date) <> 1 THEN
    RAISE EXCEPTION 'The season must start on a Monday in February';
  END IF;
  IF EXISTS (SELECT 1 FROM public.seasons WHERE status = 'active') THEN
    RAISE EXCEPTION 'An active season already exists';
  END IF;
  IF EXISTS (SELECT 1 FROM public.season_records) THEN
    RAISE EXCEPTION 'A completed-season archive already exists; use Open Season instead';
  END IF;

  SELECT MIN(week_start_date), MAX(week_end_date), COUNT(*)
    INTO v_archive_start, v_archive_end, v_archive_weeks
    FROM public.contribution_cycles
    WHERE season_id IS NULL;
  v_archive_start := COALESCE(v_archive_start, DATE '2026-02-02');
  v_archive_end := COALESCE(v_archive_end, DATE '2026-12-27');
  v_archive_weeks := GREATEST(COALESCE(v_archive_weeks, 0), 1);

  INSERT INTO public.seasons
    (label, start_date, weeks, end_date, status, created_by, closed_at)
  VALUES
    ('2026 Season', v_archive_start, v_archive_weeks, v_archive_end, 'closed', auth.uid(), now())
  RETURNING id INTO v_archive_id;

  SELECT jsonb_build_object(
    'season_label', '2026 Season',
    'archive_label', '2026 Season archive',
    'start_date', v_archive_start,
    'end_date', v_archive_end,
    'weeks', v_archive_weeks,
    'closed_at', now(),
    'captured_at', now(),
    'totals', jsonb_build_object(
      'savings', (SELECT COALESCE(SUM(contribution_balance), 0) FROM public.member_wallets),
      'savings_before_reset', (SELECT COALESCE(SUM(contribution_balance), 0) FROM public.member_wallets),
      'advance_credit_coverage', (SELECT COALESCE(SUM(advance_credit), 0) FROM public.member_wallets),
      'advance_credit_before_reset', (SELECT COALESCE(SUM(advance_credit), 0) FROM public.member_wallets),
      'loans_issued', (SELECT COALESCE(SUM(amount), 0) FROM public.loans WHERE status IN ('approved', 'disbursed', 'repaid')),
      'loans_outstanding', (SELECT COALESCE(SUM(outstanding_balance), 0) FROM public.loans WHERE status IN ('approved', 'disbursed')),
      'interest_collected', (SELECT COALESCE(SUM(interest_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'penalties_collected', (SELECT COALESCE(SUM(penalty_amount), 0) FROM public.loan_repayments WHERE source IN ('payment_verification', 'admin_record')),
      'active_members', (SELECT COUNT(*) FROM public.member_profiles WHERE status = 'active'),
      'total_cycles', v_archive_weeks,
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

  INSERT INTO public.season_records (season_id, snapshot, created_by)
  VALUES (v_archive_id, v_snapshot, auth.uid())
  RETURNING id INTO v_record_id;

  -- Link records while the legacy weeks are still open; the payment trigger
  -- correctly rejects changes after a week has been closed.
  UPDATE public.contribution_cycles
    SET season_id = v_archive_id
    WHERE season_id IS NULL;

  UPDATE public.contribution_obligations o
    SET season_id = c.season_id
    FROM public.contribution_cycles c
    WHERE o.cycle_id = c.id AND o.season_id IS NULL;
  UPDATE public.contribution_obligations SET season_id = v_archive_id WHERE season_id IS NULL;

  UPDATE public.payments p
    SET season_id = c.season_id
    FROM public.contribution_cycles c
    WHERE p.cycle_id = c.id AND p.season_id IS NULL;
  UPDATE public.payments SET season_id = v_archive_id WHERE season_id IS NULL;

  UPDATE public.loans SET season_id = v_archive_id WHERE season_id IS NULL;
  UPDATE public.loan_repayments SET season_id = v_archive_id WHERE season_id IS NULL;
  UPDATE public.wallet_transactions SET season_id = v_archive_id WHERE season_id IS NULL;

  UPDATE public.contribution_cycles
    SET is_closed = true
    WHERE season_id = v_archive_id;

  -- Audited opening boundary: no bank movement and no loan write-off.
  UPDATE public.member_wallets
    SET contribution_balance = 0, advance_credit = 0, updated_at = now();

  INSERT INTO public.seasons (label, start_date, weeks, end_date, status, created_by)
  VALUES (btrim(_label), _start_date, _weeks, _start_date + (_weeks * 7), 'active', auth.uid())
  RETURNING id INTO v_season_id;
  PERFORM public.generate_season_cycles(v_season_id);

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (
    auth.uid(), 'SEASON_ARCHIVED_AND_OPENED', 'season', v_season_id,
    jsonb_build_object(
      'archive_season_id', v_archive_id,
      'record_id', v_record_id,
      'weeks', _weeks,
      'start_date', _start_date,
      'savings_opening_balance', 0,
      'loans_preserved', true
    )
  );

  RETURN jsonb_build_object(
    'season_id', v_season_id,
    'archive_season_id', v_archive_id,
    'record_id', v_record_id,
    'cycles_created', _weeks
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_season_on_payment() FROM PUBLIC, anon, authenticated;
