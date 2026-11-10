-- Confirming an online request used to create a booking with no patient_id,
-- so the visit never showed on anyone's patient record and staff re-typed
-- the person into Add Patient later. The request already carries name,
-- email, birth date and age, so the function now finds the patient (or
-- creates a basic record) and links both the request and the booking to it.
create or replace function public.confirm_appointment_request(
  p_request_id uuid,
  p_appointment_date date,
  p_start_time time without time zone,
  p_end_time time without time zone
)
returns uuid
language plpgsql
set search_path to ''
as $$
declare
  v_request public.appointments%rowtype;
  v_patient_id uuid;
  v_booking_id uuid;
begin
  -- Runs as the caller, so the existing staff-only RLS policies decide what
  -- it may touch. One plpgsql call is one transaction: if anything below
  -- fails, this update is rolled back too.
  -- The "still requested" filter plus the row lock this update takes means
  -- only one of two staff confirming at once gets past this point.
  update public.appointments
     set status = 'confirmed'
   where id = p_request_id
     and status = 'requested'
  returning * into v_request;

  if not found then
    -- TP001 is our own code; the app maps it to "already handled".
    raise exception 'Request % was no longer pending', p_request_id
      using errcode = 'TP001';
  end if;

  -- Email is unique on patients, so it is the strongest match. Both sides
  -- are stored lowercased already (submit_appointment_request, the app).
  select id into v_patient_id
    from public.patients
   where email = v_request.requester_email
   limit 1;

  -- A returning patient who used a different email: same name and birth date.
  if v_patient_id is null and v_request.requester_date_of_birth is not null then
    select id into v_patient_id
      from public.patients
     where lower(full_name) = lower(v_request.requester_full_name)
       and date_of_birth = v_request.requester_date_of_birth
     order by created_at
     limit 1;
  end if;

  if v_patient_id is null then
    -- Basic record only; intake (history, exam) is done at the visit.
    -- patient_id ("0001-2026") is assigned by the assign_patient_id trigger.
    insert into public.patients (full_name, email, date_of_birth, age)
    values (
      v_request.requester_full_name,
      v_request.requester_email,
      v_request.requester_date_of_birth,
      v_request.requester_age
    )
    returning id into v_patient_id;
  else
    -- A patient who books again is active again.
    update public.patients
       set archived_at = null
     where id = v_patient_id
       and archived_at is not null;
  end if;

  update public.appointments
     set patient_id = v_patient_id
   where id = p_request_id;

  -- An overlap (23P01, from appointment_details_no_overlap) or end <= start
  -- (23514) raises here and rolls back everything above.
  insert into public.appointment_details
    (patient_id, patient_name, appointment_date, start_time, end_time, service, notes)
  values
    (v_patient_id, v_request.requester_full_name, p_appointment_date, p_start_time, p_end_time,
     v_request.reason, v_request.notes)
  returning id into v_booking_id;

  return v_booking_id;
end;
$$;

-- Undo (run by hand if this migration has to be rolled back): restores the
-- previous body, which did not touch public.patients.
-- create or replace function public.confirm_appointment_request(
--   p_request_id uuid, p_appointment_date date,
--   p_start_time time without time zone, p_end_time time without time zone
-- ) returns uuid language plpgsql set search_path to '' as $$
-- declare
--   v_request public.appointments%rowtype;
--   v_booking_id uuid;
-- begin
--   update public.appointments set status = 'confirmed'
--    where id = p_request_id and status = 'requested'
--   returning * into v_request;
--   if not found then
--     raise exception 'Request % was no longer pending', p_request_id using errcode = 'TP001';
--   end if;
--   insert into public.appointment_details
--     (patient_name, appointment_date, start_time, end_time, service, notes)
--   values
--     (v_request.requester_full_name, p_appointment_date, p_start_time, p_end_time,
--      v_request.reason, v_request.notes)
--   returning id into v_booking_id;
--   return v_booking_id;
-- end;
-- $$;
