-- save_tooth_findings rejects a tooth number that is not a real FDI tooth
-- before it creates a chart.
--
-- Why: the table's tooth_number check only runs at the final insert. When
-- p_findings is an empty array there is no final insert, so a call with,
-- say, tooth 99 and [] got past every check and created an empty chart for
-- that date. Now the number is checked up front.
--
-- Only the tooth-number check below is new. Everything else in the function
-- is unchanged from 20261206120000_dental_chart_baby_teeth.sql. Same
-- signature, so create or replace keeps it a single function.

begin;

-- Saves one tooth's findings on one chart date and returns the whole chart.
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

  -- This list mirrors the dental_chart_findings_tooth_number_check
  -- constraint (20261206120000_dental_chart_baby_teeth.sql); keep the two
  -- in step. The constraint alone is not enough: with an empty p_findings
  -- array nothing is inserted, so a number like 99 used to pass, create
  -- a chart for the date and copy only the baby-teeth marks into it.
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
-- Re-run the save_tooth_findings statement from
-- 20261206120000_dental_chart_baby_teeth.sql unchanged, i.e. the function
-- above WITHOUT the "p_tooth_number not in (...)" check and its comment,
-- then repeat the revoke / grant lines:
--
-- create or replace function public.save_tooth_findings(
--   p_patient_id uuid,
--   p_chart_date date,
--   p_tooth_number smallint,
--   p_findings jsonb
-- )
-- returns jsonb
-- language plpgsql
-- security invoker
-- set search_path = public
-- as $$
-- declare
--   v_chart_id uuid;
--   v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
-- begin
--   if not public.is_staff() then
--     raise exception 'Only clinic staff can save chart findings';
--   end if;
--
--   if p_chart_date is null or p_chart_date > v_clinic_today then
--     raise exception 'A chart cannot be dated in the future';
--   end if;
--
--   if p_tooth_number is null then
--     raise exception 'p_tooth_number is required';
--   end if;
--
--   if p_findings is null or jsonb_typeof(p_findings) <> 'array' then
--     raise exception 'p_findings must be a JSON array';
--   end if;
--
--   insert into public.dental_charts (patient_id, chart_date)
--   values (p_patient_id, p_chart_date)
--   on conflict (patient_id, chart_date) do nothing
--   returning id into v_chart_id;
--
--   if v_chart_id is not null then
--     insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
--     select v_chart_id, finding.tooth_number, finding.class_id, finding.condition_id
--     from public.dental_chart_findings as finding
--     where finding.chart_id = (
--       select earlier_chart.id
--       from public.dental_charts as earlier_chart
--       where earlier_chart.patient_id = p_patient_id
--         and earlier_chart.chart_date < p_chart_date
--       order by earlier_chart.chart_date desc
--       limit 1
--     )
--       and (finding.tooth_number >= 51) = (p_tooth_number >= 51);
--   else
--     select existing_chart.id into v_chart_id
--     from public.dental_charts as existing_chart
--     where existing_chart.patient_id = p_patient_id
--       and existing_chart.chart_date = p_chart_date;
--   end if;
--
--   delete from public.dental_chart_findings
--   where chart_id = v_chart_id and tooth_number = p_tooth_number;
--
--   insert into public.dental_chart_findings (chart_id, tooth_number, class_id, condition_id)
--   select v_chart_id, p_tooth_number, sent.class_id, sent.condition_id
--   from jsonb_to_recordset(p_findings) as sent(class_id text, condition_id text);
--
--   update public.dental_charts set updated_at = now() where id = v_chart_id;
--
--   return jsonb_build_object(
--     'chart_date', to_char(p_chart_date, 'YYYY-MM-DD'),
--     'findings', coalesce(
--       (
--         select jsonb_agg(
--           jsonb_build_object(
--             'id', finding.id,
--             'tooth_number', finding.tooth_number,
--             'class_id', finding.class_id,
--             'condition_id', finding.condition_id
--           )
--           order by finding.tooth_number, finding.class_id, finding.condition_id
--         )
--         from public.dental_chart_findings as finding
--         where finding.chart_id = v_chart_id
--       ),
--       '[]'::jsonb
--     )
--   );
-- end;
-- $$;
--
-- revoke execute on function public.save_tooth_findings(uuid, date, smallint, jsonb) from public, anon;
-- grant execute on function public.save_tooth_findings(uuid, date, smallint, jsonb) to authenticated;

-- TEST (after applying; everything is rolled back, nothing is saved).
-- Replace <test-staff uuid> with the auth user id of the test staff account.
-- A random patient id makes every call that gets past the checks fail on the
-- dental_charts patient foreign key, so no chart row can be created.
--
-- begin;
-- select set_config('request.jwt.claims', '{"sub":"<test-staff uuid>","role":"authenticated"}', true);
-- set local role authenticated;
-- do $test$
-- declare
--   v_today date := (now() at time zone 'Asia/Manila')::date;
--   v_tooth smallint;
--   v_message text;
-- begin
--   -- Not real teeth: each must fail with exactly the new message.
--   foreach v_tooth in array array[99, 19, 0, -11, 56, 86]::smallint[] loop
--     begin
--       perform public.save_tooth_findings(gen_random_uuid(), v_today, v_tooth, '[]'::jsonb);
--       raise exception 'tooth % was accepted', v_tooth;
--     exception when others then
--       get stacked diagnostics v_message = message_text;
--       if v_message <> format('p_tooth_number %s is not a valid FDI tooth number', v_tooth) then
--         raise exception 'tooth %: unexpected error: %', v_tooth, v_message;
--       end if;
--     end;
--   end loop;
--
--   -- Real teeth (baby 51, adult 18): get past the check and fail only on
--   -- the made-up patient id.
--   foreach v_tooth in array array[51, 18]::smallint[] loop
--     begin
--       perform public.save_tooth_findings(gen_random_uuid(), v_today, v_tooth, '[]'::jsonb);
--       raise exception 'tooth % saved for a patient that does not exist', v_tooth;
--     exception when foreign_key_violation then
--       null; -- expected
--     end;
--   end loop;
--
--   raise notice 'save_tooth_findings tooth number test passed';
-- end;
-- $test$;
-- rollback;
