DO $migration$
DECLARE
  v_definition text;
BEGIN
  v_definition := pg_get_functiondef('public.get_personal_loan_interest_schedule(uuid)'::regprocedure);
  v_definition := replace(
    v_definition,
    'OR (v_loan.outstanding_balance + v_total_repaid > v_loan.amount * 1.5 + 0.01)',
    'OR (v_loan.outstanding_balance > v_loan.amount * 1.5 + 0.01)'
  );
  IF v_definition NOT LIKE '%OR (v_loan.outstanding_balance > v_loan.amount * 1.5 + 0.01)%' THEN
    RAISE EXCEPTION 'Could not update the personal loan cap review condition';
  END IF;
  EXECUTE v_definition;
END;
$migration$;