-- Patient records are now made only by the intake form (Add Patient), so
-- that someone who books but never comes doesn't leave a record behind.
--
-- Confirming an online request still links a RETURNING patient (same email
-- and same person, or same name and birth date), and still tells staff when
-- that patient was archived and is now active again. For a new person it no
-- longer creates a basic record: the booking is saved with no patient, and
-- the patient is registered at intake when staff mark the visit completed.
--
-- Same arguments and return type as 20261123120000, so "create or replace"
-- is enough and the existing grants (authenticated, service_role) stay.

create or replace function public.confirm_appointment_request(
  p_request_id uuid,
  p_appointment_date date,
  p_start_time time without time zone,
  p_end_time time without time zone
)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  v_request public.appointments%rowtype;
  v_patient_id uuid;
  v_patient_reactivated boolean := false;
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

  -- Same email AND same person. Email alone isn't enough: a parent may book
  -- for their child with their own email. Names are compared ignoring case
  -- and outer spaces; a birth date only rules a match out when both sides
  -- have one and they differ.
  select id into v_patient_id
    from public.patients
   where email = v_request.requester_email
     and lower(trim(full_name)) = lower(trim(v_request.requester_full_name))
     and (date_of_birth is null
          or v_request.requester_date_of_birth is null
          or date_of_birth = v_request.requester_date_of_birth)
   limit 1;

  -- A returning patient who used a different email: same name and birth date.
  if v_patient_id is null and v_request.requester_date_of_birth is not null then
    select id into v_patient_id
      from public.patients
     where lower(trim(full_name)) = lower(trim(v_request.requester_full_name))
       and date_of_birth = v_request.requester_date_of_birth
     order by created_at
     limit 1;
  end if;

  -- No match: a new person. Nothing is created here; v_patient_id stays null
  -- and the booking below is saved without a patient.
  if v_patient_id is not null then
    -- A patient who books again is active again; staff are told (below).
    update public.patients
       set archived_at = null
     where id = v_patient_id
       and archived_at is not null;
    v_patient_reactivated := found;

    update public.appointments
       set patient_id = v_patient_id
     where id = p_request_id;
  end if;

  -- An overlap (23P01, from appointment_details_no_overlap) or end <= start
  -- (23514) raises here and rolls back everything above.
  insert into public.appointment_details
    (patient_id, patient_name, appointment_date, start_time, end_time, service, notes)
  values
    (v_patient_id, v_request.requester_full_name, p_appointment_date, p_start_time, p_end_time,
     v_request.reason, v_request.notes)
  returning id into v_booking_id;

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'patient_reactivated', v_patient_reactivated
  );
end;
$$;

-- Undo (run by hand if this migration has to be rolled back): run the
-- "create function" statement from
-- 20261123120000_confirm_request_safe_patient_match.sql, written as
-- "create or replace function" (same arguments and return type, so no drop
-- is needed and the grants stay). That version creates a basic patient for
-- a new person again.
