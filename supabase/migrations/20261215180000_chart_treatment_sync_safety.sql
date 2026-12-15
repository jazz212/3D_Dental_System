-- 3D chart -> treatment records, after the phase 1 review, with grouping
-- (20261215170000_chart_treatment_sync.sql stays as applied).
--
-- Grouping: the 3D chart's records are one per patient + chart date +
-- procedure + dentist, with every tooth in tooth_numbers (sorted, no
-- repeats). Only records the chart created (created_from_chart) are joined;
-- typed and older records are never touched.
--
-- Link: treatment_record_chart_links replaces the single-tooth columns
-- phase 1 added (they are dropped below, after their links are carried
-- over). One row per tooth of a record: chart, tooth, kind of work
-- (condition) and the surfaces (class ids) done for that record. Unique on
-- chart + tooth + condition, so a tooth is never counted twice. A link
-- with no surfaces is a tooth whose marks were removed while its record
-- was kept (paid, or not confirmed); marking it again relinks that record.
--
-- Rules (all inside save_tooth_findings, in the chart save's transaction,
-- under a per patient + date lock):
-- - New work = surfaces of a filling or extraction the save adds. Marks
--   copied from an earlier chart are never new work. "Already there" saves
--   (p_work_done_today = false) add no work. An app version that doesn't
--   send the flag (null) counts as "Done today", so it groups the same way.
-- - New work on a tooth: onto the day's unpaid chart record for that
--   procedure and dentist, else a new "Price pending" record (total 0).
--   A paid record is never joined. Joining takes off the record's teeth
--   that are no longer marked (links with no surfaces) and their links,
--   and the event lists them (taken_off).
-- - More surfaces on a tooth already in a record: the link grows; the
--   record doesn't change.
-- - A tooth's work removed: an unpaid record with other teeth loses that
--   tooth; a paid record changes nothing; the last tooth of an unpaid
--   record keeps the record (the save never deletes a record). The chart
--   then asks, and delete_chart_treatment_record deletes it only if it
--   still has no marks and nothing paid. Older app versions can't ask, so
--   they never delete anything.
-- - Filling changed to extraction (or back) on one tooth, done today: that
--   tooth moves to the day's record for the new work (or a new one). When
--   it was the last tooth of an unpaid record and there is no record to
--   move to, the record itself changes procedure (keeping its price).
-- - Money fields are never changed.
--
-- save_tooth_findings returns treatment_sync: { chart_date, events }, each
-- event { event, record_id, procedure, tooth_number, total_amount,
-- amount_paid, tooth_count, previous_procedure, taken_off }, event one of
-- created, joined, relinked, tooth_removed, converted, kept_paid, kept_last.
--
-- treatment_record_chart_links is read-only for signed-in staff: only
-- these functions write to it (security definer), and deleting a record
-- removes its links through the foreign key's cascade.

begin;

-- 1. Records the 3D chart made.
alter table public.treatment_records
  add column created_from_chart boolean not null default false;

-- 2. The link table: staff can read it, as they can treatment_records.
create table public.treatment_record_chart_links (
  id uuid primary key default gen_random_uuid(),
  treatment_record_id uuid not null references public.treatment_records (id) on delete cascade,
  chart_id uuid not null references public.dental_charts (id) on delete cascade,
  tooth_number smallint not null,
  condition_id text not null check (condition_id in ('restoration', 'extracted')),
  class_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint treatment_record_chart_links_tooth_key unique (chart_id, tooth_number, condition_id)
);

create index treatment_record_chart_links_record_idx
  on public.treatment_record_chart_links (treatment_record_id);

alter table public.treatment_record_chart_links enable row level security;

-- Staff can read the links; only the database functions write them.
create policy "Staff can view treatment record chart links"
  on public.treatment_record_chart_links for select to authenticated
  using (public.is_staff());

revoke all on public.treatment_record_chart_links from anon;
revoke insert, update, delete, truncate on public.treatment_record_chart_links from authenticated;

-- 3. Carry over phase 1's links (one record so far), with the surfaces its
-- tooth has for its kind of work. updated_at of the records is left as it
-- was.
alter table public.treatment_records disable trigger treatment_records_set_updated_at;
update public.treatment_records
   set created_from_chart = true
 where chart_condition_id is not null;
alter table public.treatment_records enable trigger treatment_records_set_updated_at;

insert into public.treatment_record_chart_links (treatment_record_id, chart_id, tooth_number, condition_id, class_ids)
select record.id, record.chart_id, record.chart_tooth_number, record.chart_condition_id,
       coalesce(
         (select array_agg(finding.class_id order by finding.class_id)
            from public.dental_chart_findings as finding
           where finding.chart_id = record.chart_id
             and finding.tooth_number = record.chart_tooth_number
             and finding.condition_id = record.chart_condition_id),
         '{}')
  from public.treatment_records as record
 where record.chart_id is not null and record.chart_condition_id is not null;

-- 4. Phase 1's single-tooth link goes (its index and check go with it).
drop function public.sync_chart_treatment_records(uuid, smallint, jsonb, jsonb);
alter table public.treatment_records drop constraint treatment_records_chart_link_check;
alter table public.treatment_records
  drop column chart_id,
  drop column chart_tooth_number,
  drop column chart_condition_id;

-- The surfaces (class ids) a tooth's findings have for one kind of work,
-- sorted. p_findings: [{ class_id, condition_id }].
create function public.chart_work_classes(p_findings jsonb, p_condition_id text)
returns text[]
language sql
immutable
set search_path to ''
as $function$
  select coalesce(array_agg(distinct finding->>'class_id' order by finding->>'class_id'), '{}')
    from jsonb_array_elements(p_findings) as finding
   where finding->>'condition_id' = p_condition_id;
$function$;

-- Brings the treatment records in line with one tooth's save on chart
-- p_chart_id. p_old / p_new: the tooth's findings before and after, as
-- save_tooth_findings builds them. Called only by save_tooth_findings.
create function public.sync_chart_treatment_records(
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
    continue when not found or cardinality(v_link.class_ids) = 0;

    v_added := array(
      select class_id from unnest(public.chart_work_classes(p_new, v_condition)) as class_id
       where not class_id = any(public.chart_work_classes(p_old, v_condition)));
    v_surfaces := array(
      select distinct class_id
        from unnest(v_link.class_ids || case when v_done_today then v_added else '{}'::text[] end) as class_id
       where class_id = any(public.chart_work_classes(p_new, v_condition))
       order by 1);

    if cardinality(v_surfaces) > 0 then
      if v_surfaces is distinct from v_link.class_ids then
        update public.treatment_record_chart_links set class_ids = v_surfaces where id = v_link.id;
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
           select 1 from unnest(public.chart_work_classes(p_new, other.condition_id)) as class_id
            where not class_id = any(public.chart_work_classes(p_old, other.condition_id)))
         and not exists (
           select 1 from public.treatment_record_chart_links
            where chart_id = p_chart_id and tooth_number = p_tooth_number
              and condition_id = other.condition_id)
       limit 1;
    end if;

    if v_record.amount_paid > 0 then
      -- Paid: nothing changes; the tooth stays on the record, unmarked.
      update public.treatment_record_chart_links set class_ids = '{}' where id = v_link.id;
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
             class_ids = array(
               select class_id from unnest(public.chart_work_classes(p_new, v_target)) as class_id
                where not class_id = any(public.chart_work_classes(p_old, v_target)))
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
      update public.treatment_record_chart_links set class_ids = '{}' where id = v_link.id;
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
        select class_id from unnest(public.chart_work_classes(p_new, v_condition)) as class_id
         where not class_id = any(public.chart_work_classes(p_old, v_condition)));
      continue when cardinality(v_added) = 0;

      -- The tooth's record was kept after its marks were removed: relink it.
      select * into v_link from public.treatment_record_chart_links
       where chart_id = p_chart_id and tooth_number = p_tooth_number and condition_id = v_condition
         for update;
      if found then
        select * into v_record from public.treatment_records where id = v_link.treatment_record_id for update;
        update public.treatment_record_chart_links set class_ids = v_added where id = v_link.id;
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
           where treatment_record_id = v_record.id and cardinality(class_ids) = 0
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
        insert into public.treatment_record_chart_links (treatment_record_id, chart_id, tooth_number, condition_id, class_ids)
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
        insert into public.treatment_record_chart_links (treatment_record_id, chart_id, tooth_number, condition_id, class_ids)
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

-- Deletes a chart-made record after staff confirm it on the chart, only if
-- it still has no marks on the chart and nothing paid. Returns
-- { deleted, reason }: reason "missing", "not_from_chart", "paid" or
-- "marked" when it wasn't deleted. Security invoker: the staff-only RLS
-- of treatment_records applies.
create function public.delete_chart_treatment_record(p_record_id uuid)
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
     where treatment_record_id = p_record_id and cardinality(class_ids) > 0) then
    return jsonb_build_object('deleted', false, 'reason', 'marked');
  end if;

  delete from public.treatment_records where id = p_record_id;
  return jsonb_build_object('deleted', true, 'reason', null);
end;
$function$;

revoke execute on function public.delete_chart_treatment_record(uuid) from public, anon;
grant execute on function public.delete_chart_treatment_record(uuid) to authenticated;

-- 5. save_tooth_findings: one function. The old one is dropped and this one,
-- with p_work_done_today last and defaulted, takes its place, so a call with
-- the old 4 or 5 named arguments still finds exactly one function. The
-- body is unchanged from 20261215170000_chart_treatment_sync.sql except the
-- sync call.
drop function public.save_tooth_findings(uuid, date, smallint, jsonb, text);

create function public.save_tooth_findings(
  p_patient_id uuid,
  p_chart_date date,
  p_tooth_number smallint,
  p_findings jsonb,
  p_correction_reason text default null,
  p_work_done_today boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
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
  -- (20261215180000_chart_treatment_sync_safety.sql).
  v_treatment_sync := public.sync_chart_treatment_records(
    v_chart_id, p_tooth_number, v_old_findings, v_new_findings, p_work_done_today);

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

revoke execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, text, boolean) from public, anon;
grant execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, text, boolean) to authenticated;

commit;

-- After applying: notify pgrst, 'reload schema';
--
-- ROLLBACK (by hand), only while no record has more than one tooth linked:
--   drop function public.save_tooth_findings(uuid, date, smallint, jsonb, text, boolean);
--   drop function public.delete_chart_treatment_record(uuid);
--   drop function public.sync_chart_treatment_records(uuid, smallint, jsonb, jsonb, boolean);
--   drop function public.chart_work_classes(jsonb, text);
--   re-add chart_id / chart_tooth_number / chart_condition_id, their check
--   and unique index, as in 20261215170000_chart_treatment_sync.sql, and
--   fill them from treatment_record_chart_links;
--   drop table public.treatment_record_chart_links;
--   alter table public.treatment_records drop column created_from_chart;
--   re-run that file's sync_chart_treatment_records and save_tooth_findings
--   statements, with their grants.
