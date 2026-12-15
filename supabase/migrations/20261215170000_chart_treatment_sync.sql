-- 3D chart -> treatment records (phase 1 of the chart / treatment sync).
--
-- When a save on the 3D chart adds "work done" to a tooth, a treatment record
-- is created for it: the chart's date, the tooth, the procedure and the
-- dentist who saved it, with the price pending (total 0) for staff to fill
-- in. Work done = restoration and extracted. caries and planned_extraction
-- are findings / plans and never create a record.
--
-- The link: treatment_records.chart_id + chart_tooth_number +
-- chart_condition_id, "this chart, this tooth, this kind of work". Not a
-- dental_chart_findings id: save_tooth_findings replaces a tooth's rows on
-- every save (new ids each time), and one filling is often several rows
-- (class 1 plus class 2). A unique index allows one record per link, so a
-- save can't make a duplicate. Older records have no link and are never
-- touched.
--
-- Only what a save changes counts (old vs new findings of that tooth on
-- that chart). A new date's chart starts as a copy of the previous one;
-- copied marks were done earlier, so they create nothing.
--
-- Money is never changed here. When a work mark is removed:
--   - linked record with a payment: kept as it is, and reported (kept_paid)
--   - no payment, and the same save adds the other kind of work (a filling
--     changed to an extraction): the record follows the mark (procedure)
--   - no payment otherwise: removed (the chart asks before saving)
--
-- All of it runs inside save_tooth_findings, in the same transaction as the
-- chart change and its audit log row. Everything else in save_tooth_findings
-- is unchanged (live definition, last set in
-- 20261213120000_dental_chart_corrections.sql); it now also returns
-- treatment_sync: { created, updated, removed, kept_paid }.

begin;

alter table public.treatment_records
  add column chart_id uuid references public.dental_charts (id) on delete set null,
  add column chart_tooth_number smallint,
  add column chart_condition_id text;

alter table public.treatment_records
  add constraint treatment_records_chart_link_check check (
    (chart_tooth_number is null) = (chart_condition_id is null)
    and (chart_id is null or chart_tooth_number is not null)
    and (chart_condition_id is null or chart_condition_id in ('restoration', 'extracted'))
  );

create unique index treatment_records_chart_link_key
  on public.treatment_records (chart_id, chart_tooth_number, chart_condition_id)
  where chart_id is not null;

-- The clinic's dentists, the same names as DENTISTS in lib/dentists.js
-- (lib/chartTreatmentSync.test.mjs checks the two match).
create or replace function public.clinic_dentist_names()
returns text[]
language sql
immutable
set search_path to ''
as $function$
  select array['Dr. Feliza Joy C. Taroy', 'Dr. Justin Louis F. Valerio'];
$function$;

-- The procedure a work-done mark records, the same labels as the chart
-- mappings in lib/procedures.js (checked by the same test).
create or replace function public.chart_condition_procedure(p_condition_id text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case p_condition_id
    when 'restoration' then 'Filling (Pasta)'
    when 'extracted' then 'Tooth Extraction'
  end;
$function$;

-- The signed-in dentist's name as it is on the dentist list: their profile
-- name if it is on the list, else the one list name whose surname is in the
-- profile name ("Dr. Valerio" -> "Dr. Justin Louis F. Valerio"). Null for
-- someone who isn't a dentist, or when no single name matches; staff pick
-- the dentist then.
create or replace function public.current_dentist_name()
returns text
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_profile_name text;
  v_match text;
  v_matches integer;
begin
  select btrim(profile.full_name) into v_profile_name
    from public.staff_profiles as profile
   where profile.user_id = auth.uid() and profile.role = 'dentist';
  if v_profile_name is null or v_profile_name = '' then
    return null;
  end if;
  if v_profile_name = any(public.clinic_dentist_names()) then
    return v_profile_name;
  end if;

  select count(*), min(listed.name) into v_matches, v_match
    from unnest(public.clinic_dentist_names()) as listed(name)
   where v_profile_name ~* ('\m' || regexp_replace(listed.name, '^.*\s', '') || '\M');
  return case when v_matches = 1 then v_match end;
end;
$function$;

-- Brings one tooth's linked treatment records in line with a save on chart
-- p_chart_id (p_old / p_new: the tooth's findings before and after, as
-- save_tooth_findings builds them). Called only by save_tooth_findings.
create or replace function public.sync_chart_treatment_records(
  p_chart_id uuid,
  p_tooth_number smallint,
  p_old jsonb,
  p_new jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_chart public.dental_charts;
  v_old_work text[];
  v_new_work text[];
  v_added text[];
  v_removed text[];
  v_condition text;
  v_record public.treatment_records;
  v_created jsonb := '[]'::jsonb;
  v_updated jsonb := '[]'::jsonb;
  v_removed_records jsonb := '[]'::jsonb;
  v_kept_paid jsonb := '[]'::jsonb;
begin
  select * into v_chart from public.dental_charts where id = p_chart_id;

  v_old_work := array(
    select distinct finding->>'condition_id' from jsonb_array_elements(p_old) as finding
     where finding->>'condition_id' in ('restoration', 'extracted') order by 1);
  v_new_work := array(
    select distinct finding->>'condition_id' from jsonb_array_elements(p_new) as finding
     where finding->>'condition_id' in ('restoration', 'extracted') order by 1);
  v_added := array(select work from unnest(v_new_work) as work where not work = any(v_old_work) order by 1);
  v_removed := array(select work from unnest(v_old_work) as work where not work = any(v_new_work) order by 1);

  foreach v_condition in array v_removed loop
    select * into v_record
      from public.treatment_records
     where chart_id = p_chart_id and chart_tooth_number = p_tooth_number and chart_condition_id = v_condition
       for update;
    continue when not found;

    if v_record.amount_paid > 0 then
      v_kept_paid := v_kept_paid || jsonb_build_object(
        'id', v_record.id, 'procedure', v_record.procedure, 'tooth_number', p_tooth_number);
    elsif cardinality(v_added) > 0
          and not exists (
            select 1 from public.treatment_records
             where chart_id = p_chart_id and chart_tooth_number = p_tooth_number
               and chart_condition_id = v_added[1]) then
      update public.treatment_records
         set procedure = public.chart_condition_procedure(v_added[1]),
             tooth_numbers = array[p_tooth_number],
             chart_condition_id = v_added[1]
       where id = v_record.id;
      v_updated := v_updated || jsonb_build_object(
        'id', v_record.id, 'procedure', public.chart_condition_procedure(v_added[1]), 'tooth_number', p_tooth_number);
      v_added := v_added[2:];
    else
      delete from public.treatment_records where id = v_record.id;
      v_removed_records := v_removed_records || jsonb_build_object(
        'procedure', v_record.procedure, 'tooth_number', p_tooth_number);
    end if;
  end loop;

  foreach v_condition in array v_added loop
    -- Already linked (a paid record kept when its mark was removed, now
    -- marked again): no second record.
    continue when exists (
      select 1 from public.treatment_records
       where chart_id = p_chart_id and chart_tooth_number = p_tooth_number
         and chart_condition_id = v_condition);

    insert into public.treatment_records (
      patient_id, procedure_date, procedure, tooth_numbers, dentist,
      total_amount, amount_paid, chart_id, chart_tooth_number, chart_condition_id
    )
    values (
      v_chart.patient_id, v_chart.chart_date, public.chart_condition_procedure(v_condition),
      array[p_tooth_number], public.current_dentist_name(),
      0, 0, p_chart_id, p_tooth_number, v_condition
    )
    returning * into v_record;
    v_created := v_created || jsonb_build_object(
      'id', v_record.id, 'procedure', v_record.procedure, 'tooth_number', p_tooth_number);
  end loop;

  return jsonb_build_object(
    'created', v_created,
    'updated', v_updated,
    'removed', v_removed_records,
    'kept_paid', v_kept_paid
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_tooth_findings(p_patient_id uuid, p_chart_date date, p_tooth_number smallint, p_findings jsonb, p_correction_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_reason text := nullif(btrim(p_correction_reason), '');
  v_chart_id uuid;
  v_old_findings jsonb;
  v_new_findings jsonb;
  v_treatment_sync jsonb;
begin
  -- With the same-tooth-set copy rule a null tooth number would copy
  -- nothing and silently create an empty chart for the date.
  if p_tooth_number is null then
    raise exception 'p_tooth_number is required';
  end if;

  -- This list mirrors the dental_chart_findings_tooth_number_check
  -- constraint (20261206120000_dental_chart_baby_teeth.sql); keep the two
  -- in step. The constraint alone is not enough: with an empty p_findings
  -- array nothing is inserted, so a number like 99 would pass and create
  -- a chart for the date.
  if p_tooth_number not in (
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
  ) then
    raise exception 'p_tooth_number % is not a valid FDI tooth number', p_tooth_number;
  end if;

  if p_findings is null or jsonb_typeof(p_findings) <> 'array' then
    raise exception 'p_findings must be a JSON array';
  end if;

  v_chart_id := public.chart_id_for_change(p_patient_id, p_chart_date, p_tooth_number >= 51, v_reason);

  -- The tooth's findings before this save (after any copy into a new chart).
  select coalesce(
    jsonb_agg(
      jsonb_build_object('class_id', finding.class_id, 'condition_id', finding.condition_id)
      order by finding.class_id, finding.condition_id
    ),
    '[]'::jsonb
  )
  into v_old_findings
  from public.dental_chart_findings as finding
  where finding.chart_id = v_chart_id and finding.tooth_number = p_tooth_number;

  -- Replace this tooth's findings with the ones sent. The table's check
  -- constraints reject bad class / condition values.
  delete from public.dental_chart_findings
  where chart_id = v_chart_id and tooth_number = p_tooth_number;

  insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
  select v_chart_id, p_tooth_number, sent.class_id, sent.condition_id
  from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text);

  -- Read back from the table, built and sorted the same way as the old
  -- value, so the two can be compared as they are.
  select coalesce(
    jsonb_agg(
      jsonb_build_object('class_id', finding.class_id, 'condition_id', finding.condition_id)
      order by finding.class_id, finding.condition_id
    ),
    '[]'::jsonb
  )
  into v_new_findings
  from public.dental_chart_findings as finding
  where finding.chart_id = v_chart_id and finding.tooth_number = p_tooth_number;

  -- A save that changes nothing writes no log row.
  if v_new_findings is distinct from v_old_findings then
    insert into public.dental_chart_changes (chart_id, tooth_number, old_value, new_value, correction_reason)
    values (v_chart_id, p_tooth_number, v_old_findings, v_new_findings, v_reason);
  end if;

  -- Work done added or removed on this tooth: its treatment records follow
  -- (20261215170000_chart_treatment_sync.sql).
  v_treatment_sync := public.sync_chart_treatment_records(v_chart_id, p_tooth_number, v_old_findings, v_new_findings);

  update public.dental_charts
  set updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id;

  -- The whole chart for this date.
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
    ),
    'treatment_sync', v_treatment_sync
  );
end;
$function$;

revoke all on function public.sync_chart_treatment_records(uuid, smallint, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.current_dentist_name() from public, anon, authenticated;

commit;

-- ROLLBACK (by hand):
--   re-run the save_tooth_findings statement from
--   20261213120000_dental_chart_corrections.sql unchanged, then
--   drop function public.sync_chart_treatment_records(uuid, smallint, jsonb, jsonb);
--   drop function public.current_dentist_name();
--   drop function public.chart_condition_procedure(text);
--   drop function public.clinic_dentist_names();
--   alter table public.treatment_records drop constraint treatment_records_chart_link_check;
--   alter table public.treatment_records drop column chart_id, drop column chart_tooth_number, drop column chart_condition_id;
--   (dropping the columns also drops treatment_records_chart_link_key)
