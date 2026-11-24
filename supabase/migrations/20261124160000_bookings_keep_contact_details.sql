-- Details typed at booking reach the patient form, so nobody types them twice.
--
-- Before this, confirming an online request copied only the name, date,
-- times, reason and notes onto the booking. The email and birth date the
-- patient typed stayed on the request, which no staff screen shows once it
-- is confirmed, and the online form asked for no phone number at all. So
-- staff had no way to reach a first-time online patient, and the intake
-- form made them ask again for details the patient had already given.
--
-- 1. Online requests must include a mobile number, so the clinic can call
--    or text. Mobile only (09 + 9 digits, or +639 + 9 digits); spaces,
--    dashes, dots and brackets in between are ignored, as in
--    20261124150000_contact_number_format.sql.
-- 2. A booking can hold the patient's email and birth date until intake
--    puts them on a patient record. Staff bookings may fill the email;
--    confirmed online requests fill both.
-- 3. Confirming a request copies its mobile number, email and birth date
--    onto the booking.
-- Checked on 2026-11-24: 1 request and 0 bookings exist, so there is
-- nothing to copy over for older rows.

-- 1. The mobile number on online requests. The column allows null because
--    the request already saved has none; submit_appointment_request (below)
--    is what makes it required for every new request.
alter table public.appointments
  add column requester_contact_number text;

alter table public.appointments
  add constraint appointments_requester_contact_number_format
  check (
    requester_contact_number is null
    or regexp_replace(requester_contact_number, '[[:space:]().-]', '', 'g') ~ '^(09[0-9]{9}|\+639[0-9]{9})$'
  );

-- 2. Email and birth date on bookings. Empty is allowed, like
--    contact_number: walk-ins and phone bookings often have no email.
alter table public.appointment_details
  add column email text,
  add column date_of_birth date;

alter table public.appointment_details
  add constraint appointment_details_email_format
  check (
    email is null
    or btrim(email) = ''
    or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  );

-- 3. Online requests: the same checks as 20261124130000, plus the mobile
--    number. The signature changes, so the old version is dropped first
--    (create or replace would leave both versions side by side).
--    p_contact_number defaults to null only so that an older copy of the
--    website, which doesn't send it, still reaches this function and gets
--    the "mobile number is required" message instead of a technical error.
drop function if exists public.submit_appointment_request(text, text, integer, date, date, text, text, text);

create function public.submit_appointment_request(
  p_full_name text,
  p_email text,
  p_age integer,
  p_date_of_birth date,
  p_preferred_date date,
  p_preferred_time_window text,
  p_reason text,
  p_notes text,
  p_contact_number text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_appointment_id uuid;
  v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
  v_clinic_time time := (now() at time zone 'Asia/Manila')::time;
  v_email text := lower(btrim(p_email));
  v_contact_number text := btrim(p_contact_number);
  v_age integer;
  v_is_open boolean;
  v_close_time time;
  v_window_end time;
begin
  if p_full_name is null or btrim(p_full_name) = '' then
    raise exception 'Full name is required';
  end if;

  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'A valid email address is required';
  end if;

  if v_contact_number is null or v_contact_number = '' then
    raise exception 'A mobile number is required so we can reach you';
  end if;

  if regexp_replace(v_contact_number, '[[:space:]().-]', '', 'g') !~ '^(09[0-9]{9}|\+639[0-9]{9})$' then
    raise exception 'Enter a mobile number, e.g. 0917 123 4567';
  end if;

  if p_date_of_birth is not null and p_date_of_birth > v_clinic_today then
    raise exception 'Date of birth can''t be in the future';
  end if;

  v_age := case
    when p_date_of_birth is not null
      then extract(year from age(v_clinic_today, p_date_of_birth))::integer
    else p_age
  end;

  if v_age is not null and (v_age < 0 or v_age > 120) then
    raise exception 'Age must be between 0 and 120';
  end if;

  if p_preferred_date is null or p_preferred_date < v_clinic_today then
    raise exception 'Preferred date must be today or a future date';
  end if;

  select hours.is_open, hours.close_time
    into v_is_open, v_close_time
    from public.clinic_hours_for(p_preferred_date) as hours;

  if not coalesce(v_is_open, false) then
    raise exception 'The clinic is closed on that day. Please choose another date.';
  end if;

  if p_preferred_date = v_clinic_today and v_clinic_time >= v_close_time then
    raise exception 'The clinic has closed for today. Please choose another date.';
  end if;

  if p_reason is null or btrim(p_reason) = '' or exists (
    select 1
    from unnest(string_to_array(p_reason, ', ')) as r(item)
    where r.item not in (
      'General Checkup & Cleaning',
      'Teeth Whitening',
      'Dental Filling',
      'Root Canal Treatment',
      'Tooth Extraction',
      'Braces / Orthodontics Consultation',
      'Dental Implant Consultation',
      'Other / Not Sure'
    )
  ) then
    raise exception 'Invalid reason for visit';
  end if;

  if p_preferred_time_window is not null and p_preferred_time_window not in (
    'Morning (9:00 AM - 11:00 AM)',
    'Midday (11:00 AM - 2:00 PM)',
    'Afternoon (2:00 PM - 5:00 PM)'
  ) then
    raise exception 'Invalid preferred time window';
  end if;

  v_window_end := case p_preferred_time_window
    when 'Morning (9:00 AM - 11:00 AM)' then time '11:00'
    when 'Midday (11:00 AM - 2:00 PM)' then time '14:00'
    when 'Afternoon (2:00 PM - 5:00 PM)' then time '17:00'
  end;

  if p_preferred_date = v_clinic_today and v_window_end is not null and v_clinic_time >= v_window_end then
    raise exception 'That time window has already passed today. Please choose a later window or another date.';
  end if;

  if (
    select count(*) from public.appointments
    where requester_email = v_email
      and created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'We already have several requests from this email. Please wait for our reply, or call the clinic.';
  end if;

  if (
    select count(*) from public.appointments
    where created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'We''re receiving a lot of requests right now. Please call the clinic to book.';
  end if;

  insert into public.appointments (
    requester_full_name, requester_email, requester_contact_number, requester_age,
    requester_date_of_birth, preferred_date, preferred_time_window, reason, notes, status
  )
  values (
    btrim(p_full_name),
    v_email,
    v_contact_number,
    v_age,
    p_date_of_birth,
    p_preferred_date,
    p_preferred_time_window,
    p_reason,
    nullif(btrim(coalesce(p_notes, '')), ''),
    'requested'
  )
  returning id into v_appointment_id;

  return v_appointment_id;
end;
$function$;

-- The same rights as the version dropped above: anyone (signed in or not)
-- can send a request.
revoke all on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text) from public;
grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text)
  to anon, authenticated, service_role;

-- 4. Confirming a request: unchanged from 20261124120000 except that the
--    booking now also gets the request's mobile number, email and birth
--    date. Same signature, so create or replace keeps its rights.
create or replace function public.confirm_appointment_request(
  p_request_id uuid,
  p_appointment_date date,
  p_start_time time without time zone,
  p_end_time time without time zone
)
returns jsonb
language plpgsql
set search_path to ''
as $function$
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

  -- The request's contact details go onto the booking, so staff can reach a
  -- first-time patient and intake starts with what they already typed.
  -- An overlap (23P01, from appointment_details_no_overlap) or end <= start
  -- (23514) raises here and rolls back everything above.
  insert into public.appointment_details
    (patient_id, patient_name, contact_number, email, date_of_birth,
     appointment_date, start_time, end_time, service, notes)
  values
    (v_patient_id, v_request.requester_full_name, v_request.requester_contact_number,
     v_request.requester_email, v_request.requester_date_of_birth,
     p_appointment_date, p_start_time, p_end_time, v_request.reason, v_request.notes)
  returning id into v_booking_id;

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'patient_reactivated', v_patient_reactivated
  );
end;
$function$;

-- Undo (run by hand if this migration has to be rolled back), in this order:
-- 1. Re-run the confirm_appointment_request statement from
--    20261124120000_confirm_request_no_new_patient.sql unchanged.
-- 2. drop function if exists public.submit_appointment_request(text, text, integer, date, date, text, text, text, text);
--    then re-run the submit_appointment_request statement (section 5) from
--    20261124130000_bookings_follow_clinic_hours.sql unchanged, and:
--    grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text)
--      to anon, authenticated, service_role;
-- 3. alter table public.appointment_details
--      drop constraint if exists appointment_details_email_format,
--      drop column if exists email,
--      drop column if exists date_of_birth;
-- 4. alter table public.appointments
--      drop constraint if exists appointments_requester_contact_number_format,
--      drop column if exists requester_contact_number;
