-- The 3D dental chart showed findings (caries / restoration per G.V. Black
-- class) but saved nothing. A chart is now stored per patient per date: each
-- visit date gets its own chart, so the dentist can see how a tooth changed.
-- When a new date is first saved it starts as a copy of the patient's
-- previous chart, so staff only mark what changed. Additive only; the old
-- public.tooth_records table is not touched.

-- One row per patient per chart date.
create table public.dental_charts (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT: a patient with a saved chart is archived, never deleted.
  patient_id uuid not null references public.patients(id) on delete restrict,
  chart_date date not null,
  recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Also gives the (patient_id, chart_date) index the "newest earlier chart" lookup needs.
  unique (patient_id, chart_date)
);

-- One row per finding on a tooth. Value sets mirror lib/cavityClasses.js
-- (CLASS_OPTIONS and CONDITIONS); the database enforces them as well so a
-- bug in the app cannot store a tooth or class that does not exist.
create table public.dental_chart_findings (
  id uuid primary key default gen_random_uuid(),
  chart_id uuid not null references public.dental_charts(id) on delete cascade,
  -- FDI numbering, permanent teeth only.
  tooth_number smallint not null check (
    tooth_number in (
      11, 12, 13, 14, 15, 16, 17, 18,
      21, 22, 23, 24, 25, 26, 27, 28,
      31, 32, 33, 34, 35, 36, 37, 38,
      41, 42, 43, 44, 45, 46, 47, 48
    )
  ),
  class_id text not null check (
    class_id in (
      'class-1',
      'class-2-mesial', 'class-2-distal', 'class-2-mesial-distal',
      'class-3-mesial', 'class-3-distal', 'class-3-mesial-distal',
      'class-4-mesial', 'class-4-distal', 'class-4-mesial-distal',
      'class-5-facial', 'class-5-lingual'
    )
  ),
  condition_id text not null check (condition_id in ('caries', 'restoration')),
  unique (chart_id, tooth_number, class_id, condition_id)
);

create index dental_chart_findings_chart_id_idx on public.dental_chart_findings (chart_id);

alter table public.dental_charts enable row level security;
alter table public.dental_chart_findings enable row level security;

-- Same rule as the other patient tables: signed-in staff only.
create policy "Staff can view dental charts"
on public.dental_charts for select to authenticated using (public.is_staff());
create policy "Staff can insert dental charts"
on public.dental_charts for insert to authenticated with check (public.is_staff());
create policy "Staff can update dental charts"
on public.dental_charts for update to authenticated
using (public.is_staff()) with check (public.is_staff());
create policy "Staff can delete dental charts"
on public.dental_charts for delete to authenticated using (public.is_staff());

create policy "Staff can view dental chart findings"
on public.dental_chart_findings for select to authenticated using (public.is_staff());
create policy "Staff can insert dental chart findings"
on public.dental_chart_findings for insert to authenticated with check (public.is_staff());
create policy "Staff can update dental chart findings"
on public.dental_chart_findings for update to authenticated
using (public.is_staff()) with check (public.is_staff());
create policy "Staff can delete dental chart findings"
on public.dental_chart_findings for delete to authenticated using (public.is_staff());

-- Supabase gives anon full rights on new tables; RLS already blocks anon,
-- this is the second lock (see 20261123130000_revoke_anon_on_clinical_tables.sql).
revoke all on table public.dental_charts from anon;
revoke all on table public.dental_chart_findings from anon;

-- Saves one tooth's findings on one chart date and returns the whole chart.
-- SECURITY INVOKER (unlike the public-form functions, which are definer):
-- this is staff-only data, so the caller's own RLS rights are enough and
-- the policies above stay the single gate. The is_staff() check is kept to
-- give a clear error instead of a silent empty result.
create function public.save_tooth_findings(
  p_patient_id uuid,
  p_chart_date date,
  p_tooth_number smallint,
  p_findings jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_chart_id uuid;
  v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
begin
  if not public.is_staff() then
    raise exception 'Only clinic staff can save chart findings';
  end if;

  if p_chart_date is null or p_chart_date > v_clinic_today then
    raise exception 'A chart cannot be dated in the future';
  end if;

  if p_findings is null or jsonb_typeof(p_findings) <> 'array' then
    raise exception 'p_findings must be a JSON array';
  end if;

  -- (1) Create the chart for this date if it is new. ON CONFLICT keeps two
  -- simultaneous first saves from failing on the unique key.
  insert into public.dental_charts (patient_id, chart_date)
  values (p_patient_id, p_chart_date)
  on conflict (patient_id, chart_date) do nothing
  returning id into v_chart_id;

  if v_chart_id is not null then
    -- New chart: start from the patient's newest earlier chart (if any).
    -- An earlier chart that is empty is still the newest one, so it copies nothing.
    insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
    select v_chart_id, finding.tooth_number, finding.class_id, finding.condition_id
    from public.dental_chart_findings as finding
    where finding.chart_id = (
      select earlier_chart.id
      from public.dental_charts as earlier_chart
      where earlier_chart.patient_id = p_patient_id
        and earlier_chart.chart_date < p_chart_date
      order by earlier_chart.chart_date desc
      limit 1
    );
  else
    select existing_chart.id into v_chart_id
    from public.dental_charts as existing_chart
    where existing_chart.patient_id = p_patient_id
      and existing_chart.chart_date = p_chart_date;
  end if;

  -- (2) Replace this tooth's findings with the ones sent.
  delete from public.dental_chart_findings
  where chart_id = v_chart_id and tooth_number = p_tooth_number;

  -- (3) The table's check constraints reject bad tooth / class / condition values.
  insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
  select v_chart_id, p_tooth_number, sent.class_id, sent.condition_id
  from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text);

  -- (4)
  update public.dental_charts set updated_at = now() where id = v_chart_id;

  -- (5) The whole chart for this date.
  return jsonb_build_object(
    'chart_date', to_char(p_chart_date, 'YYYY-MM-DD'),
    'findings', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', finding.id,
            'tooth_number', finding.tooth_number,
            'class_id', finding.class_id,
            'condition_id', finding.condition_id
          )
          order by finding.tooth_number, finding.class_id, finding.condition_id
        )
        from public.dental_chart_findings as finding
        where finding.chart_id = v_chart_id
      ),
      '[]'::jsonb
    )
  );
end;
$$;

revoke execute on function public.save_tooth_findings(uuid, date, smallint, jsonb) from public, anon;
grant execute on function public.save_tooth_findings(uuid, date, smallint, jsonb) to authenticated;

-- Undo (run by hand if this migration has to be rolled back; saved charts are lost):
-- drop function public.save_tooth_findings(uuid, date, smallint, jsonb);
-- drop table public.dental_chart_findings;
-- drop table public.dental_charts;
