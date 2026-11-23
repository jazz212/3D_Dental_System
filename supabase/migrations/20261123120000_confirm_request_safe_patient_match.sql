-- Fixes two problems in confirm_appointment_request (20261110140000):
--
-- 1. It linked a request to a patient by email alone. A parent who books for
--    their child with their own email got the child's visit (and later its
--    treatment record) on the parent's chart. An email match now also needs
--    the same name, and the same birth date when both have one. If the email
--    belongs to someone else, a new record is created without an email,
--    because patients.email is unique. The request row keeps the email, so
--    the confirmation email still goes out.
--
-- 2. It re-activated an archived patient without telling staff. It now
--    returns whether that happened, so the app can say so.
--
-- The return type changes from uuid to jsonb, which Postgres can't do with
-- "create or replace", so the function is dropped and created again. A new
-- function is executable by PUBLIC by default; the grants at the end put back
-- what the old one had (authenticated and service_role only).

drop function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone);

create function public.confirm_appointment_request(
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
  v_email_used_by_someone_else boolean := false;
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

  -- Same email AND same person. Emails are stored lowercased already
  -- (submit_appointment_request, the app); names are compared ignoring
  -- case and outer spaces. A birth date only rules a match out when both
  -- sides have one and they differ.
  select id into v_patient_id
    from public.patients
   where email = v_request.requester_email
     and lower(trim(full_name)) = lower(trim(v_request.requester_full_name))
     and (date_of_birth is null
          or v_request.requester_date_of_birth is null
          or date_of_birth = v_request.requester_date_of_birth)
   limit 1;

  if v_patient_id is null then
    -- The email is on file but for a different person (for example the
    -- parent of the child being booked).
    select exists (
      select 1 from public.patients where email = v_request.requester_email
    ) into v_email_used_by_someone_else;
  end if;

  -- A returning patient who used a different email: same name and birth date.
  if v_patient_id is null and v_request.requester_date_of_birth is not null then
    select id into v_patient_id
      from public.patients
     where lower(trim(full_name)) = lower(trim(v_request.requester_full_name))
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
      case when v_email_used_by_someone_else then null else v_request.requester_email end,
      v_request.requester_date_of_birth,
      v_request.requester_age
    )
    returning id into v_patient_id;
  else
    -- A patient who books again is active again; staff are told (below).
    update public.patients
       set archived_at = null
     where id = v_patient_id
       and archived_at is not null;
    v_patient_reactivated := found;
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

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'patient_reactivated', v_patient_reactivated
  );
end;
$$;

revoke all on function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone) from public, anon;
grant execute on function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone) to authenticated, service_role;

-- Undo (run by hand if this migration has to be rolled back), then put back
-- the app code that reads the result as a plain booking id
-- (lib/appointmentRequests.js):
-- drop function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone);
-- Then run the "create or replace function" statement from
-- 20261110140000_confirm_request_links_patient.sql unchanged, and then:
-- revoke all on function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone) from public, anon;
-- grant execute on function public.confirm_appointment_request(uuid, date, time without time zone, time without time zone) to authenticated, service_role;
