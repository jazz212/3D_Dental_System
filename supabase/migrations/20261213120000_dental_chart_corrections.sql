-- 3D chart: past charts are protected, a dentist can correct one with a
-- reason, every chart has a visit note, and every change is logged.
--
-- Why: until now any staff member could change a chart on any date, and
-- nothing recorded who changed what. A dental chart is a clinical record,
-- so an old visit must not change silently. The rules (see
-- docs/superpowers/specs/2026-12-13-chart-corrections-and-booking-design.md):
--   - no chart dated after today (Asia/Manila, the clinic's date)
--   - today's chart: any staff member can change marks and the visit note
--     (an assistant often marks while the dentist calls out findings)
--   - a past date: only a dentist, and only with a reason (1-500 characters).
--     The correction changes that date only, never later charts.
--   - every change (tooth or note) writes one row to dental_chart_changes
--     with who, when, old and new value, and the reason if it was a correction
--   - staff can see every change to a date's chart (chart_changes()), so
--     they can always find who changed what
--
-- How: clients lose direct insert/update/delete on dental_charts and
-- dental_chart_findings, so the only way to change a chart is through
-- save_tooth_findings and save_chart_note. Those functions write the log row
-- themselves (no triggers), so the whole rule can be read in one place.
-- They are security definer because the clients no longer hold write rights.
-- Reading the charts directly stays as it is (the "Staff can view" policies).
--
-- save_tooth_findings gets a fifth argument with a default, so a call with
-- the old four arguments still works (teammates run older app code against
-- this database). The 4-argument function is dropped first so there is only
-- one save_tooth_findings.
--
-- dental_charts.notes (2000 characters at most) already exists, from
-- 20261204121954_dental_chart_history_columns.sql. archived_at / archived_by
-- from the same file are still unused and not touched here.

begin;

-- (1) The change log. One row per change: tooth_number is the tooth whose
-- findings changed, or null for a change to the visit note. old_value and
-- new_value are that tooth's findings (a sorted JSON array of
-- {class_id, condition_id}) or the note (a JSON string, or null when there
-- was no note). correction_reason is set only for a dentist's correction of
-- a past date.
create table public.dental_chart_changes (
  id bigint generated always as identity primary key,
  chart_id uuid not null references public.dental_charts(id) on delete cascade,
  tooth_number smallint,
  old_value jsonb,
  new_value jsonb,
  correction_reason text check (
    correction_reason is null
    or (correction_reason = btrim(correction_reason) and char_length(correction_reason) between 1 and 500)
  ),
  changed_by uuid default auth.uid() references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index dental_chart_changes_chart_id_idx on public.dental_chart_changes (chart_id);

-- No policies on purpose: clients cannot read or write the log directly.
-- The save functions write it, and chart_changes() reads it for staff.
-- The revoke is the second lock (Supabase grants new tables to anon and
-- authenticated, TRUNCATE included; see 20261204130000).
alter table public.dental_chart_changes enable row level security;
revoke all on table public.dental_chart_changes from anon, authenticated;

-- (2) Internal helper shared by the two save functions: checks that the
-- caller may change this patient's chart on this date, then returns the
-- date's chart id, creating the chart if the date has none yet.
--
-- p_reason must already be trimmed, with '' turned into null (the save
-- functions do that). p_is_baby_teeth says which tooth set the date is
-- charted on, so a new chart copies only that set: a child who turns 7 is
-- charted on the adult teeth, which are different teeth, so their first
-- adult chart must not carry the baby-teeth marks.
--
-- Clients cannot call it (execute revoked below); only the save functions,
-- which run as the owner, can.
create function public.chart_id_for_change(
  p_patient_id uuid,
  p_chart_date date,
  p_is_baby_teeth boolean,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
  v_chart_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Only clinic staff can change dental charts';
  end if;

  if p_chart_date is null then
    raise exception 'A chart date is required';
  end if;

  if p_chart_date > v_clinic_today then
    raise exception 'A chart cannot be dated in the future';
  end if;

  if p_chart_date < v_clinic_today then
    if not public.is_dentist() then
      raise exception 'Only a dentist can correct a past chart';
    end if;
    if p_reason is null then
      raise exception 'A correction to a past chart needs a reason';
    end if;
  elsif p_reason is not null then
    -- Today's chart is ordinary work, not a correction. Refusing a reason
    -- here means a reason in the log always marks a real correction.
    raise exception 'Only a correction to a past chart takes a reason';
  end if;

  if char_length(p_reason) > 500 then
    raise exception 'The correction reason can be 500 characters at most';
  end if;

  if p_is_baby_teeth is null then
    raise exception 'Say whether the chart is for baby or adult teeth';
  end if;

  -- Create the chart for this date if it is new. ON CONFLICT keeps two
  -- simultaneous first saves from failing on the unique key.
  insert into public.dental_charts (patient_id, chart_date)
  values (p_patient_id, p_chart_date)
  on conflict (patient_id, chart_date) do nothing
  returning id into v_chart_id;

  if v_chart_id is not null then
    -- New chart: start from the patient's newest earlier chart (if any),
    -- same tooth set only. An earlier chart that is empty is still the
    -- newest one, so it copies nothing. Earlier charts are never changed.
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
      and (finding.tooth_number >= 51) = p_is_baby_teeth;
  else
    -- FOR UPDATE: two saves on the same chart run one after the other, so
    -- each one's "old value" in the log is what the other one left.
    select existing_chart.id into v_chart_id
    from public.dental_charts as existing_chart
    where existing_chart.patient_id = p_patient_id
      and existing_chart.chart_date = p_chart_date
    for update;
  end if;

  return v_chart_id;
end;
$$;

revoke execute on function public.chart_id_for_change(uuid, date, boolean, text) from public, anon, authenticated;

-- (3) Saves one tooth's findings on one chart date and returns the whole
-- chart for that date (same return value as before).
-- p_correction_reason: only when a dentist corrects a past date.
drop function public.save_tooth_findings(uuid, date, smallint, jsonb);

create function public.save_tooth_findings(
  p_patient_id uuid,
  p_chart_date date,
  p_tooth_number smallint,
  p_findings jsonb,
  p_correction_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_correction_reason), '');
  v_chart_id uuid;
  v_old_findings jsonb;
  v_new_findings jsonb;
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
    )
  );
end;
$$;

-- (4) Sets the visit note of the chart for one date. Empty or whitespace-only
-- text clears it (stored as null); any other text is stored as sent.
-- p_is_baby_teeth: the tooth set the screen shows for this date, so a date
-- that gets its first chart through a note copies only that set.
-- Returns the same as save_tooth_findings plus 'note', so the screen can
-- refresh both from one answer.
create function public.save_chart_note(
  p_patient_id uuid,
  p_chart_date date,
  p_note text,
  p_is_baby_teeth boolean,
  p_correction_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_correction_reason), '');
  v_new_note text := p_note;
  v_old_note text;
  v_chart_id uuid;
begin
  if btrim(coalesce(v_new_note, '')) = '' then
    v_new_note := null;
  end if;

  -- Same limit as the dental_charts_notes_length constraint, checked here
  -- for a clear message (the constraint's own error repeats the whole row).
  if char_length(v_new_note) > 2000 then
    raise exception 'The visit note can be 2000 characters at most';
  end if;

  v_chart_id := public.chart_id_for_change(p_patient_id, p_chart_date, p_is_baby_teeth, v_reason);

  select chart.notes into v_old_note
  from public.dental_charts as chart
  where chart.id = v_chart_id;

  -- A save that changes nothing writes no log row.
  if v_new_note is distinct from v_old_note then
    insert into public.dental_chart_changes (chart_id, tooth_number, old_value, new_value, correction_reason)
    values (v_chart_id, null, to_jsonb(v_old_note), to_jsonb(v_new_note), v_reason);
  end if;

  update public.dental_charts
  set notes = v_new_note, updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id;

  return jsonb_build_object(
    'chart_date', to_char(p_chart_date, 'YYYY-MM-DD'),
    'note', v_new_note,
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

-- (5) Every change made to one patient's chart on one date, newest first,
-- so staff can always find who changed what: when, who (the staff member's
-- name; null without a profile or when the account was deleted), the tooth
-- (null for the visit note), the old and new value, and the reason (set
-- only for a dentist's correction of a past date).
-- Several saves in one transaction share the same changed_at, so id breaks
-- the tie (ids only grow).
-- Security definer so staff can see other staff members' names, which
-- staff_profiles' own policy hides, and the log, which has no policies.
create function public.chart_changes(
  p_patient_id uuid,
  p_chart_date date
)
returns table (
  changed_at timestamptz,
  changed_by_name text,
  tooth_number smallint,
  old_value jsonb,
  new_value jsonb,
  correction_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Only clinic staff can view chart changes';
  end if;

  -- Every column is written with its table alias: the names above are also
  -- variables inside this function.
  return query
  select
    change.changed_at,
    profile.full_name,
    change.tooth_number,
    change.old_value,
    change.new_value,
    change.correction_reason
  from public.dental_chart_changes as change
  join public.dental_charts as chart on chart.id = change.chart_id
  left join public.staff_profiles as profile on profile.user_id = change.changed_by
  where chart.patient_id = p_patient_id
    and chart.chart_date = p_chart_date
  order by change.changed_at desc, change.id desc;
end;
$$;

-- (6) Rights. Supabase gives new functions to anon by default; only
-- signed-in users may call these, and each one checks is_staff() itself.
revoke execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, text) from public, anon;
grant execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, text) to authenticated;
revoke execute on function public.save_chart_note(uuid, date, text, boolean, text) from public, anon;
grant execute on function public.save_chart_note(uuid, date, text, boolean, text) to authenticated;
revoke execute on function public.chart_changes(uuid, date) from public, anon;
grant execute on function public.chart_changes(uuid, date) to authenticated;

-- Clients can only read the charts now; every change goes through the save
-- functions above, which check the date rules and write the log.
drop policy "Staff can insert dental charts" on public.dental_charts;
drop policy "Staff can update dental charts" on public.dental_charts;
drop policy "Staff can delete dental charts" on public.dental_charts;
drop policy "Staff can insert dental chart findings" on public.dental_chart_findings;
drop policy "Staff can update dental chart findings" on public.dental_chart_findings;
drop policy "Staff can delete dental chart findings" on public.dental_chart_findings;

revoke insert, update, delete on table public.dental_charts from authenticated;
revoke insert, update, delete on table public.dental_chart_findings from authenticated;

notify pgrst, 'reload schema';

commit;

-- Undo (run by hand if this migration has to be rolled back). Deletes the
-- whole change log, including every correction reason. Visit notes saved
-- in dental_charts.notes stay (that column is from 20261204121954).
-- The old save_tooth_findings is security invoker, so the write grants and
-- policies come back before it.
--
-- begin;
-- drop function public.chart_changes(uuid, date);
-- drop function public.save_chart_note(uuid, date, text, boolean, text);
-- drop function public.save_tooth_findings(uuid, date, smallint, jsonb, text);
-- drop function public.chart_id_for_change(uuid, date, boolean, text);
-- drop table public.dental_chart_changes;
--
-- grant insert, update, delete on table public.dental_charts to authenticated;
-- grant insert, update, delete on table public.dental_chart_findings to authenticated;
--
-- create policy "Staff can insert dental charts"
-- on public.dental_charts for insert to authenticated with check (public.is_staff());
-- create policy "Staff can update dental charts"
-- on public.dental_charts for update to authenticated
-- using (public.is_staff()) with check (public.is_staff());
-- create policy "Staff can delete dental charts"
-- on public.dental_charts for delete to authenticated using (public.is_staff());
-- create policy "Staff can insert dental chart findings"
-- on public.dental_chart_findings for insert to authenticated with check (public.is_staff());
-- create policy "Staff can update dental chart findings"
-- on public.dental_chart_findings for update to authenticated
-- using (public.is_staff()) with check (public.is_staff());
-- create policy "Staff can delete dental chart findings"
-- on public.dental_chart_findings for delete to authenticated using (public.is_staff());
--
-- Then re-run, unchanged, the "create or replace function
-- public.save_tooth_findings(...)" statement and the revoke / grant lines
-- after it from 20261207120000_save_tooth_findings_valid_tooth_number.sql
-- (the 4-argument, security invoker version that was live before this).
--
-- notify pgrst, 'reload schema';
-- commit;
