-- ============================================================================
-- Back-port Dabu register: member × cycle status grid.
-- paid / default / not_due / not_joined (✅ / ❌ / — / 🅾️).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.member_register()
RETURNS TABLE(member_user_id uuid, full_name text, cycle_id uuid, week_start_date date, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_fund_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  RETURN QUERY
  SELECT m.user_id, m.full_name, c.id, c.week_start_date::date,
    CASE
      WHEN o.id IS NULL THEN 'not_joined'
      WHEN o.status = 'paid' THEN 'paid'
      WHEN o.due_on < current_date THEN 'default'
      ELSE 'not_due'
    END AS status
  FROM public.member_profiles m
  CROSS JOIN public.contribution_cycles c
  LEFT JOIN public.contribution_obligations o ON o.member_user_id = m.user_id AND o.cycle_id = c.id
  WHERE m.status = 'active'
  ORDER BY m.full_name, c.week_start_date;
END;
$$;

REVOKE ALL ON FUNCTION public.member_register() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_register() TO authenticated, service_role;
