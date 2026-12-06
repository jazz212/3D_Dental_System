-- Every patient has a date of birth (and the age worked out from it).
--
-- Why: the 3D dental chart chooses baby or adult teeth from the patient's
-- birth date (age 6 and under: baby teeth). A patient without one is
-- charted on the adult teeth, which is wrong for a child. The public
-- booking form already requires the birth date; the staff intake form
-- (AddPatient.js) now does too.
-- Checked on 2026-12-06: all 4 patients have date_of_birth and age, so
-- set not null succeeds without changing any row.
--
-- 1. patients.date_of_birth and patients.age become not null.
-- 2. submit_appointment_request rejects a request without a birth date.
--    Until now only the form required it; the function accepted null.
--    Only that check is new; everything else is unchanged from
--    20261124160000_bookings_keep_contact_details.sql. Same signature, so
--    create or replace keeps it a single function. p_age stays in the
--    signature so an older copy of the website still reaches this function.

begin;

-- 1. Patients
alter table public.patients
  alter column date_of_birth set not null,
  alter column age set not null;

-- 2. Online requests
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

-- The same rights as before: anyone (signed in or not) can send a request.
revoke all on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text) from public;
grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text)
  to anon, authenticated, service_role;

commit;

-- ROLLBACK (run by hand if this migration has to be undone).
-- 1. Allow empty birth date and age again:
--
-- alter table public.patients
--   alter column date_of_birth drop not null,
--   alter column age drop not null;
--
-- 2. Re-run the submit_appointment_request statement from
--    20261124160000_bookings_keep_contact_details.sql as
--    "create or replace function", i.e. the function above WITHOUT the
--    "p_date_of_birth is null" check and its comment, then repeat the
--    revoke / grant lines:
--
-- create or replace function public.submit_appointment_request(
--   p_full_name text,
--   p_email text,
--   p_age integer,
--   p_date_of_birth date,
--   p_preferred_date date,
--   p_preferred_time_window text,
--   p_reason text,
--   p_notes text,
--   p_contact_number text default null
-- )
-- returns uuid
-- language plpgsql
-- security definer
-- set search_path to 'public'
-- as $function$
-- declare
--   v_appointment_id uuid;
--   v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
--   v_clinic_time time := (now() at time zone 'Asia/Manila')::time;
--   v_email text := lower(btrim(p_email));
--   v_contact_number text := btrim(p_contact_number);
--   v_age integer;
--   v_is_open boolean;
--   v_close_time time;
--   v_window_end time;
-- begin
--   if p_full_name is null or btrim(p_full_name) = '' then
--     raise exception 'Full name is required';
--   end if;
--
--   if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
--     raise exception 'A valid email address is required';
--   end if;
--
--   if v_contact_number is null or v_contact_number = '' then
--     raise exception 'A mobile number is required so we can reach you';
--   end if;
--
--   if regexp_replace(v_contact_number, '[[:space:]().-]', '', 'g') !~ '^(09[0-9]{9}|\+639[0-9]{9})$' then
--     raise exception 'Enter a mobile number, e.g. 0917 123 4567';
--   end if;
--
--   if p_date_of_birth is not null and p_date_of_birth > v_clinic_today then
--     raise exception 'Date of birth can''t be in the future';
--   end if;
--
--   v_age := case
--     when p_date_of_birth is not null
--       then extract(year from age(v_clinic_today, p_date_of_birth))::integer
--     else p_age
--   end;
--
--   if v_age is not null and (v_age < 0 or v_age > 120) then
--     raise exception 'Age must be between 0 and 120';
--   end if;
--
--   if p_preferred_date is null or p_preferred_date < v_clinic_today then
--     raise exception 'Preferred date must be today or a future date';
--   end if;
--
--   select hours.is_open, hours.close_time
--     into v_is_open, v_close_time
--     from public.clinic_hours_for(p_preferred_date) as hours;
--
--   if not coalesce(v_is_open, false) then
--     raise exception 'The clinic is closed on that day. Please choose another date.';
--   end if;
--
--   if p_preferred_date = v_clinic_today and v_clinic_time >= v_close_time then
--     raise exception 'The clinic has closed for today. Please choose another date.';
--   end if;
--
--   if p_reason is null or btrim(p_reason) = '' or exists (
--     select 1
--     from unnest(string_to_array(p_reason, ', ')) as r(item)
--     where r.item not in (
--       'General Checkup & Cleaning',
--       'Teeth Whitening',
--       'Dental Filling',
--       'Root Canal Treatment',
--       'Tooth Extraction',
--       'Braces / Orthodontics Consultation',
--       'Dental Implant Consultation',
--       'Other / Not Sure'
--     )
--   ) then
--     raise exception 'Invalid reason for visit';
--   end if;
--
--   if p_preferred_time_window is not null and p_preferred_time_window not in (
--     'Morning (9:00 AM - 11:00 AM)',
--     'Midday (11:00 AM - 2:00 PM)',
--     'Afternoon (2:00 PM - 5:00 PM)'
--   ) then
--     raise exception 'Invalid preferred time window';
--   end if;
--
--   v_window_end := case p_preferred_time_window
--     when 'Morning (9:00 AM - 11:00 AM)' then time '11:00'
--     when 'Midday (11:00 AM - 2:00 PM)' then time '14:00'
--     when 'Afternoon (2:00 PM - 5:00 PM)' then time '17:00'
--   end;
--
--   if p_preferred_date = v_clinic_today and v_window_end is not null and v_clinic_time >= v_window_end then
--     raise exception 'That time window has already passed today. Please choose a later window or another date.';
--   end if;
--
--   if (
--     select count(*) from public.appointments
--     where requester_email = v_email
--       and created_at > now() - interval '1 hour'
--   ) >= 3 then
--     raise exception 'We already have several requests from this email. Please wait for our reply, or call the clinic.';
--   end if;
--
--   if (
--     select count(*) from public.appointments
--     where created_at > now() - interval '1 hour'
--   ) >= 30 then
--     raise exception 'We''re receiving a lot of requests right now. Please call the clinic to book.';
--   end if;
--
--   insert into public.appointments (
--     requester_full_name, requester_email, requester_contact_number, requester_age,
--     requester_date_of_birth, preferred_date, preferred_time_window, reason, notes, status
--   )
--   values (
--     btrim(p_full_name),
--     v_email,
--     v_contact_number,
--     v_age,
--     p_date_of_birth,
--     p_preferred_date,
--     p_preferred_time_window,
--     p_reason,
--     nullif(btrim(coalesce(p_notes, '')), ''),
--     'requested'
--   )
--   returning id into v_appointment_id;
--
--   return v_appointment_id;
-- end;
-- $function$;
--
-- revoke all on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text) from public;
-- grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text)
--   to anon, authenticated, service_role;

-- TEST (after applying; nothing is saved).
-- a) Read-only: both columns are now required. Expect two rows with 'NO'.
--
-- select column_name, is_nullable
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'patients'
--    and column_name in ('date_of_birth', 'age');
--
-- b) Rolled back: a public request without a birth date is refused with
--    exactly 'Date of birth is required'. Name, email and mobile are valid
--    because those checks run first; the call never reaches the insert.
--
-- begin;
-- set local role anon;
-- do $test$
-- declare
--   v_message text;
-- begin
--   perform public.submit_appointment_request(
--     'Test Person', 'test@example.com', null, null,
--     (now() at time zone 'Asia/Manila')::date + 1,
--     null, 'Other / Not Sure', null, '0917 123 4567'
--   );
--   raise exception 'a request without a birth date was accepted';
-- exception when others then
--   get stacked diagnostics v_message = message_text;
--   if v_message <> 'Date of birth is required' then
--     raise exception 'unexpected error: %', v_message;
--   end if;
--   raise notice 'submit_appointment_request birth date test passed';
-- end;
-- $test$;
-- rollback;
