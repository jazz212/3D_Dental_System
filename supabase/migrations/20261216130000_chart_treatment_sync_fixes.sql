-- 3D chart -> treatment records: two fixes to
-- 20261215180000_chart_treatment_sync_safety.sql (which stays as applied).
--
-- Bug 1: new and removed work was found by comparing class ids, but the
-- chart rewrites a tooth's class ids when marks combine or replace each
-- other (placeOnTooth in lib/toothFindings.js), so the same part of a tooth
-- can show up under another id:
--   (a) tooth 11 has an old Class 3 Mesial and Distal filling ("Already
--       there"). Caries charted on its distal side today leaves a Class 3
--       Mesial filling and Class 3 Distal caries. "class-3-mesial" was not
--       in the old list, so a new Filling record was made for work nobody
--       did today.
--   (b) tooth 16's Class 1 filling, done today, is on a record. An older
--       Class 2 Mesial filling marked "Already there" combines with it into
--       "class-2-mesial". The link said "class-1", which is no longer on the
--       tooth, so the tooth was taken off the record.
-- Fix: compare the areas of the tooth instead of class ids: the areas
-- lib/toothFindings.js combines marks by (biting, pit, mesial, distal,
-- gum-facial, gum-lingual), plus the incisal corners of class 4. An area is
-- the same part of the tooth whatever class id it came from, so a rewrite
-- changes nothing, and only the areas a save adds are new work.
--
-- Bug 2: a record the chart made could be fully edited in the Treatment
-- Records form, while the sync trusts its teeth and procedure:
--   (a) tooth 22 typed onto a chart record of tooth 21, then 21 unmarked:
--       the record was left with tooth 22 and no link at all.
--   (b) the procedure changed to Root Canal, then the tooth unmarked: the
--       chart offered to delete the record, and deleted the Root Canal.
-- Fix: signed-in staff can no longer change the date, procedure or teeth of
-- a chart-made record, nor turn a record into or out of a chart record.
-- The chart keeps those in line. Money and dentist stay editable.

begin;

-- 1. The areas one class id covers on a tooth. One explicit list, the same
-- as areasOf in lib/toothFindings.js:
--   - class 1: the biting surface on back teeth (premolars and molars,
--     position 4-8), the tongue-side pit on front teeth (position 1-3). The
--     position is the ones digit, for adult and baby teeth alike
--     (toothTypeOf in lib/cavityClasses.js).
--   - class 2 (back teeth): the biting surface plus its mesial / distal edge.
--   - class 3 (front teeth): the mesial / distal side.
--   - class 4 (front teeth): class 3's side plus that side's incisal corner.
--     lib/toothFindings.js lets the higher grade win on a side; here the
--     corner is an area of its own, so a class 3 that becomes a class 4
--     today still counts (the corner) as new work.
--   - class 5: the gum line on the facial / lingual side.
--   - whole-tooth and crown (the extraction marks): themselves.
-- An id not on the list (a class added later) is its own area, so it still
-- compares the way class ids did before.
create function public.chart_class_areas(p_class_id text, p_tooth_number smallint)
returns text[]
language sql
immutable
set search_path to ''
as $function$
  select case p_class_id
    when 'class-1' then
      case when p_tooth_number::integer % 10 <= 3 then array['pit'] else array['biting'] end
    when 'class-2-mesial' then array['biting', 'mesial']
    when 'class-2-distal' then array['biting', 'distal']
    when 'class-2-mesial-distal' then array['biting', 'mesial', 'distal']
    when 'class-3-mesial' then array['mesial']
    when 'class-3-distal' then array['distal']
    when 'class-3-mesial-distal' then array['mesial', 'distal']
    when 'class-4-mesial' then array['mesial', 'mesial-corner']
    when 'class-4-distal' then array['distal', 'distal-corner']
    when 'class-4-mesial-distal' then array['mesial', 'mesial-corner', 'distal', 'distal-corner']
    when 'class-5-facial' then array['gum-facial']
    when 'class-5-lingual' then array['gum-lingual']
    when 'whole-tooth' then array['whole-tooth']
    when 'crown' then array['crown']
    else array[p_class_id]
  end;
$function$;

-- 2. The areas a tooth's findings cover for one kind of work, sorted, no
-- repeats. p_findings: [{ class_id, condition_id }], as save_tooth_findings
-- builds them. Takes the place of chart_work_classes (dropped in step 6).
create function public.chart_work_areas(p_findings jsonb, p_condition_id text, p_tooth_number smallint)
returns text[]
language sql
immutable
set search_path to ''
as $function$
  select coalesce(array_agg(distinct area order by area), '{}')
    from jsonb_array_elements(p_findings) as finding,
         unnest(public.chart_class_areas(finding->>'class_id', p_tooth_number)) as area
   where finding->>'condition_id' = p_condition_id;
$function$;

-- Only the chart functions call these two, and they run as their owner, so
-- the API roles don't need them.
revoke all on function public.chart_class_areas(text, smallint) from public, anon, authenticated;
revoke all on function public.chart_work_areas(jsonb, text, smallint) from public, anon, authenticated;

-- 3. The link keeps areas instead of class ids. The column has to change,
-- not only the comparison: after bug 1 (b) the link must say "the biting
-- surface only" while the tooth's finding is class-2-mesial, and no class
-- id says that. Existing links are converted in place, for their own tooth; a link
-- with none (a tooth unmarked while its record was kept) stays empty.
alter table public.treatment_record_chart_links rename column class_ids to areas;

update public.treatment_record_chart_links as link
   set areas = (
     select coalesce(array_agg(distinct area order by area), '{}')
       from unnest(link.areas) as class_id,
            unnest(public.chart_class_areas(class_id, link.tooth_number)) as area)
 where cardinality(link.areas) > 0;

-- 4. The sync, the same as in 20261215180000_chart_treatment_sync_safety.sql
-- except that it compares areas: chart_work_classes(x, c) became
-- chart_work_areas(x, c, p_tooth_number), the link's class_ids became
-- areas, and the loop alias class_id became area. Same steps, same events
-- and event keys. Called only by save_tooth_findings.
create or replace function public.sync_chart_treatment_records(
  p_chart_id uuid,
  p_tooth_number smallint,
  p_old jsonb,
  p_new jsonb,
  p_work_done_today boolean
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_chart public.dental_charts;
  v_dentist text := public.current_dentist_name();
  v_done_today boolean := coalesce(p_work_done_today, true);
  v_conditions constant text[] := array['extracted', 'restoration'];
  v_condition text;
  v_target text;
  v_added text[];
  v_surfaces text[];
  v_link public.treatment_record_chart_links;
  v_record public.treatment_records;
  v_lost text[] := '{}';
  v_placed text[] := '{}';
  v_taken_off smallint[];
  v_events jsonb := '[]'::jsonb;
begin
  select * into v_chart from public.dental_charts where id = p_chart_id;

  -- One save at a time per patient and date, so quick clicks or two staff
  -- can't both create the day's record.
  perform pg_advisory_xact_lock(
    hashtextextended('chart-treatment:' || v_chart.patient_id || ':' || v_chart.chart_date, 0));

  -- 1. Teeth already in a record: keep the surfaces still there, plus the
  -- ones added today (more surfaces, same record). None left: the tooth's
  -- work for that record was removed (step 2).
  foreach v_condition in array v_conditions loop
    select * into v_link from public.treatment_record_chart_links
     where chart_id = p_chart_id and tooth_number = p_tooth_number and condition_id = v_condition
       for update;
    continue when not found or cardinality(v_link.areas) = 0;

    v_added := array(
      select area from unnest(public.chart_work_areas(p_new, v_condition, p_tooth_number)) as area
       where not area = any(public.chart_work_areas(p_old, v_condition, p_tooth_number)));
    v_surfaces := array(
      select distinct area
        from unnest(v_link.areas || case when v_done_today then v_added else '{}'::text[] end) as area
       where area = any(public.chart_work_areas(p_new, v_condition, p_tooth_number))
       order by 1);

    if cardinality(v_surfaces) > 0 then
      if v_surfaces is distinct from v_link.areas then
        update public.treatment_record_chart_links set areas = v_surfaces where id = v_link.id;
      end if;
      v_placed := v_placed || v_condition;
    else
      v_lost := v_lost || v_condition;
    end if;
  end loop;

  -- 2. Work removed from the tooth.
  foreach v_condition in array v_lost loop
    select * into v_link from public.treatment_record_chart_links
     where chart_id = p_chart_id and tooth_number = p_tooth_number and condition_id = v_condition;
    select * into v_record from public.treatment_records where id = v_link.treatment_record_id for update;

    -- The other kind of work, added to this tooth today with no link of
    -- its own: a filling changed to an extraction, or back.
    v_target := null;
    if v_done_today then
      select other.condition_id into v_target
        from unnest(v_conditions) as other(condition_id)
       where other.condition_id <> v_condition
         and exists (
           select 1 from unnest(public.chart_work_areas(p_new, other.condition_id, p_tooth_number)) as area
            where not area = any(public.chart_work_areas(p_old, other.condition_id, p_tooth_number)))
         and not exists (
           select 1 from public.treatment_record_chart_links
            where chart_id = p_chart_id and tooth_number = p_tooth_number
              and condition_id = other.condition_id)
       limit 1;
    end if;

    if v_record.amount_paid > 0 then
      -- Paid: nothing changes; the tooth stays on the record, unmarked.
      update public.treatment_record_chart_links set areas = '{}' where id = v_link.id;
      v_events := v_events || jsonb_build_object(
        'event', 'kept_paid', 'record_id', v_record.id, 'procedure', v_record.procedure,
        'tooth_number', p_tooth_number, 'total_amount', v_record.total_amount,
        'amount_paid', v_record.amount_paid, 'tooth_count', cardinality(v_record.tooth_numbers));
    elsif cardinality(array_remove(v_record.tooth_numbers, p_tooth_number)) > 0 then
      -- Unpaid with other teeth: only this tooth comes off.
      update public.treatment_records
         set tooth_numbers = array_remove(tooth_numbers, p_tooth_number)
       where id = v_record.id;
      delete from public.treatment_record_chart_links where id = v_link.id;
      v_events := v_events || jsonb_build_object(
        'event', 'tooth_removed', 'record_id', v_record.id, 'procedure', v_record.procedure,
        'tooth_number', p_tooth_number, 'total_amount', v_record.total_amount,
        'amount_paid', v_record.amount_paid,
        'tooth_count', cardinality(array_remove(v_record.tooth_numbers, p_tooth_number)));
    elsif v_target is not null and not exists (
            select 1 from public.treatment_records
             where created_from_chart and patient_id = v_chart.patient_id
               and procedure_date = v_chart.chart_date
               and procedure = public.chart_condition_procedure(v_target)
               and dentist is not distinct from v_record.dentist
               and amount_paid = 0 and id <> v_record.id) then
      -- The record's only tooth changed to the other work, and the day has
      -- no record for that work: the record follows it, price kept.
      update public.treatment_records
         set procedure = public.chart_condition_procedure(v_target)
       where id = v_record.id;
      update public.treatment_record_chart_links
         set condition_id = v_target,
             areas = array(
               select area from unnest(public.chart_work_areas(p_new, v_target, p_tooth_number)) as area
                where not area = any(public.chart_work_areas(p_old, v_target, p_tooth_number)))
       where id = v_link.id;
      v_placed := v_placed || v_target;
      v_events := v_events || jsonb_build_object(
        'event', 'converted', 'record_id', v_record.id,
        'procedure', public.chart_condition_procedure(v_target),
        'previous_procedure', v_record.procedure, 'tooth_number', p_tooth_number,
        'total_amount', v_record.total_amount, 'amount_paid', v_record.amount_paid,
        'tooth_count', cardinality(v_record.tooth_numbers));
    else
      -- The record's last tooth: kept until staff confirm deleting it.
      update public.treatment_record_chart_links set areas = '{}' where id = v_link.id;
      v_events := v_events || jsonb_build_object(
        'event', 'kept_last', 'record_id', v_record.id, 'procedure', v_record.procedure,
        'tooth_number', p_tooth_number, 'total_amount', v_record.total_amount,
        'amount_paid', v_record.amount_paid, 'tooth_count', cardinality(v_record.tooth_numbers));
    end if;
  end loop;

  -- 3. New work done today.
  if v_done_today then
    foreach v_condition in array v_conditions loop
      continue when v_condition = any(v_placed);
      v_added := array(
        select area from unnest(public.chart_work_areas(p_new, v_condition, p_tooth_number)) as area
         where not area = any(public.chart_work_areas(p_old, v_condition, p_tooth_number)));
      continue when cardinality(v_added) = 0;

      -- The tooth's record was kept after its marks were removed: relink it.
      select * into v_link from public.treatment_record_chart_links
       where chart_id = p_chart_id and tooth_number = p_tooth_number and condition_id = v_condition
         for update;
      if found then
        select * into v_record from public.treatment_records where id = v_link.treatment_record_id for update;
        update public.treatment_record_chart_links set areas = v_added where id = v_link.id;
        v_events := v_events || jsonb_build_object(
          'event', 'relinked', 'record_id', v_record.id, 'procedure', v_record.procedure,
          'tooth_number', p_tooth_number, 'total_amount', v_record.total_amount,
          'amount_paid', v_record.amount_paid, 'tooth_count', cardinality(v_record.tooth_numbers));
        continue;
      end if;

      -- The day's unpaid record for this procedure and dentist, if any.
      select * into v_record from public.treatment_records
       where created_from_chart and patient_id = v_chart.patient_id
         and procedure_date = v_chart.chart_date
         and procedure = public.chart_condition_procedure(v_condition)
         and dentist is not distinct from v_dentist
         and amount_paid = 0
       order by created_at desc
       limit 1
         for update;

      if found then
        -- Teeth kept on this (unpaid) record after their marks were removed
        -- come off it now, with their links, so only marked teeth are joined.
        with taken as (
          delete from public.treatment_record_chart_links
           where treatment_record_id = v_record.id and cardinality(areas) = 0
          returning tooth_number
        )
        select coalesce(array_agg(distinct tooth_number order by tooth_number), '{}')
          into v_taken_off
          from taken;
        update public.treatment_records
           set tooth_numbers = array(
             select distinct tooth from unnest(tooth_numbers || p_tooth_number) as tooth
              where tooth = p_tooth_number or not tooth = any(v_taken_off)
              order by 1)
         where id = v_record.id
        returning * into v_record;
        insert into public.treatment_record_chart_links (treatment_record_id, chart_id, tooth_number, condition_id, areas)
        values (v_record.id, p_chart_id, p_tooth_number, v_condition, v_added);
        v_events := v_events || jsonb_build_object(
          'event', 'joined', 'record_id', v_record.id, 'procedure', v_record.procedure,
          'tooth_number', p_tooth_number, 'total_amount', v_record.total_amount,
          'amount_paid', v_record.amount_paid, 'tooth_count', cardinality(v_record.tooth_numbers),
          'taken_off', to_jsonb(v_taken_off));
      else
        insert into public.treatment_records (
          patient_id, procedure_date, procedure, tooth_numbers, dentist,
          total_amount, amount_paid, created_from_chart
        )
        values (
          v_chart.patient_id, v_chart.chart_date, public.chart_condition_procedure(v_condition),
          array[p_tooth_number], v_dentist, 0, 0, true
        )
        returning * into v_record;
        insert into public.treatment_record_chart_links (treatment_record_id, chart_id, tooth_number, condition_id, areas)
        values (v_record.id, p_chart_id, p_tooth_number, v_condition, v_added);
        v_events := v_events || jsonb_build_object(
          'event', 'created', 'record_id', v_record.id, 'procedure', v_record.procedure,
          'tooth_number', p_tooth_number, 'total_amount', 0, 'amount_paid', 0, 'tooth_count', 1);
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'chart_date', to_char(v_chart.chart_date, 'YYYY-MM-DD'),
    'events', v_events
  );
end;
$function$;

revoke all on function public.sync_chart_treatment_records(uuid, smallint, jsonb, jsonb, boolean) from public, anon, authenticated;

-- 5. Deleting a chart-made record after staff confirm it: only the link
-- column's new name (areas). Still security invoker, so the staff-only RLS
-- of treatment_records applies.
create or replace function public.delete_chart_treatment_record(p_record_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  v_record public.treatment_records;
  v_patient_id uuid;
  v_chart_date date;
begin
  if not public.is_staff() then
    raise exception 'Only staff can delete treatment records' using errcode = '42501';
  end if;

  -- The same lock as the chart save for that patient and date, so a save
  -- can't link a tooth to the record while it is being deleted.
  select chart.patient_id, chart.chart_date into v_patient_id, v_chart_date
    from public.treatment_record_chart_links as link
    join public.dental_charts as chart on chart.id = link.chart_id
   where link.treatment_record_id = p_record_id
   limit 1;
  if v_patient_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('chart-treatment:' || v_patient_id || ':' || v_chart_date, 0));
  end if;

  select * into v_record from public.treatment_records where id = p_record_id for update;
  if not found then
    return jsonb_build_object('deleted', false, 'reason', 'missing');
  end if;
  if not v_record.created_from_chart then
    return jsonb_build_object('deleted', false, 'reason', 'not_from_chart');
  end if;
  if v_record.amount_paid > 0 then
    return jsonb_build_object('deleted', false, 'reason', 'paid');
  end if;
  if exists (
    select 1 from public.treatment_record_chart_links
     where treatment_record_id = p_record_id and cardinality(areas) > 0) then
    return jsonb_build_object('deleted', false, 'reason', 'marked');
  end if;

  delete from public.treatment_records where id = p_record_id;
  return jsonb_build_object('deleted', true, 'reason', null);
end;
$function$;

revoke execute on function public.delete_chart_treatment_record(uuid) from public, anon;
grant execute on function public.delete_chart_treatment_record(uuid) to authenticated;

-- 6. Nothing calls the class id version any more.
drop function public.chart_work_classes(jsonb, text);

-- 7. A chart-made record's date, procedure and teeth follow the chart
-- (bug 2). The app's own updates run as the authenticated role. The chart
-- functions (save_tooth_findings, sync_chart_treatment_records) are
-- security definer and owned by postgres, so their updates run as postgres
-- and pass; so do fixes by hand in the SQL editor. Money and dentist are
-- not checked: pricing a "Price pending" record is what the form is for.
-- The trigger fires only when one of the four columns is in the update,
-- and only a real change is refused, so saving the same values passes.
-- Security invoker on purpose: as a definer function, current_user would
-- always be its owner and nothing would ever be refused.
-- TP008 is our own code; the app shows a message for it
-- (translateTreatmentError in lib/treatmentRecords.js).
create function public.treatment_records_keep_chart_fields()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  if current_user = 'authenticated'
     and (new.created_from_chart is distinct from old.created_from_chart
          or (old.created_from_chart
              and (new.procedure_date is distinct from old.procedure_date
                   or new.procedure is distinct from old.procedure
                   or new.tooth_numbers is distinct from old.tooth_numbers))) then
    raise exception 'The date, procedure and teeth of a record made from the 3D chart can only be changed on the chart.'
      using errcode = 'TP008';
  end if;
  return new;
end;
$function$;

revoke all on function public.treatment_records_keep_chart_fields() from public, anon, authenticated;

create trigger treatment_records_keep_chart_fields
  before update of procedure_date, procedure, tooth_numbers, created_from_chart
  on public.treatment_records
  for each row execute function public.treatment_records_keep_chart_fields();

commit;

-- After applying: notify pgrst, 'reload schema';
--
-- ROLLBACK (by hand, in one transaction):
--   drop trigger treatment_records_keep_chart_fields on public.treatment_records;
--   drop function public.treatment_records_keep_chart_fields();
--
--   -- chart_work_classes back, as in 20261215180000_chart_treatment_sync_safety.sql:
--   create function public.chart_work_classes(p_findings jsonb, p_condition_id text)
--   returns text[]
--   language sql
--   immutable
--   set search_path to ''
--   as $function$
--     select coalesce(array_agg(distinct finding->>'class_id' order by finding->>'class_id'), '{}')
--       from jsonb_array_elements(p_findings) as finding
--      where finding->>'condition_id' = p_condition_id;
--   $function$;
--
--   -- Links back to class ids. Areas can't be turned back into the exact
--   -- ids, so a marked link gets the class ids its tooth has now for that
--   -- work, as 20261215180000 step 3 did; empty links stay empty.
--   alter table public.treatment_record_chart_links rename column areas to class_ids;
--   update public.treatment_record_chart_links as link
--      set class_ids = coalesce(
--        (select array_agg(distinct finding.class_id order by finding.class_id)
--           from public.dental_chart_findings as finding
--          where finding.chart_id = link.chart_id
--            and finding.tooth_number = link.tooth_number
--            and finding.condition_id = link.condition_id),
--        '{}')
--    where cardinality(link.class_ids) > 0;
--
--   -- Re-run 20261215180000_chart_treatment_sync_safety.sql's
--   -- "create function public.sync_chart_treatment_records" and
--   -- "create function public.delete_chart_treatment_record" statements as
--   -- "create or replace function", each with its revoke / grant lines.
--
--   drop function public.chart_work_areas(jsonb, text, smallint);
--   drop function public.chart_class_areas(text, smallint);
--   notify pgrst, 'reload schema';
--
-- lib/treatmentRecords.js can stay as it is: sending only the money and
-- dentist of a chart record is valid with or without the trigger.
