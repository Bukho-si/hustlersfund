-- ============================================================================
-- Task 5 — Persisted exit sign-off (deeptask.md §3.2)
-- Immutable snapshot, reference-numbered statement, supersede-not-overwrite.
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.exit_settlement_ref_seq;

CREATE TABLE IF NOT EXISTS public.exit_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_user_id uuid NOT NULL,
  reference text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1,
  supersedes_id uuid REFERENCES public.exit_settlements(id),
  snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed', 'superseded')),
  member_acknowledged_at timestamptz,
  member_acknowledged_by uuid,
  official_acknowledged_at timestamptz,
  official_acknowledged_by uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exit_settlements_member ON public.exit_settlements(member_user_id);
CREATE INDEX IF NOT EXISTS idx_exit_settlements_status ON public.exit_settlements(status);

ALTER TABLE public.exit_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view exit settlements" ON public.exit_settlements;
CREATE POLICY "Admins view exit settlements" ON public.exit_settlements FOR SELECT TO authenticated
  USING (public.is_fund_admin(auth.uid()));

DROP POLICY IF EXISTS "Members view own exit settlements" ON public.exit_settlements;
CREATE POLICY "Members view own exit settlements" ON public.exit_settlements FOR SELECT TO authenticated
  USING (member_user_id = auth.uid());

-- Immutable point-in-time snapshot.
CREATE OR REPLACE FUNCTION public.compute_exit_snapshot(_member_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_savings numeric := 0;
  v_joining numeric := 0;
  v_loan_outstanding numeric := 0;
  v_penalties numeric := 0;
  v_offsets numeric := 0;
BEGIN
  SELECT COALESCE(contribution_balance, 0), COALESCE(joining_fee_balance, 0)
    INTO v_savings, v_joining
    FROM public.member_wallets WHERE member_user_id = _member_user_id;

  SELECT COALESCE(SUM(outstanding_balance), 0) INTO v_loan_outstanding
    FROM public.loans WHERE member_user_id = _member_user_id AND status IN ('approved', 'disbursed');

  SELECT COALESCE(SUM(amount), 0) INTO v_penalties
    FROM public.loan_penalties WHERE member_user_id = _member_user_id AND waived_at IS NULL;

  SELECT COALESCE(SUM(r.amount), 0) INTO v_offsets
    FROM public.loan_repayments r
    JOIN public.loans l ON l.id = r.loan_id
    WHERE l.member_user_id = _member_user_id AND r.source = 'savings_offset';

  RETURN jsonb_build_object(
    'member_user_id', _member_user_id,
    'contributions', ROUND(v_savings, 2),
    'joining_fee', ROUND(v_joining, 2),
    'loan_outstanding', ROUND(v_loan_outstanding, 2),
    'penalties', ROUND(v_penalties, 2),
    'savings_offsets', ROUND(v_offsets, 2),
    'net_position', ROUND(v_savings + v_joining - v_loan_outstanding - v_penalties, 2),
    'captured_at', now()
  );
END;
$$;

-- Persist a new draft settlement with a reference number.
CREATE OR REPLACE FUNCTION public.create_exit_settlement(_member_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_ref text;
  v_id uuid;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  v_ref := 'EXIT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.exit_settlement_ref_seq')::text, 4, '0');

  INSERT INTO public.exit_settlements (member_user_id, reference, snapshot, created_by)
  VALUES (_member_user_id, v_ref, public.compute_exit_snapshot(_member_user_id), auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'EXIT_SETTLEMENT_CREATED', 'exit_settlement', v_id,
    jsonb_build_object('reference', v_ref, 'member_user_id', _member_user_id));

  RETURN jsonb_build_object('id', v_id, 'reference', v_ref);
END;
$$;

-- Member or official acknowledges; when both have signed, the record is locked.
CREATE OR REPLACE FUNCTION public.acknowledge_exit_settlement(_settlement_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v public.exit_settlements%ROWTYPE;
  v_uid uuid := auth.uid();
  v_signed boolean;
BEGIN
  SELECT * INTO v FROM public.exit_settlements WHERE id = _settlement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Settlement not found'; END IF;
  IF v.status = 'superseded' THEN RAISE EXCEPTION 'Settlement has been superseded'; END IF;
  IF v.status = 'signed' THEN RAISE EXCEPTION 'Settlement is already signed and locked'; END IF;

  IF v.member_user_id = v_uid THEN
    UPDATE public.exit_settlements
      SET member_acknowledged_at = now(), member_acknowledged_by = v_uid, updated_at = now()
      WHERE id = _settlement_id;
  ELSIF public.is_fund_admin(v_uid) THEN
    UPDATE public.exit_settlements
      SET official_acknowledged_at = now(), official_acknowledged_by = v_uid, updated_at = now()
      WHERE id = _settlement_id;
  ELSE
    RAISE EXCEPTION 'Not authorised to sign';
  END IF;

  SELECT (member_acknowledged_at IS NOT NULL AND official_acknowledged_at IS NOT NULL)
    INTO v_signed FROM public.exit_settlements WHERE id = _settlement_id;

  IF v_signed THEN
    UPDATE public.exit_settlements SET status = 'signed', updated_at = now() WHERE id = _settlement_id;
  END IF;

  RETURN jsonb_build_object('settlement_id', _settlement_id, 'signed', v_signed);
END;
$$;

-- Corrections create a superseding version; the signed record is never overwritten.
CREATE OR REPLACE FUNCTION public.supersede_exit_settlement(_settlement_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_old public.exit_settlements%ROWTYPE;
  v_new_id uuid;
  v_new_ref text;
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT * INTO v_old FROM public.exit_settlements WHERE id = _settlement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Settlement not found'; END IF;
  IF v_old.status = 'superseded' THEN RAISE EXCEPTION 'Settlement already superseded'; END IF;

  UPDATE public.exit_settlements SET status = 'superseded', updated_at = now() WHERE id = _settlement_id;

  v_new_ref := 'EXIT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.exit_settlement_ref_seq')::text, 4, '0');

  INSERT INTO public.exit_settlements (member_user_id, reference, version, supersedes_id, snapshot, created_by)
  VALUES (v_old.member_user_id, v_new_ref, v_old.version + 1, v_old.id, public.compute_exit_snapshot(v_old.member_user_id), auth.uid())
  RETURNING id INTO v_new_id;

  INSERT INTO public.audit_log (actor_user_id, action, entity_type, entity_id, metadata_json)
  VALUES (auth.uid(), 'EXIT_SETTLEMENT_SUPERSEDED', 'exit_settlement', v_new_id,
    jsonb_build_object('supersedes', _settlement_id, 'reason', btrim(_reason)));

  RETURN jsonb_build_object('id', v_new_id, 'reference', v_new_ref, 'supersedes', _settlement_id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_exit_settlement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.acknowledge_exit_settlement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.supersede_exit_settlement(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_exit_settlement(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.acknowledge_exit_settlement(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.supersede_exit_settlement(uuid, text) TO authenticated, service_role;
