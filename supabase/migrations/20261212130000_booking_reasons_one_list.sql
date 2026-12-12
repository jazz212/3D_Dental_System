-- Fixes "Invalid reason for visit" for the new reasons on the booking form.
--
-- Two places in the database each had their own copy of the old 8 reasons:
--   * the appointments_reason_check constraint on appointments.reason
--     (made outside the migration files, so no earlier migration shows it)
--   * the whitelist inside submit_appointment_request
-- Both now use one list, public.allowed_booking_reasons(), the database's
-- copy of BOOKING_REASONS in lib/bookingReasons.js
-- (lib/bookingReasons.test.mjs checks the two match).
--
-- Every old reason is still in the list, so all saved appointments still
-- pass the check. appointments.reason stays text: the chosen reasons are
-- joined with ", ", so no reason may contain ", ".
--
-- submit_appointment_request is unchanged from
-- 20261209120000_request_age_leap_day.sql except for the reason check. It
-- also replaces the version in 20261212120000, which only updated the
-- function and so wasn't enough on its own.
--
-- Safe to run more than once: create or replace, and the constraint is
-- dropped (if there) and added again.
--
-- To add a reason later: add it to lib/bookingReasons.js, then in a new
-- migration create or replace allowed_booking_reasons() with it added.
-- Never remove one, or saved appointments with it would fail the check.

begin;

create or replace function public.allowed_booking_reasons()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'General Checkup & Cleaning',
    'Dental Filling',
    'Tooth Extraction',
    'Wisdom Tooth Surgery',
    'Root Canal Treatment',
    'Veneers / Crowns & Bridges',
    'Complete & Partial Dentures',
    'Braces / Orthodontics Consultation',
    'Dental Implant Consultation',
    'Teeth Whitening',
    'X-Ray Services',
    'Other / Not Sure'
  ]::text[]
$$;

grant execute on function public.allowed_booking_reasons() to anon, authenticated, service_role;

-- Same rule as before (not blank, and every reason in the list; a null
-- reason passes, as it did), now with the one list.
alter table public.appointments drop constraint if exists appointments_reason_check;
alter table public.appointments add constraint appointments_reason_check
  check (btrim(reason) <> '' and string_to_array(reason, ', ') <@ public.allowed_booking_reasons());

create or replace function public.submit_appointment_request(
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

  -- The 3D chart chooses baby or adult teeth from the birth date, and the
  -- confirmed booking carries it to the patient's intake form.
  if p_date_of_birth is null then
    raise exception 'Date of birth is required';
  end if;

  if p_date_of_birth is not null and p_date_of_birth > v_clinic_today then
    raise exception 'Date of birth can''t be in the future';
  end if;

  v_age := case
    when p_date_of_birth is not null
      then extract(year from age(v_clinic_today, p_date_of_birth))::integer
    else p_age
  end;

  -- lib/age.js counts a 29 Feb birthday on 28 Feb in non-leap years; age()
  -- waits until 1 Mar. Adding whole years to 29 Feb lands on 28 Feb in those
  -- years, so if that day has come, one more year has passed.
  if p_date_of_birth is not null
     and p_date_of_birth + make_interval(years => v_age + 1) <= v_clinic_today then
    v_age := v_age + 1;
  end if;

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

  if p_reason is null or btrim(p_reason) = ''
     or not (string_to_array(p_reason, ', ') <@ public.allowed_booking_reasons()) then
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

-- The same rights as before: anyone (signed in or not) can send a request.
revoke all on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text) from public;
grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text)
  to anon, authenticated, service_role;

commit;
