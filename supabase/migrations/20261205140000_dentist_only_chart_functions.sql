-- Dental chart history, part 3 of 4: dentist-only chart functions.
--
-- Run together with part 2 (audit log), part 4 (RLS) and the app changes of
-- step 5, as one package: once this is live, the old app's saves to a past
-- date and every save by a non-dentist are refused.
--
-- Every change to a chart goes through these functions (part 4 takes direct
-- writes away from clients). They are security definer, so the rules below
-- are the gate, not the table policies:
--   - only a dentist (public.is_dentist()) can change a chart
--   - no chart dated after today (Asia/Manila)
--   - a past date is read-only unless the call is a correction, which needs a
--     reason (1-500 characters); the audit log records it as 'correction'
--   - an archived chart cannot be changed until it is restored
--   - recorded_by and updated_by are always the caller (auth.uid())
-- Each function labels its transaction for the audit trigger of part 2
-- (dentrack.change_kind and dentrack.reason, local to the transaction).
--
-- save_tooth_findings keeps its first four arguments, so the current app's
-- calls still match it.

begin;

drop function public.save_tooth_findings(uuid, date, smallint, jsonb);

-- Trimmed reason, or an error when it is missing or too long.
create function public.require_chart_change_reason(p_reason text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_reason = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'The reason can be 500 characters at most' using errcode = '22023';
  end if;
  return v_reason;
end;
$$;

revoke execute on function public.require_chart_change_reason(text) from public, anon, authenticated;

-- Internal: checks the caller may change this patient's chart on this date,
-- labels the change for the audit log, and returns the chart id. A date
-- without a chart gets one, starting as a copy of the newest earlier chart
-- that is not archived (notes are not copied). Clients cannot call it.
create function public.open_dental_chart_for_change(
  p_patient_id uuid,
  p_chart_date date,
  p_is_correction boolean,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
  v_is_past boolean;
  v_kind text;
  v_reason text := '';
  v_chart_id uuid;
  v_archived_at timestamptz;
begin
  if not public.is_dentist() then
    raise exception 'Only a dentist can change dental charts' using errcode = '42501';
  end if;
  if p_chart_date is null or p_chart_date > v_clinic_today then
    raise exception 'A chart cannot be dated in the future' using errcode = '22023';
  end if;

  v_is_past := p_chart_date < v_clinic_today;
  if v_is_past then
    if not coalesce(p_is_correction, false) then
      raise exception 'Past charts are read-only. Use "Edit this date" to correct one.' using errcode = '42501';
    end if;
    v_reason := public.require_chart_change_reason(p_reason);
    v_kind := 'correction';
  else
    v_kind := 'edit';
  end if;

  perform set_config('dentrack.change_kind', v_kind, true);
  perform set_config('dentrack.reason', v_reason, true);

  insert into public.dental_charts (patient_id, chart_date, recorded_by, updated_by)
  values (p_patient_id, p_chart_date, auth.uid(), auth.uid())
  on conflict (patient_id, chart_date) do nothing
  returning id into v_chart_id;

  if v_chart_id is not null then
    perform set_config('dentrack.change_kind', 'carry_forward', true);
    insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
    select v_chart_id, finding.tooth_number, finding.class_id, finding.condition_id
    from public.dental_chart_findings as finding
    where finding.chart_id = (
      select earlier_chart.id
      from public.dental_charts as earlier_chart
      where earlier_chart.patient_id = p_patient_id
        and earlier_chart.chart_date < p_chart_date
        and earlier_chart.archived_at is null
      order by earlier_chart.chart_date desc
      limit 1
    );
    perform set_config('dentrack.change_kind', v_kind, true);
  else
    -- Locks the chart, so two saves on it run one after the other.
    select existing_chart.id, existing_chart.archived_at
    into v_chart_id, v_archived_at
    from public.dental_charts as existing_chart
    where existing_chart.patient_id = p_patient_id
      and existing_chart.chart_date = p_chart_date
    for update;

    if v_archived_at is not null then
      raise exception 'This chart was archived. Restore it before changing it.' using errcode = '42501';
    end if;
  end if;

  return v_chart_id;
end;
$$;

revoke execute on function public.open_dental_chart_for_change(uuid, date, boolean, text) from public, anon, authenticated;

-- Replaces one tooth's findings on one date and returns the whole chart for
-- that date. Only rows that really change are touched, so unchanged
-- findings keep their ids and the audit log lists real changes only.
create function public.save_tooth_findings(
  p_patient_id uuid,
  p_chart_date date,
  p_tooth_number smallint,
  p_findings jsonb,
  p_is_correction boolean default false,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chart_id uuid;
begin
  if p_findings is null or jsonb_typeof(p_findings) <> 'array' then
    raise exception 'p_findings must be a JSON array' using errcode = '22023';
  end if;

  v_chart_id := public.open_dental_chart_for_change(p_patient_id, p_chart_date, p_is_correction, p_reason);

  if jsonb_array_length(p_findings) > 1 and exists (
    select 1
    from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text)
    where sent.condition_id = 'extracted'
  ) then
    raise exception 'An extracted tooth cannot have other findings' using errcode = '22023';
  end if;

  delete from public.dental_chart_findings as finding
  where finding.chart_id = v_chart_id
    and finding.tooth_number = p_tooth_number
    and not exists (
      select 1
      from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text)
      where sent.class_id = finding.class_id
        and sent.condition_id = finding.condition_id
    );

  -- The table's check constraints reject bad tooth / class / condition values.
  insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
  select distinct v_chart_id, p_tooth_number, sent.class_id, sent.condition_id
  from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text)
  on conflict (chart_id, tooth_number, class_id, condition_id) do nothing;

  update public.dental_charts
  set updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id;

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

-- Sets the one note of a visit (empty clears it). Same rules as a tooth save.
create function public.save_chart_notes(
  p_patient_id uuid,
  p_chart_date date,
  p_notes text,
  p_is_correction boolean default false,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chart_id uuid;
  v_notes text;
begin
  v_chart_id := public.open_dental_chart_for_change(p_patient_id, p_chart_date, p_is_correction, p_reason);

  -- The table's check rejects a note over 2000 characters.
  update public.dental_charts
  set notes = nullif(btrim(p_notes), ''), updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id
  returning notes into v_notes;

  return jsonb_build_object('chart_date', to_char(p_chart_date, 'YYYY-MM-DD'), 'notes', v_notes);
end;
$$;

-- Soft delete. The chart keeps its (patient_id, chart_date) key, so its date
-- cannot get a new chart until it is restored. Archived charts are hidden by
-- the app and skipped when a new date copies the previous chart.
create function public.archive_dental_chart(p_patient_id uuid, p_chart_date date, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text;
  v_chart_id uuid;
  v_archived_at timestamptz;
begin
  if not public.is_dentist() then
    raise exception 'Only a dentist can archive dental charts' using errcode = '42501';
  end if;
  v_reason := public.require_chart_change_reason(p_reason);

  select chart.id, chart.archived_at into v_chart_id, v_archived_at
  from public.dental_charts as chart
  where chart.patient_id = p_patient_id and chart.chart_date = p_chart_date
  for update;

  if v_chart_id is null then
    raise exception 'There is no chart on that date' using errcode = 'P0002';
  end if;
  if v_archived_at is not null then
    raise exception 'That chart is already archived' using errcode = '22023';
  end if;

  perform set_config('dentrack.change_kind', 'archive', true);
  perform set_config('dentrack.reason', v_reason, true);

  update public.dental_charts
  set archived_at = now(), archived_by = auth.uid(), updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id;
end;
$$;

create function public.restore_dental_chart(p_patient_id uuid, p_chart_date date, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text;
  v_chart_id uuid;
  v_archived_at timestamptz;
begin
  if not public.is_dentist() then
    raise exception 'Only a dentist can restore dental charts' using errcode = '42501';
  end if;
  v_reason := public.require_chart_change_reason(p_reason);

  select chart.id, chart.archived_at into v_chart_id, v_archived_at
  from public.dental_charts as chart
  where chart.patient_id = p_patient_id and chart.chart_date = p_chart_date
  for update;

  if v_chart_id is null then
    raise exception 'There is no chart on that date' using errcode = 'P0002';
  end if;
  if v_archived_at is null then
    raise exception 'That chart is not archived' using errcode = '22023';
  end if;

  perform set_config('dentrack.change_kind', 'restore', true);
  perform set_config('dentrack.reason', v_reason, true);

  update public.dental_charts
  set archived_at = null, archived_by = null, updated_at = now(), updated_by = auth.uid()
  where id = v_chart_id;
end;
$$;

-- Display names of staff members (for "charted by" in the visit timeline),
-- and nothing else: no role, photo or email. staff_profiles itself stays
-- readable only to its own owner. At most 200 ids per call.
create function public.staff_display_names(p_user_ids uuid[])
returns table (user_id uuid, full_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Only clinic staff can see staff names' using errcode = '42501';
  end if;
  if cardinality(p_user_ids) > 200 then
    raise exception 'At most 200 ids per call' using errcode = '22023';
  end if;

  return query
  select profile.user_id, profile.full_name
  from public.staff_profiles as profile
  where profile.user_id = any(p_user_ids);
end;
$$;

revoke execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, boolean, text) from public, anon;
grant execute on function public.save_tooth_findings(uuid, date, smallint, jsonb, boolean, text) to authenticated;
revoke execute on function public.save_chart_notes(uuid, date, text, boolean, text) from public, anon;
grant execute on function public.save_chart_notes(uuid, date, text, boolean, text) to authenticated;
revoke execute on function public.archive_dental_chart(uuid, date, text) from public, anon;
grant execute on function public.archive_dental_chart(uuid, date, text) to authenticated;
revoke execute on function public.restore_dental_chart(uuid, date, text) from public, anon;
grant execute on function public.restore_dental_chart(uuid, date, text) to authenticated;
revoke execute on function public.staff_display_names(uuid[]) from public, anon;
grant execute on function public.staff_display_names(uuid[]) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Undo (run by hand; undo part 4 first if it was run). Charts saved meanwhile
-- are kept; only the functions change back.
-- begin;
-- drop function public.staff_display_names(uuid[]);
-- drop function public.restore_dental_chart(uuid, date, text);
-- drop function public.archive_dental_chart(uuid, date, text);
-- drop function public.save_chart_notes(uuid, date, text, boolean, text);
-- drop function public.save_tooth_findings(uuid, date, smallint, jsonb, boolean, text);
-- drop function public.open_dental_chart_for_change(uuid, date, boolean, text);
-- drop function public.require_chart_change_reason(text);
-- Then re-run the "create function public.save_tooth_findings" statement and
-- its revoke / grant from 20261204120000_dental_charts_per_date.sql unchanged.
-- notify pgrst, 'reload schema';
-- commit;
