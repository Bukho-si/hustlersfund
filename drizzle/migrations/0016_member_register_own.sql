-- ============================================================================
-- Member's own register view (paid / default / not_due / not_joined).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.member_register_own()
RETURNS TABLE(cycle_id uuid, week_start_date date, due_on date, amount_due numeric, status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  SELECT c.id, c.week_start_date::date, o.due_on, COALESCE(o.amount_due, 0),
    CASE
      WHEN o.id IS NULL THEN 'not_joined'
      WHEN o.status = 'paid' THEN 'paid'
      WHEN o.due_on < current_date THEN 'default'
      ELSE 'not_due'
    END AS status
  FROM public.contribution_cycles c
  LEFT JOIN public.contribution_obligations o ON o.member_user_id = auth.uid() AND o.cycle_id = c.id
  ORDER BY c.week_start_date;
END;
$$;

REVOKE ALL ON FUNCTION public.member_register_own() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_register_own() TO authenticated, service_role;
