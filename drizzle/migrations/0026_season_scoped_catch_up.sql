-- ============================================================================
-- Future seasons — submit-payment support: season-scoped member catch-up.
-- ============================================================================

DROP FUNCTION IF EXISTS public.member_catch_up(uuid);

CREATE OR REPLACE FUNCTION public.member_catch_up(_member_user_id uuid, _season_id uuid DEFAULT NULL)
RETURNS TABLE(cycle_id uuid, week_start_date date, due_on date, amount_due numeric, is_overdue boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF auth.uid() <> _member_user_id AND NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT o.cycle_id, c.week_start_date::date, o.due_on, o.amount_due, (o.due_on < current_date)
  FROM public.contribution_obligations o
  JOIN public.contribution_cycles c ON c.id = o.cycle_id
  WHERE o.member_user_id = _member_user_id
    AND o.status = 'open'
    AND (_season_id IS NULL OR o.season_id = _season_id)
  ORDER BY o.due_on, o.id;
END;
$$;

REVOKE ALL ON FUNCTION public.member_catch_up(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_catch_up(uuid, uuid) TO authenticated, service_role;
