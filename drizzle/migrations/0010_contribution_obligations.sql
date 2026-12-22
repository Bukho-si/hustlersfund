-- ============================================================================
-- Back-port Dabu contribution model (1/4): obligations + advance credit.
-- Per-member per-cycle obligations, auto-created when a cycle opens; advance
-- credit (2020-equivalent) is drawn down against the new obligation.
-- ============================================================================

ALTER TABLE public.member_wallets
  ADD COLUMN IF NOT EXISTS advance_credit numeric NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.contribution_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES public.contribution_cycles(id) ON DELETE CASCADE,
  member_user_id uuid NOT NULL,
  amount_due numeric NOT NULL DEFAULT 0,
  due_on date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'waived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_obligations_member ON public.contribution_obligations(member_user_id, status, due_on);
CREATE INDEX IF NOT EXISTS idx_obligations_cycle ON public.contribution_obligations(cycle_id);

ALTER TABLE public.contribution_obligations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members view own obligations" ON public.contribution_obligations;
CREATE POLICY "Members view own obligations" ON public.contribution_obligations FOR SELECT TO authenticated
  USING (member_user_id = auth.uid());

DROP POLICY IF EXISTS "Admins view all obligations" ON public.contribution_obligations;
CREATE POLICY "Admins view all obligations" ON public.contribution_obligations FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

-- When a cycle is inserted, raise obligations for every active member and draw
-- down any advance credit against the new obligation (full -> paid, partial ->
-- reduces amount_due).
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
  SELECT COALESCE(weekly_subscription_amount, 0) INTO v_sub
    FROM public.contribution_settings ORDER BY created_at LIMIT 1;
  IF v_sub <= 0 THEN
    v_sub := 1;
  END IF;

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

    INSERT INTO public.contribution_obligations (cycle_id, member_user_id, amount_due, due_on, status)
    VALUES (
      NEW.id,
      v_member.user_id,
      v_obligation - v_draw,
      NEW.deadline::date,
      CASE WHEN v_draw >= v_obligation THEN 'paid' ELSE 'open' END
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_create_obligations_on_cycle ON public.contribution_cycles;
CREATE TRIGGER trg_create_obligations_on_cycle
  AFTER INSERT ON public.contribution_cycles
  FOR EACH ROW EXECUTE FUNCTION public.create_obligations_on_cycle();
