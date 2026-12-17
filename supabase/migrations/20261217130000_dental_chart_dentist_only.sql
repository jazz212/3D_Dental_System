-- Only a dentist can change a 3D dental chart; other staff can view it.
--
-- Before this, any staff account could change today's chart and only a
-- correction to a past chart needed a dentist. Every chart save
-- (save_tooth_findings and save_chart_note) goes through
-- chart_id_for_change, so the rule is changed in that one place.
-- Viewing charts (the select policies) and appointments stay as they are.
--
-- The function is the same as in 20261213120000_dental_chart_corrections.sql
-- except for the check marked "CHANGED" and the past-date dentist check,
-- which the new one covers.

begin;

create or replace function public.chart_id_for_change(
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
  -- CHANGED: was is_staff(). is_dentist() also requires a staff row.
  if not public.is_dentist() then
    raise exception 'Only a dentist can change dental charts';
  end if;

  if p_chart_date is null then
    raise exception 'A chart date is required';
  end if;

  if p_chart_date > v_clinic_today then
    raise exception 'A chart cannot be dated in the future';
  end if;

  if p_chart_date < v_clinic_today then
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

commit;

-- ROLLBACK (by hand): re-run the chart_id_for_change function from
-- 20261213120000_dental_chart_corrections.sql as "create or replace".
