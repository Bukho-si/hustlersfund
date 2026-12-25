-- Seasons were readable by every signed-in account (USING true), including
-- sign-ups not yet approved as members. Limit reads to approved members and admins.
DROP POLICY IF EXISTS "Members view seasons" ON public.seasons;
DROP POLICY IF EXISTS "Admins view seasons" ON public.seasons;
DROP POLICY IF EXISTS "Approved members and admins view seasons" ON public.seasons;

CREATE POLICY "Approved members and admins view seasons" ON public.seasons
  FOR SELECT TO authenticated
  USING (
    (SELECT public.has_any_admin_role((SELECT auth.uid())))
    OR EXISTS (
      SELECT 1 FROM public.member_profiles mp
      WHERE mp.user_id = (SELECT auth.uid())
        AND mp.status <> 'pending'
    )
  );