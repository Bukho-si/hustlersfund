-- ============================================================================
-- Future seasons — delivery order #3 (part 1): member opt-in + season-aware
-- obligations + validated open_season.
-- ============================================================================

-- Member opt-in: record enrolment once, idempotent.
CREATE OR REPLACE FUNCTION public.join_season(_season_id uuid, _slots integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season public.seasons%ROWTYPE;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _slots IS NULL OR _slots < 1 THEN
    RAISE EXCEPTION 'Slots must be positive';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = _season_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season not found'; END IF;
  IF v_season.status <> 'active' THEN RAISE EXCEPTION 'Season is not open for enrolment'; END IF;

  INSERT INTO public.season_enrolments (season_id, member_user_id, slots, created_by)
  VALUES (_season_id, v_uid, _slots, v_uid)
  ON CONFLICT (season_id, member_user_id) DO NOTHING;

  RETURN jsonb_build_object('season_id', _season_id, 'member_user_id', v_uid, 'slots', _slots, 'enrolled', true);
END;
$$;

-- Validated season open (no archive): Feb start, 38-42 weeks, no overlap, end-date preview.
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

  RETURN jsonb_build_object('id', v_id, 'end_date', v_end);
END;
$$;

-- Obligations follow enrolment: an enrolled member is obligated from the week
-- they joined onward (no retrospective arrears); without enrolments, fall back
-- to all active members (legacy cycles).
CREATE OR REPLACE FUNCTION public.create_obligations_on_cycle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_sub numeric;
  v_has_enrolments boolean;
  v_obligation numeric;
  v_draw numeric;
  v_member record;
BEGIN
  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.season_enrolments WHERE season_id = NEW.season_id)
    INTO v_has_enrolments;

  IF v_has_enrolments THEN
    FOR v_member IN
      SELECT se.member_user_id, se.slots, COALESCE(mw.advance_credit, 0) AS credit
      FROM public.season_enrolments se
      LEFT JOIN public.member_wallets mw ON mw.member_user_id = se.member_user_id
      WHERE se.season_id = NEW.season_id
        AND se.joined_at::date <= NEW.week_start_date
    LOOP
      v_obligation := v_sub * COALESCE(v_member.slots, 1);
      v_draw := LEAST(v_member.credit, v_obligation);

      IF v_draw > 0 THEN
        UPDATE public.member_wallets
          SET advance_credit = advance_credit - v_draw, updated_at = now()
          WHERE member_user_id = v_member.member_user_id;
      END IF;

      INSERT INTO public.contribution_obligations (cycle_id, member_user_id, season_id, amount_due, due_on, status)
      VALUES (NEW.id, v_member.member_user_id, NEW.season_id, v_obligation - v_draw, NEW.deadline::date,
              CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END);
    END LOOP;
  ELSE
    FOR v_member IN
      SELECT mp.user_id, COALESCE(mp.membership_slots, 1) AS slots, COALESCE(mw.advance_credit, 0) AS credit
      FROM public.member_profiles mp
      LEFT JOIN public.member_wallets mw ON mw.member_user_id = mp.user_id
      WHERE mp.status = 'active'
    LOOP
      v_obligation := v_sub * COALESCE(v_member.slots, 1);
      v_draw := LEAST(v_member.credit, v_obligation);

      IF v_draw > 0 THEN
        UPDATE public.member_wallets
          SET advance_credit = advance_credit - v_draw, updated_at = now()
          WHERE member_user_id = v_member.user_id;
      END IF;

      INSERT INTO public.contribution_obligations (cycle_id, member_user_id, season_id, amount_due, due_on, status)
      VALUES (NEW.id, v_member.user_id, NEW.season_id, v_obligation - v_draw, NEW.deadline::date,
              CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END);
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.join_season(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_season(text, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_obligations_on_cycle() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_season(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_season(text, date, integer) TO authenticated, service_role;
