-- 20261105050000_revoke_anon_table_grants.sql says every new table's
-- migration should take away the anon role's table rights, because Supabase
-- gives anon full rights on new tables by default. These four were created
-- after it and never did. RLS already blocks anon (every policy is
-- "to authenticated"), so this is the second lock, on the most sensitive
-- tables: diagnoses, test results, signed consents and treatment billing.
-- treatment_records already had no anon rights in the live database;
-- revoking again is harmless and keeps a fresh database the same.
revoke all on table public.treatment_records from anon;
revoke all on table public.diagnostic_tests from anon;
revoke all on table public.diagnostic_test_results from anon;
revoke all on table public.patient_consents from anon;

-- Undo (run by hand if this migration has to be rolled back). Supabase's
-- default for a new table is all rights for anon:
-- grant all on table public.diagnostic_tests to anon;
-- grant all on table public.diagnostic_test_results to anon;
-- grant all on table public.patient_consents to anon;
-- (treatment_records had no anon rights before this migration; leave it.)
