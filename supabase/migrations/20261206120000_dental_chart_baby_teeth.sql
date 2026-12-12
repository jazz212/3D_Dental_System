-- The 3D dental chart can now show primary (baby) teeth. Patients 6 and
-- under are charted on the baby teeth; that choice is made in the app
-- (lib/ + app/components/staff/DentalChart3D.js), not here.
--
-- Two changes:
-- (a) dental_chart_findings.tooth_number also accepts the FDI baby-tooth
--     numbers 51-55, 61-65, 71-75, 81-85.
-- (b) save_tooth_findings: when a new chart date copies the newest earlier
--     chart, it copies only the findings of the same tooth set (baby or
--     adult) as the tooth being saved. It also now rejects a null
--     p_tooth_number up front (see the comment at that check). Everything
--     else in the function is unchanged from
--     20261204120000_dental_charts_per_date.sql.
--
-- Additive only: no existing rows are changed or deleted. Every saved
-- finding today is an adult tooth (11-48), so the new check accepts them all.

begin;

-- (a) FDI numbering, permanent teeth 11-48 plus primary (baby) teeth 51-85.
-- Patients 6 and under are charted on the baby teeth (decided in the app,
-- lib/ + DentalChart3D.js). The database still rejects any number that is
-- not a real tooth.
alter table public.dental_chart_findings
  drop constraint dental_chart_findings_tooth_number_check,
  add constraint dental_chart_findings_tooth_number_check check (
    tooth_number in (
      -- permanent (adult) teeth
      11, 12, 13, 14, 15, 16, 17, 18,
      21, 22, 23, 24, 25, 26, 27, 28,
      31, 32, 33, 34, 35, 36, 37, 38,
      41, 42, 43, 44, 45, 46, 47, 48,
      -- primary (baby) teeth
      51, 52, 53, 54, 55,
      61, 62, 63, 64, 65,
      71, 72, 73, 74, 75,
      81, 82, 83, 84, 85
    )
  );

-- (b) Saves one tooth's findings on one chart date and returns the whole chart.
-- SECURITY INVOKER (unlike the public-form functions, which are definer):
-- this is staff-only data, so the caller's own RLS rights are enough and
-- the policies above stay the single gate. The is_staff() check is kept to
-- give a clear error instead of a silent empty result.
create or replace function public.save_tooth_findings(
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

  -- With the same-tooth-set copy rule a null tooth number would copy
  -- nothing and silently create an empty chart for the date.
  if p_tooth_number is null then
    raise exception 'p_tooth_number is required';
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
    -- Only the same tooth set (baby 51-85 or adult 11-48) as the tooth being
    -- saved is copied: a child who turns 7 is charted on the adult teeth,
    -- which are different teeth, so their first adult chart must not carry
    -- the baby-teeth marks. Earlier (baby) charts are never changed.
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
    )
      and (finding.tooth_number >= 51) = (p_tooth_number >= 51);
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

commit;

-- ROLLBACK (run by hand if this migration has to be undone).
--
-- 1. Put back the old save_tooth_findings: re-run the
--    "create function public.save_tooth_findings(...)" block from
--    20261204120000_dental_charts_per_date.sql as "create or replace function",
--    i.e. the function above WITHOUT the line
--      and (finding.tooth_number >= 51) = (p_tooth_number >= 51);
--    (and without the comment above it) and without the p_tooth_number null
--    check, then repeat the revoke / grant lines.
--
-- 2. Put back the adult-only tooth check:
--    WARNING: re-adding this check FAILS while any baby-tooth row
--    (tooth_number 51-85) exists in public.dental_chart_findings. Making it
--    pass means deleting those rows, which loses saved patient chart data:
--    do not do that without the user's explicit OK. Check first with:
--      select count(*) from public.dental_chart_findings where tooth_number >= 51;
--
-- alter table public.dental_chart_findings
--   drop constraint dental_chart_findings_tooth_number_check,
--   add constraint dental_chart_findings_tooth_number_check check (
--     tooth_number in (
--       11, 12, 13, 14, 15, 16, 17, 18,
--       21, 22, 23, 24, 25, 26, 27, 28,
--       31, 32, 33, 34, 35, 36, 37, 38,
--       41, 42, 43, 44, 45, 46, 47, 48
--     )
--   );
