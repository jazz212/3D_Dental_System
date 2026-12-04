-- Dental chart history, part 1 of 4: new columns, new findings, is_dentist().
--
-- Adds to the 3D chart (20261204120000_dental_charts_per_date.sql):
--   - one note per visit (dental_charts.notes, 2000 characters at most)
--   - who changed a chart last (updated_by)
--   - soft delete (archived_at, archived_by) instead of hard deletes
--   - two whole-tooth / crown findings: "extracted" (class "whole-tooth") and
--     "planned_extraction" (class "crown"), each allowed only with its own class
--   - public.is_dentist(), for the dentist-only rules in the later parts
--
-- Additive only: nothing is dropped except two check constraints, which are
-- re-added wider in the same statement. Every existing finding (caries or
-- restoration on a cavity class) passes the new checks. Nothing reads or
-- writes the new columns until the later parts; until then the app works as
-- before. The archived chart keeps its (patient_id, chart_date) key: a date
-- whose chart is archived has to be restored, it cannot get a second chart.

begin;

alter table public.dental_charts
  add column notes text,
  add column updated_by uuid references auth.users(id) on delete set null,
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id) on delete set null,
  add constraint dental_charts_notes_length
    check (notes is null or char_length(notes) <= 2000),
  add constraint dental_charts_archived_by_needs_archived_at
    check (archived_by is null or archived_at is not null);

alter table public.dental_chart_findings
  drop constraint dental_chart_findings_class_id_check,
  add constraint dental_chart_findings_class_id_check check (
    class_id in (
      'class-1',
      'class-2-mesial', 'class-2-distal', 'class-2-mesial-distal',
      'class-3-mesial', 'class-3-distal', 'class-3-mesial-distal',
      'class-4-mesial', 'class-4-distal', 'class-4-mesial-distal',
      'class-5-facial', 'class-5-lingual',
      'whole-tooth', 'crown'
    )
  ),
  drop constraint dental_chart_findings_condition_id_check,
  add constraint dental_chart_findings_condition_id_check check (
    condition_id in ('caries', 'restoration', 'extracted', 'planned_extraction')
  ),
  -- Extracted marks the whole tooth, planned extraction the crown, and caries
  -- or restoration only the cavity classes.
  add constraint dental_chart_findings_class_fits_condition check (
    case condition_id
      when 'extracted' then class_id = 'whole-tooth'
      when 'planned_extraction' then class_id = 'crown'
      else class_id not in ('whole-tooth', 'crown')
    end
  );

-- True only for a staff member whose staff_profiles.role is 'dentist'. A
-- staff member without a profile row is not a dentist. Profiles can only be
-- changed by an admin (20261105020000_staff_profiles.sql), so nobody can make
-- themselves a dentist. Security definer so it can read every profile, like
-- public.is_staff().
create function public.is_dentist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff as s
    join public.staff_profiles as p on p.user_id = s.user_id
    where s.user_id = auth.uid()
      and p.role = 'dentist'
  );
$$;

revoke execute on function public.is_dentist() from public, anon;
grant execute on function public.is_dentist() to authenticated;

notify pgrst, 'reload schema';

commit;

-- Undo (run by hand if this migration has to be rolled back; undo parts 2-4
-- first if they were run). Restoring the old checks fails while any
-- "extracted" or "planned_extraction" finding exists, so none is lost
-- silently. Dropping the columns deletes every note and archive mark.
-- begin;
-- drop function public.is_dentist();
-- alter table public.dental_chart_findings
--   drop constraint dental_chart_findings_class_fits_condition,
--   drop constraint dental_chart_findings_condition_id_check,
--   add constraint dental_chart_findings_condition_id_check
--     check (condition_id in ('caries', 'restoration')),
--   drop constraint dental_chart_findings_class_id_check,
--   add constraint dental_chart_findings_class_id_check check (
--     class_id in (
--       'class-1',
--       'class-2-mesial', 'class-2-distal', 'class-2-mesial-distal',
--       'class-3-mesial', 'class-3-distal', 'class-3-mesial-distal',
--       'class-4-mesial', 'class-4-distal', 'class-4-mesial-distal',
--       'class-5-facial', 'class-5-lingual'
--     )
--   );
-- alter table public.dental_charts
--   drop constraint dental_charts_archived_by_needs_archived_at,
--   drop constraint dental_charts_notes_length,
--   drop column archived_by,
--   drop column archived_at,
--   drop column updated_by,
--   drop column notes;
-- notify pgrst, 'reload schema';
-- commit;
