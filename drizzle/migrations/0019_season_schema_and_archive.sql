-- ============================================================================
-- Future seasons — delivery order #1: season schema + archive/opening boundary.
-- 2026 stays read-only; the archive resets savings to R0 via an audited boundary
-- while debt remains owed and visible. Nothing here is a bank payment or a loan
-- write-off.
-- ============================================================================

-- 1. Season association (nullable, additive — existing history stays under 2026).
ALTER TABLE public.contribution_cycles
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);
ALTER TABLE public.contribution_obligations
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);

-- 2. Member opt-in per season.
CREATE TABLE IF NOT EXISTS public.season_enrolments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id),
  member_user_id uuid NOT NULL,
  slots integer NOT NULL DEFAULT 1 CHECK (slots > 0),
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid(),
  UNIQUE (season_id, member_user_id)
);

CREATE INDEX IF NOT EXISTS idx_season_enrolments_season ON public.season_enrolments(season_id);
CREATE INDEX IF NOT EXISTS idx_season_enrolments_member ON public.season_enrolments(member_user_id);

ALTER TABLE public.season_enrolments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members view own enrolments" ON public.season_enrolments;
CREATE POLICY "Members view own enrolments" ON public.season_enrolments FOR SELECT TO authenticated
  USING (member_user_id = auth.uid());

DROP POLICY IF EXISTS "Admins view all enrolments" ON public.season_enrolments;
CREATE POLICY "Admins view all enrolments" ON public.season_enrolments FOR SELECT TO authenticated
  USING (public.is_fund_admin(auth.uid()));

GRANT SELECT ON public.season_enrolments TO authenticated;
GRANT ALL ON public.season_enrolments TO service_role;

-- 3. Dated slot history (future dues only; never erases past savings).
CREATE TABLE IF NOT EXISTS public.member_slot_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_user_id uuid NOT NULL,
  slots integer NOT NULL CHECK (slots > 0),
  effective_on date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  changed_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_slot_history_member ON public.member_slot_history(member_user_id, effective_on);

ALTER TABLE public.member_slot_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view slot history" ON public.member_slot_history;
CREATE POLICY "Admins view slot history" ON public.member_slot_history FOR SELECT TO authenticated
  USING (public.is_fund_admin(auth.uid()));

GRANT SELECT ON public.member_slot_history TO authenticated;
GRANT ALL ON public.member_slot_history TO service_role;

-- 4. Archive the completed year and open the next season, exactly once.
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

  -- Snapshot every member (active, inactive, exited) with pre-reset balances.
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

  -- Opening boundary: savings and advance coverage start fresh at R0. Debt is untouched.
  UPDATE public.member_wallets SET contribution_balance = 0, advance_credit = 0, updated_at = now();

  -- Close legacy contribution periods (software-record boundary).
  UPDATE public.contribution_cycles SET is_closed = true WHERE is_closed = false;

  -- Create the new season.
  INSERT INTO public.seasons (label, start_date, weeks, end_date, status, created_by)
  VALUES (btrim(_label), _start_date, _weeks, _start_date + (_weeks * 7), 'active', auth.uid())
  RETURNING id INTO v_season_id;

  -- Preserve the archived record.
  INSERT INTO public.season_records (season_id, snapshot, created_by)
  VALUES (v_season_id, v_snapshot, auth.uid())
  RETURNING id INTO v_record_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'SEASON_ARCHIVED_AND_OPENED', 'season', v_season_id,
    jsonb_build_object('record_id', v_record_id, 'weeks', _weeks, 'start_date', _start_date));

  RETURN jsonb_build_object('season_id', v_season_id, 'record_id', v_record_id);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_completed_season(text, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_completed_season(text, date, integer) TO authenticated, service_role;
