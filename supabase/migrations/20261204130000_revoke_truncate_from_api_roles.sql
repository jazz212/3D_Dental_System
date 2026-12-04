-- Takes the TRUNCATE right away from the signed-in (authenticated) and
-- signed-out (anon) roles on every public table.
--
-- Why: TRUNCATE ignores row-level security. Every table here is protected
-- by "is_staff()" policies, but a role that holds TRUNCATE could empty a
-- table (patients, appointments, treatment records...) without any policy
-- being checked. Supabase grants it to authenticated on new tables by
-- default. The app never truncates anything (staff delete single rows,
-- which RLS checks), and the Data API has no way to send TRUNCATE today,
-- so this is a second lock, like 20261105050000_revoke_anon_table_grants.
--
-- Checked on 2026-12-04: authenticated held TRUNCATE on 17 of the 19
-- public tables, anon on none. service_role and the table owner keep it,
-- so migrations and the Supabase dashboard are unaffected.
--
-- Tables created later still get TRUNCATE for authenticated by Supabase's
-- defaults; revoke it in that table's migration too.

begin;

revoke truncate on all tables in schema public from anon, authenticated;

commit;

-- Undo (run by hand if this migration has to be rolled back). Gives
-- authenticated back Supabase's default TRUNCATE right (anon had none):
-- grant truncate on all tables in schema public to authenticated;
