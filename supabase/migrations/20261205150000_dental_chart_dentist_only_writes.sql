-- Dental chart history, part 4 of 4: clients can only read charts directly.
--
-- Run together with parts 2 and 3 and the app changes of step 5. Part 3 must
-- be live first: the part-1 save_tooth_findings is security invoker and
-- needs the write policies and grants removed here.
--
-- After this:
--   - every staff member can still read dental_charts and
--     dental_chart_findings (the "Staff can view ..." policies are kept)
--   - no client can insert, update or delete rows directly, not even a
--     dentist: the grants are revoked, so every change goes through the
--     part-3 functions, which check the date, log corrections and set
--     recorded_by / updated_by themselves (no spoofing)
--   - no hard deletes: the delete policies are dropped (archive instead)
--   - the write policies are dentist-only, as a second lock in case the
--     grants are ever given back

begin;

drop policy "Staff can insert dental charts" on public.dental_charts;
drop policy "Staff can update dental charts" on public.dental_charts;
drop policy "Staff can delete dental charts" on public.dental_charts;
drop policy "Staff can insert dental chart findings" on public.dental_chart_findings;
drop policy "Staff can update dental chart findings" on public.dental_chart_findings;
drop policy "Staff can delete dental chart findings" on public.dental_chart_findings;

create policy "Dentists can insert dental charts"
on public.dental_charts for insert to authenticated with check (public.is_dentist());
create policy "Dentists can update dental charts"
on public.dental_charts for update to authenticated
using (public.is_dentist()) with check (public.is_dentist());

create policy "Dentists can insert dental chart findings"
on public.dental_chart_findings for insert to authenticated with check (public.is_dentist());
create policy "Dentists can update dental chart findings"
on public.dental_chart_findings for update to authenticated
using (public.is_dentist()) with check (public.is_dentist());

revoke insert, update, delete on table public.dental_charts from authenticated;
revoke insert, update, delete on table public.dental_chart_findings from authenticated;

notify pgrst, 'reload schema';

commit;

-- Undo (run by hand; undo part 3 afterwards if the old save function is
-- wanted back, since it needs these grants and policies):
-- begin;
-- grant insert, update, delete on table public.dental_charts to authenticated;
-- grant insert, update, delete on table public.dental_chart_findings to authenticated;
-- drop policy "Dentists can insert dental charts" on public.dental_charts;
-- drop policy "Dentists can update dental charts" on public.dental_charts;
-- drop policy "Dentists can insert dental chart findings" on public.dental_chart_findings;
-- drop policy "Dentists can update dental chart findings" on public.dental_chart_findings;
-- Then re-run the six insert / update / delete "create policy" statements of
-- 20261204120000_dental_charts_per_date.sql (lines 57-63 and 67-73; not
-- the select policies, which are still there) unchanged.
-- notify pgrst, 'reload schema';
-- commit;
