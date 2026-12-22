-- Members may read basic season dates; annual financial records remain official-only.
DROP POLICY IF EXISTS "Members view seasons" ON public.seasons;
CREATE POLICY "Members view seasons" ON public.seasons
  FOR SELECT TO authenticated USING (true);

CREATE UNIQUE INDEX IF NOT EXISTS uq_contribution_obligations_cycle_member
  ON public.contribution_obligations(cycle_id, member_user_id);

-- Monday-start weeks: Tuesday close and Wednesday 23:59 Africa/Johannesburg.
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
      (v_week_start + 2)::timestamp + interval '21 hours 59 minutes 59 seconds',
      (v_week_start + 1)::timestamp + interval '21 hours 59 minutes 59 seconds',
      false,
      _season_id
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('generated', v_count, 'season_id', _season_id);
END;
$$;

-- Create a joined member's obligations from their effective week onward.
CREATE OR REPLACE FUNCTION public.enrol_member_obligations(_season_id uuid, _member_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_enrolment record;
  v_cycle record;
  v_sub numeric;
  v_credit numeric := 0;
  v_obligation numeric;
  v_draw numeric;
BEGIN
  SELECT season_id, member_user_id, slots, joined_at
    INTO v_enrolment
    FROM public.season_enrolments
    WHERE season_id = _season_id AND member_user_id = _member_user_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN v_sub := 1; END IF;

  SELECT COALESCE(advance_credit, 0) INTO v_credit
    FROM public.member_wallets
    WHERE member_user_id = _member_user_id
    FOR UPDATE;
  IF NOT FOUND THEN v_credit := 0; END IF;

  FOR v_cycle IN
    SELECT c.id, c.week_start_date, c.deadline
      FROM public.contribution_cycles c
      WHERE c.season_id = _season_id
        AND c.week_start_date >= v_enrolment.joined_at::date
        AND NOT EXISTS (
          SELECT 1 FROM public.contribution_obligations o
          WHERE o.cycle_id = c.id AND o.member_user_id = _member_user_id
        )
      ORDER BY c.week_start_date
  LOOP
    v_obligation := v_sub * v_enrolment.slots;
    v_draw := LEAST(v_credit, v_obligation);
    INSERT INTO public.contribution_obligations
      (cycle_id, member_user_id, season_id, amount_due, due_on, status)
    VALUES (
      v_cycle.id,
      _member_user_id,
      _season_id,
      v_obligation - v_draw,
      v_cycle.deadline::date,
      CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END
    );
    v_credit := v_credit - v_draw;
  END LOOP;

  UPDATE public.member_wallets
    SET advance_credit = v_credit, updated_at = now()
    WHERE member_user_id = _member_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_season(_season_id uuid, _slots integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season public.seasons%ROWTYPE;
  v_uid uuid := auth.uid();
  v_slots integer;
  v_new boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _slots IS NULL OR _slots < 1 THEN RAISE EXCEPTION 'Slots must be positive'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.member_profiles WHERE user_id = v_uid AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only active members can join a season';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = _season_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season not found'; END IF;
  IF v_season.status <> 'active' THEN RAISE EXCEPTION 'Season is not open for enrolment'; END IF;

  INSERT INTO public.season_enrolments (season_id, member_user_id, slots, created_by)
  VALUES (_season_id, v_uid, _slots, v_uid)
  ON CONFLICT (season_id, member_user_id) DO NOTHING
  RETURNING slots INTO v_slots;

  IF FOUND THEN
    v_new := true;
    PERFORM public.enrol_member_obligations(_season_id, v_uid);
  ELSE
    SELECT slots INTO v_slots FROM public.season_enrolments
      WHERE season_id = _season_id AND member_user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'season_id', _season_id,
    'member_user_id', v_uid,
    'slots', v_slots,
    'enrolled', true,
    'new_enrolment', v_new
  );
END;
$$;

-- New seasons never fall back to all active members: opt-in is mandatory.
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
  IF NEW.season_id IS NOT NULL THEN
    FOR v_member IN
      SELECT se.member_user_id
        FROM public.season_enrolments se
        WHERE se.season_id = NEW.season_id
          AND se.joined_at::date <= NEW.week_start_date
    LOOP
      PERFORM public.enrol_member_obligations(NEW.season_id, v_member.member_user_id);
    END LOOP;
    RETURN NEW;
  END IF;

  -- Legacy unlabelled cycles retain their original behaviour.
  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN v_sub := 1; END IF;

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
    INSERT INTO public.contribution_obligations
      (cycle_id, member_user_id, season_id, amount_due, due_on, status)
    VALUES (
      NEW.id, v_member.user_id, NEW.season_id, v_obligation - v_draw,
      NEW.deadline::date, CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END
    )
    ON CONFLICT (cycle_id, member_user_id) DO NOTHING;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_season(_label text, _start_date date, _weeks integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_end date;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF _label IS NULL OR btrim(_label) = '' THEN RAISE EXCEPTION 'A label is required'; END IF;
  IF _weeks IS NULL OR _weeks < 38 OR _weeks > 42 THEN RAISE EXCEPTION 'Weeks must be between 38 and 42'; END IF;
  IF EXTRACT(MONTH FROM _start_date) <> 2 OR EXTRACT(ISODOW FROM _start_date) <> 1 THEN
    RAISE EXCEPTION 'The season must start on a Monday in February';
  END IF;
  IF EXISTS (SELECT 1 FROM public.seasons WHERE status = 'active') THEN
    RAISE EXCEPTION 'An active season already exists';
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

-- One-time legacy archive: a separate closed 2026 record plus a fresh 2027 season.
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

  UPDATE public.contribution_cycles
    SET season_id = v_archive_id, is_closed = true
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

-- Enforce season and closed-week rules on every subscription insert or relink.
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
DROP TRIGGER IF EXISTS trg_stamp_season_on_payment ON public.payments;
CREATE TRIGGER trg_stamp_season_on_payment
  BEFORE INSERT OR UPDATE OF cycle_id, season_id ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.stamp_season_on_payment();

-- A member's wallet register shows the active season, not archived obligations.
CREATE OR REPLACE FUNCTION public.member_register_own()
RETURNS TABLE(cycle_id uuid, week_start_date date, due_on date, amount_due numeric, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  RETURN QUERY
  SELECT c.id, c.week_start_date::date, o.due_on, COALESCE(o.amount_due, 0),
    CASE
      WHEN o.id IS NULL THEN 'not_joined'
      WHEN o.status = 'paid' THEN 'paid'
      WHEN o.due_on < current_date THEN 'default'
      ELSE 'not_due'
    END AS status
  FROM public.contribution_cycles c
  LEFT JOIN public.contribution_obligations o
    ON o.member_user_id = auth.uid() AND o.cycle_id = c.id
  WHERE public.active_season_id() IS NULL OR c.season_id = public.active_season_id()
  ORDER BY c.week_start_date;
END;
$$;

-- Closure review is scoped to the selected season wherever records have seasons.
CREATE OR REPLACE FUNCTION public.close_season_review(_season_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_unverified integer := 0;
  v_open_obligations integer := 0;
  v_disputed integer := 0;
  v_draft integer := 0;
  v_pending_transfers integer := 0;
  v_blockers jsonb := '[]';
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;

  SELECT COUNT(*) INTO v_unverified FROM public.payments
    WHERE status IN ('submitted', 'pending_verification') AND season_id = _season_id;
  SELECT COUNT(*) INTO v_open_obligations FROM public.contribution_obligations
    WHERE status = 'open' AND season_id = _season_id;
  SELECT COUNT(*) INTO v_disputed FROM public.bank_reconciliations WHERE status = 'disputed';
  SELECT COUNT(*) INTO v_draft FROM public.exit_settlements WHERE status = 'draft';
  SELECT COUNT(*) INTO v_pending_transfers FROM public.slot_transfers WHERE status = 'pending';

  IF v_unverified > 0 THEN
    v_blockers := v_blockers || jsonb_build_object('type', 'unverified_payments', 'count', v_unverified, 'reason', 'Payments awaiting verification');
  END IF;
  IF v_open_obligations > 0 THEN
    v_blockers := v_blockers || jsonb_build_object('type', 'open_obligations', 'count', v_open_obligations, 'reason', 'Members have unpaid contributions');
  END IF;
  IF v_disputed > 0 THEN
    v_blockers := v_blockers || jsonb_build_object('type', 'disputed_reconciliation', 'count', v_disputed, 'reason', 'Bank reconciliation disputes unresolved');
  END IF;
  IF v_draft > 0 THEN
    v_blockers := v_blockers || jsonb_build_object('type', 'draft_settlements', 'count', v_draft, 'reason', 'Exit settlements awaiting sign-off');
  END IF;
  IF v_pending_transfers > 0 THEN
    v_blockers := v_blockers || jsonb_build_object('type', 'pending_transfers', 'count', v_pending_transfers, 'reason', 'Slot transfers awaiting approval');
  END IF;

  RETURN jsonb_build_object('season_id', _season_id, 'blocked', jsonb_array_length(v_blockers) > 0, 'blockers', v_blockers);
END;
$$;

-- Rebuilds remain admin-only and respect the active-season savings boundary.
CREATE OR REPLACE FUNCTION public.recalculate_wallet_balance(_member_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_contribution numeric := 0;
  v_joining numeric := 0;
  v_petrol numeric := 0;
  v_personal numeric := 0;
  v_emergency numeric := 0;
  v_season uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN RAISE EXCEPTION 'Not authorised'; END IF;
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
      WHERE member_user_id = _member_user_id AND transaction_type = 'weekly_contribution';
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

  INSERT INTO public.member_wallets
    (member_user_id, contribution_balance, joining_fee_balance, petrol_loan_balance, personal_loan_balance, emergency_contributions_total, updated_at)
  VALUES
    (_member_user_id, v_contribution, v_joining, v_petrol, v_personal, v_emergency, now())
  ON CONFLICT (member_user_id) DO UPDATE SET
    contribution_balance = v_contribution,
    joining_fee_balance = v_joining,
    petrol_loan_balance = v_petrol,
    personal_loan_balance = v_personal,
    emergency_contributions_total = v_emergency,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.enrol_member_obligations(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_season_cycles(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_season(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_season(text, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_completed_season(text, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_obligations_on_cycle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_season_on_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_register_own() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_season_review(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recalculate_wallet_balance(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.enrol_member_obligations(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.generate_season_cycles(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_season(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_season(text, date, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.archive_completed_season(text, date, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.member_register_own() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_season_review(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recalculate_wallet_balance(uuid) TO authenticated, service_role;