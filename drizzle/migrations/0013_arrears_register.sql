-- ============================================================================
-- Back-port Dabu contribution model (4/4): arrears register + member catch-up.
-- Server-computed reads, no client-side sums.
-- ============================================================================

-- A member's open obligations with the overdue flag (their catch-up view).
CREATE OR REPLACE FUNCTION public.member_catch_up(_member_user_id uuid)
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
  WHERE o.member_user_id = _member_user_id AND o.status = 'open'
  ORDER BY o.due_on, o.id;
END;
$$;

-- Officer arrears register: open obligations past due, grouped by member.
CREATE OR REPLACE FUNCTION public.treasurer_arrears_register()
RETURNS TABLE(member_user_id uuid, full_name text, cycle_id uuid, due_on date, amount_due numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  RETURN QUERY
  SELECT o.member_user_id, mp.full_name, o.cycle_id, o.due_on, o.amount_due
  FROM public.contribution_obligations o
  JOIN public.member_profiles mp ON mp.user_id = o.member_user_id
  WHERE o.status = 'open' AND o.due_on < current_date
  ORDER BY mp.full_name, o.due_on;
END;
$$;

REVOKE ALL ON FUNCTION public.member_catch_up(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.treasurer_arrears_register() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_catch_up(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.treasurer_arrears_register() TO authenticated, service_role;
