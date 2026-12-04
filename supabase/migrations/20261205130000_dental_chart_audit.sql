-- Dental chart history, part 2 of 4: an append-only audit log.
--
-- Every insert, update and delete on public.dental_chart_findings, and every
-- new chart or change to a chart's note, archive mark, date or patient on
-- public.dental_charts, adds one row here: who (changed_by), when
-- (changed_at), the row before (old_row) and after (new_row).
--
-- change_kind says what kind of change it was. The chart functions of part 3
-- set it for their own transaction (set_config('dentrack.change_kind', ...,
-- true)); a change made any other way (SQL editor, or the part-1 version of
-- save_tooth_findings while it is still live) is logged as 'direct'.
--   edit          a change to today's chart
--   correction    a dentist's logged correction of a past date (reason required)
--   carry_forward findings copied from the previous chart into a new date
--   archive       a chart archived (reason required)
--   restore       an archived chart restored (reason required)
--   direct        not made through the chart functions
--
-- Nobody can write or change this table through the API: only the trigger
-- function (security definer) inserts into it. Staff can read it.
-- chart_id is ON DELETE RESTRICT: once a chart has an audit row it can no
-- longer be hard-deleted, even from the SQL editor (archive it instead).
--
-- Adds triggers to the live chart tables but changes no existing row.

begin;

create table public.dental_chart_audit (
  id bigint generated always as identity primary key,
  chart_id uuid not null references public.dental_charts(id) on delete restrict,
  table_name text not null check (table_name in ('dental_charts', 'dental_chart_findings')),
  action text not null check (action in ('insert', 'update', 'delete')),
  change_kind text not null check (
    change_kind in ('edit', 'correction', 'carry_forward', 'archive', 'restore', 'direct')
  ),
  reason text check (reason is null or char_length(reason) <= 500),
  old_row jsonb,
  new_row jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create index dental_chart_audit_chart_id_idx on public.dental_chart_audit (chart_id, changed_at);

alter table public.dental_chart_audit enable row level security;

revoke all on table public.dental_chart_audit from anon, authenticated;
grant select on table public.dental_chart_audit to authenticated;

create policy "Staff can view the dental chart audit"
on public.dental_chart_audit for select to authenticated using (public.is_staff());

-- Rows are read as jsonb so one function serves both tables (dental_charts
-- has id, dental_chart_findings has chart_id).
create function public.log_dental_chart_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  insert into public.dental_chart_audit
    (chart_id, table_name, action, change_kind, reason, old_row, new_row, changed_by)
  values (
    (case when tg_table_name = 'dental_charts' then v_row ->> 'id' else v_row ->> 'chart_id' end)::uuid,
    tg_table_name,
    lower(tg_op),
    coalesce(nullif(current_setting('dentrack.change_kind', true), ''), 'direct'),
    nullif(current_setting('dentrack.reason', true), ''),
    v_old,
    v_new,
    auth.uid()
  );
  return null;
end;
$$;

revoke all on function public.log_dental_chart_change() from public, anon, authenticated;

create trigger dental_chart_findings_audit
after insert or update or delete on public.dental_chart_findings
for each row execute function public.log_dental_chart_change();

create trigger dental_charts_audit_insert
after insert on public.dental_charts
for each row execute function public.log_dental_chart_change();

-- Only changes that matter; not the updated_at / updated_by bump every save makes.
create trigger dental_charts_audit_update
after update on public.dental_charts
for each row
when (
  old.notes is distinct from new.notes
  or old.archived_at is distinct from new.archived_at
  or old.chart_date is distinct from new.chart_date
  or old.patient_id is distinct from new.patient_id
)
execute function public.log_dental_chart_change();

notify pgrst, 'reload schema';

commit;

-- Undo (run by hand if this migration has to be rolled back; undo parts 3-4
-- first if they were run). This DELETES THE AUDIT HISTORY: export
-- public.dental_chart_audit first.
-- begin;
-- drop trigger dental_charts_audit_update on public.dental_charts;
-- drop trigger dental_charts_audit_insert on public.dental_charts;
-- drop trigger dental_chart_findings_audit on public.dental_chart_findings;
-- drop function public.log_dental_chart_change();
-- drop table public.dental_chart_audit;
-- notify pgrst, 'reload schema';
-- commit;
