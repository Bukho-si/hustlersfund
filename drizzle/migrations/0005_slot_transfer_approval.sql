-- ============================================================================
-- Task 4 — Slot-transfer dual approval (deeptask.md §3.1)
-- Atomic protected approval: distinct Chairman and Treasurer sign-offs are
-- required before savings equity moves. Pro-rata value is computed server-side.
-- ============================================================================

ALTER TABLE public.slot_transfers
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- First approval (Chairman) records the approver; second distinct approval
-- (Treasurer) completes the transfer atomically.
CREATE OR REPLACE FUNCTION public.approve_slot_transfer(_transfer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer public.slot_transfers%ROWTYPE;
  v_approver uuid := auth.uid();
  v_from_profile public.member_profiles%ROWTYPE;
  v_to_profile public.member_profiles%ROWTYPE;
  v_from_wallet public.member_wallets%ROWTYPE;
  v_pro_rata numeric;
  v_completed boolean := false;
BEGIN
  IF NOT public.is_fund_admin(v_approver) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_transfer FROM public.slot_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Slot transfer not found';
  END IF;
  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'Transfer is not pending';
  END IF;
  IF v_approver IN (v_transfer.from_member_user_id, v_transfer.to_member_user_id) THEN
    RAISE EXCEPTION 'The approver cannot be a party to the transfer';
  END IF;

  IF v_transfer.approved_by_chairman IS NULL THEN
    -- First sign-off.
    UPDATE public.slot_transfers
      SET approved_by_chairman = v_approver, updated_at = now()
      WHERE id = _transfer_id;
    RETURN jsonb_build_object('approved', false, 'step', 'chairman', 'transfer_id', _transfer_id);
  ELSIF v_transfer.approved_by_chairman = v_approver THEN
    RAISE EXCEPTION 'The same official cannot approve twice';
  ELSIF v_transfer.approved_by_treasurer IS NULL THEN
    -- Second (distinct) sign-off → complete the transfer atomically.
    SELECT * INTO v_from_profile FROM public.member_profiles
      WHERE user_id = v_transfer.from_member_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transferring member not found'; END IF;

    SELECT * INTO v_to_profile FROM public.member_profiles
      WHERE user_id = v_transfer.to_member_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Receiving member not found'; END IF;

    IF v_from_profile.membership_slots - v_transfer.slots < 1 THEN
      RAISE EXCEPTION 'The transferring member must retain at least one slot';
    END IF;

    SELECT * INTO v_from_wallet FROM public.member_wallets
      WHERE member_user_id = v_transfer.from_member_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transferring member wallet not found'; END IF;

    v_pro_rata := ROUND(
      (v_from_wallet.contribution_balance / v_from_profile.membership_slots) * v_transfer.slots,
      2
    );

    IF v_from_wallet.contribution_balance < v_pro_rata THEN
      RAISE EXCEPTION 'Insufficient savings to transfer';
    END IF;

    -- Ensure the receiving wallet exists.
    INSERT INTO public.member_wallets (member_user_id, contribution_balance)
      VALUES (v_transfer.to_member_user_id, 0)
      ON CONFLICT (member_user_id) DO NOTHING;

    -- Move equity.
    UPDATE public.member_wallets
      SET contribution_balance = contribution_balance - v_pro_rata, updated_at = now()
      WHERE member_user_id = v_transfer.from_member_user_id;
    UPDATE public.member_wallets
      SET contribution_balance = contribution_balance + v_pro_rata, updated_at = now()
      WHERE member_user_id = v_transfer.to_member_user_id;

    -- Update slot counts (future obligations only).
    UPDATE public.member_profiles
      SET membership_slots = membership_slots - v_transfer.slots, updated_at = now()
      WHERE user_id = v_transfer.from_member_user_id;
    UPDATE public.member_profiles
      SET membership_slots = membership_slots + v_transfer.slots, updated_at = now()
      WHERE user_id = v_transfer.to_member_user_id;

    UPDATE public.slot_transfers
      SET approved_by_treasurer = v_approver,
          pro_rata_value = v_pro_rata,
          status = 'approved',
          approved_at = now(),
          updated_at = now()
      WHERE id = _transfer_id;

    v_completed := true;
  ELSE
    RAISE EXCEPTION 'Transfer already approved';
  END IF;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (
    v_approver,
    'SLOT_TRANSFER_APPROVED',
    'slot_transfer',
    _transfer_id,
    jsonb_build_object(
      'from_member_user_id', v_transfer.from_member_user_id,
      'to_member_user_id', v_transfer.to_member_user_id,
      'slots', v_transfer.slots,
      'pro_rata_value', v_pro_rata,
      'chairman', v_transfer.approved_by_chairman,
      'treasurer', v_approver,
      'completed', v_completed
    )
  );

  RETURN jsonb_build_object(
    'approved', v_completed,
    'step', CASE WHEN v_completed THEN 'treasurer' ELSE 'chairman' END,
    'transfer_id', _transfer_id,
    'pro_rata_value', v_pro_rata
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_slot_transfer(_transfer_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer public.slot_transfers%ROWTYPE;
  v_approver uuid := auth.uid();
BEGIN
  IF NOT public.is_fund_admin(v_approver) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN
    RAISE EXCEPTION 'A reason is required';
  END IF;

  SELECT * INTO v_transfer FROM public.slot_transfers WHERE id = _transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Slot transfer not found'; END IF;
  IF v_transfer.status <> 'pending' THEN RAISE EXCEPTION 'Transfer is not pending'; END IF;

  UPDATE public.slot_transfers
    SET status = 'rejected', rejection_reason = btrim(_reason), updated_at = now()
    WHERE id = _transfer_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (
    v_approver,
    'SLOT_TRANSFER_REJECTED',
    'slot_transfer',
    _transfer_id,
    jsonb_build_object('reason', btrim(_reason), 'from_member_user_id', v_transfer.from_member_user_id, 'to_member_user_id', v_transfer.to_member_user_id)
  );

  RETURN jsonb_build_object('rejected', true, 'transfer_id', _transfer_id);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_slot_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_slot_transfer(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_slot_transfer(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_slot_transfer(uuid, text) TO authenticated, service_role;
