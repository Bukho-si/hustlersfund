-- ============================================================================
-- Future seasons — delivery order #3 (remaining): End Season review/blockers.
-- Closure is blocked until the review is clear; unfinished requirements show
-- a reason and never claim money was paid.
-- ============================================================================

-- Review blockers without closing.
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
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT COUNT(*) INTO v_unverified FROM public.payments WHERE status IN ('submitted', 'pending_verification');
  SELECT COUNT(*) INTO v_open_obligations FROM public.contribution_obligations WHERE status = 'open';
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

-- Close enforces the review. It preserves a season-only annual record and locks
-- contributions; it does not claim money was paid.
CREATE OR REPLACE FUNCTION public.close_season(_season_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_season public.seasons%ROWTYPE;
  v_review jsonb;
  v_reasons text := '';
  v_snapshot jsonb;
  v_record_id uuid;
  b jsonb;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = _season_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season not found'; END IF;
  IF v_season.status = 'closed' THEN RAISE EXCEPTION 'Season already closed'; END IF;

  v_review := public.close_season_review(_season_id);
  IF (v_review->>'blocked')::boolean THEN
    FOR b IN SELECT jsonb_array_elements(v_review->'blockers') LOOP
      v_reasons := v_reasons || (b->>'reason') || ' (' || (b->>'count') || '); ';
    END LOOP;
    RAISE EXCEPTION 'Season closure blocked: %', v_reasons;
  END IF;

  -- Freeze contributions for the closed season.
  UPDATE public.contribution_settings SET catch_up_freeze = true WHERE id IS NOT NULL;
  UPDATE public.contribution_cycles SET is_closed = true WHERE season_id = _season_id AND is_closed = false;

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
        'loans_outstanding', COALESCE((SELECT SUM(outstanding_balance) FROM public.loans l WHERE l.member_user_id = mp.user_id AND l.status IN ('approved', 'disbursed')), 0),
        'profit_share_eligible', mp.profit_share_eligible,
        'slots', mp.membership_slots
      ) ORDER BY mp.full_name), '[]'::jsonb)
      FROM public.member_profiles mp
      LEFT JOIN public.member_wallets mw ON mw.member_user_id = mp.user_id
      WHERE mp.status = 'active'
    ),
    'note', 'Season-only record. Closing does not assert that any payout was made.'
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

REVOKE ALL ON FUNCTION public.close_season_review(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_season(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_season_review(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_season(uuid) TO authenticated, service_role;
