-- Add Patient: a duplicate check on name + date of birth instead of a unique
-- email.
--
-- 1. patients.email is no longer unique (families share one address). A
--    plain index stays for the email lookups in confirm_appointment_request.
-- 2. create_patient_checked: the one way the app creates a patient. It looks
--    for patients with the same name (spaces trimmed and collapsed, case
--    ignored) and the same date of birth. Sex is not compared. If there is a
--    match staff haven't seen yet, nothing is saved and the matches are
--    returned, so the form can ask "Is this the same person?". Otherwise the
--    patient and their medical history are saved together (one transaction).
-- 3. update_patient_from_intake: "Update existing record" in that pop-up.
--    Updates the chosen patient in place (same id, so visits, charts and
--    treatment records stay attached) and adds the intake's medical history
--    as a new entry.
--
-- No unique rule on name + date of birth: twins and namesakes are real, and
-- "Create separate record" must stay possible.
--
-- Both functions run as the signed-in staff member (security invoker), so
-- the staff-only RLS policies on patients and patient_medical_history still
-- decide what they may read and write.

begin;

alter table public.patients drop constraint patients_email_key;
create index patients_email_idx on public.patients (email);

-- "  Maria   SANTOS " -> "maria santos". Used on both sides of the match.
create or replace function public.patient_name_key(p_name text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
$function$;

-- p_patient: the patients row as the form builds it (id, full_name, email,
--   age, date_of_birth, sex, contact_number, address, occupation,
--   civil_status, nationality, religion). The id is made by the page, so a
--   retried save of the same form can be recognised.
-- p_history: the patient_medical_history row (its patient_id is ignored).
-- p_confirmed_ids: patients staff already saw in the pop-up and chose
--   "Create separate record" for.
-- Returns {status: "created", id, patient_id} or {status: "matches", matches}.
create or replace function public.create_patient_checked(
  p_patient jsonb,
  p_history jsonb,
  p_confirmed_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  v_id uuid := (p_patient->>'id')::uuid;
  v_name text := btrim(coalesce(p_patient->>'full_name', ''));
  v_birth_date date := (p_patient->>'date_of_birth')::date;
  v_name_key text := public.patient_name_key(p_patient->>'full_name');
  v_record_number text;
  v_matches jsonb;
  v_has_new_match boolean;
begin
  if v_id is null then
    raise exception 'A patient id is required';
  end if;
  if v_name_key = '' then
    raise exception 'Full name is required';
  end if;

  -- The same form saved again (a retry after a lost reply): it is already
  -- done, patient and history together, so report it instead of erroring.
  select patient_id into v_record_number from public.patients where id = v_id;
  if found then
    return jsonb_build_object('status', 'created', 'id', v_id, 'patient_id', v_record_number);
  end if;

  -- Two staff saving the same person at the same moment: the second waits
  -- here until the first commits, then its check below sees the first one's
  -- record. The lock is released at commit or rollback.
  perform pg_advisory_xact_lock(
    hashtextextended('patients:' || v_name_key || ':' || coalesce(v_birth_date::text, ''), 0));

  select coalesce(jsonb_agg(to_jsonb(m) order by m.archived_at is not null, m.created_at), '[]'::jsonb),
         coalesce(bool_or(not (m.id = any(coalesce(p_confirmed_ids, '{}')))), false)
    into v_matches, v_has_new_match
    from (
      select id, patient_id, full_name, date_of_birth, sex, email, contact_number, address,
             occupation, civil_status, nationality, religion, archived_at, created_at
        from public.patients
       where date_of_birth = v_birth_date
         and public.patient_name_key(full_name) = v_name_key
    ) as m;

  -- Every match already confirmed as a different person: save. A match
  -- staff haven't seen (say, saved by a colleague meanwhile) asks again,
  -- listing all of them.
  if v_has_new_match then
    return jsonb_build_object('status', 'matches', 'matches', v_matches);
  end if;

  insert into public.patients (
    id, full_name, email, age, date_of_birth, sex, contact_number, address,
    occupation, civil_status, nationality, religion
  )
  select v_id, v_name, r.email, r.age, r.date_of_birth, r.sex, r.contact_number,
         r.address, r.occupation, r.civil_status, r.nationality, r.religion
    from jsonb_populate_record(null::public.patients, p_patient) as r
  returning patient_id into v_record_number;

  insert into public.patient_medical_history (
    patient_id, chief_complaint, present_illness, conditions, takes_medication,
    medication_details, gums_bleed, smokes, sticks_per_day, has_allergies,
    allergy_details, had_prophylaxis, prophylaxis_when, had_extraction,
    extraction_when, denture_type
  )
  select v_id, r.chief_complaint, r.present_illness, coalesce(r.conditions, '{}'),
         r.takes_medication, r.medication_details, r.gums_bleed, r.smokes,
         r.sticks_per_day, r.has_allergies, r.allergy_details, r.had_prophylaxis,
         r.prophylaxis_when, r.had_extraction, r.extraction_when, r.denture_type
    from jsonb_populate_record(null::public.patient_medical_history, p_history) as r;

  return jsonb_build_object('status', 'created', 'id', v_id, 'patient_id', v_record_number);
end;
$function$;

-- "Update existing record". Name and date of birth are not changed (they
-- matched). Every other detail: a new non-empty value replaces the old one;
-- a blank leaves it as it was. Sex is filled in when the record has none,
-- and replaced only when staff ticked the box (p_replace_sex).
-- p_restore: un-archive an archived record.
-- TP007 (our own code): the record was deleted meanwhile.
create or replace function public.update_patient_from_intake(
  p_patient_id uuid,
  p_patient jsonb,
  p_history jsonb,
  p_restore boolean default false,
  p_replace_sex boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  v_new public.patients := jsonb_populate_record(null::public.patients, p_patient);
  v_was_archived boolean;
  v_record_number text;
begin
  select archived_at is not null into v_was_archived
    from public.patients where id = p_patient_id for update;
  if not found then
    raise exception 'Patient % no longer exists', p_patient_id using errcode = 'TP007';
  end if;

  update public.patients
     set email = coalesce(nullif(btrim(v_new.email), ''), email),
         contact_number = coalesce(nullif(btrim(v_new.contact_number), ''), contact_number),
         address = coalesce(nullif(btrim(v_new.address), ''), address),
         occupation = coalesce(nullif(btrim(v_new.occupation), ''), occupation),
         civil_status = coalesce(nullif(v_new.civil_status, ''), civil_status),
         nationality = coalesce(nullif(btrim(v_new.nationality), ''), nationality),
         religion = coalesce(nullif(btrim(v_new.religion), ''), religion),
         sex = case
                 when sex is null then nullif(v_new.sex, '')
                 when p_replace_sex and nullif(v_new.sex, '') is not null then v_new.sex
                 else sex
               end,
         archived_at = case when p_restore then null else archived_at end
   where id = p_patient_id
  returning patient_id into v_record_number;

  insert into public.patient_medical_history (
    patient_id, chief_complaint, present_illness, conditions, takes_medication,
    medication_details, gums_bleed, smokes, sticks_per_day, has_allergies,
    allergy_details, had_prophylaxis, prophylaxis_when, had_extraction,
    extraction_when, denture_type
  )
  select p_patient_id, r.chief_complaint, r.present_illness, coalesce(r.conditions, '{}'),
         r.takes_medication, r.medication_details, r.gums_bleed, r.smokes,
         r.sticks_per_day, r.has_allergies, r.allergy_details, r.had_prophylaxis,
         r.prophylaxis_when, r.had_extraction, r.extraction_when, r.denture_type
    from jsonb_populate_record(null::public.patient_medical_history, p_history) as r;

  return jsonb_build_object(
    'id', p_patient_id,
    'patient_id', v_record_number,
    'restored', p_restore and v_was_archived
  );
end;
$function$;

revoke all on function public.create_patient_checked(jsonb, jsonb, uuid[]) from public, anon;
grant execute on function public.create_patient_checked(jsonb, jsonb, uuid[]) to authenticated, service_role;
revoke all on function public.update_patient_from_intake(uuid, jsonb, jsonb, boolean, boolean) from public, anon;
grant execute on function public.update_patient_from_intake(uuid, jsonb, jsonb, boolean, boolean) to authenticated, service_role;

commit;

-- ROLLBACK (by hand; fails if two patients now share an email):
--   drop function public.update_patient_from_intake(uuid, jsonb, jsonb, boolean, boolean);
--   drop function public.create_patient_checked(jsonb, jsonb, uuid[]);
--   drop function public.patient_name_key(text);
--   drop index public.patients_email_idx;
--   alter table public.patients add constraint patients_email_key unique (email);
