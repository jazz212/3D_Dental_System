-- Bookings follow the clinic's opening hours, and nobody can book a time
-- that has already passed.
--
-- Before this, the hours lived in three places that disagreed (the public
-- pages said Tue-Sat 9-5, the staff time slots started at 8:00 every day,
-- and Settings -> Operating Hours was saved but never read). Now the hours
-- saved in Settings (clinic_settings.operating_hours) are the one source:
-- the booking forms read them, and this database check enforces them, so
-- the rules hold even if someone skips the website and calls the database
-- directly. Times are the clinic's own (Asia/Manila), not the server's (UTC).

-- 1. Start from the hours shown on the public booking page: Tuesday to
--    Saturday, 9:00 AM to 5:00 PM; closed Sunday and Monday. Only fills an
--    empty setting, so hours a dentist already saved are kept.
update public.clinic_settings
   set operating_hours = '[
         {"day": "Monday",    "isOpen": false, "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Tuesday",   "isOpen": true,  "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Wednesday", "isOpen": true,  "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Thursday",  "isOpen": true,  "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Friday",    "isOpen": true,  "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Saturday",  "isOpen": true,  "openTime": "09:00", "closeTime": "17:00"},
         {"day": "Sunday",    "isOpen": false, "openTime": "09:00", "closeTime": "17:00"}
       ]'::jsonb,
       updated_at = now()
 where id = 1
   and (operating_hours is null or operating_hours = '[]'::jsonb);

-- 2. The hours for one date. A day missing from the setting counts as
--    closed. Security definer so the booking check below can read the
--    setting whoever is booking.
create or replace function public.clinic_hours_for(p_date date)
returns table (is_open boolean, open_time time, close_time time)
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((day_hours ->> 'isOpen')::boolean, false),
         (day_hours ->> 'openTime')::time,
         (day_hours ->> 'closeTime')::time
    from public.clinic_settings settings
   cross join lateral jsonb_array_elements(settings.operating_hours) as day_hours
   where settings.id = 1
     and day_hours ->> 'day' = (array['Sunday', 'Monday', 'Tuesday', 'Wednesday',
                                      'Thursday', 'Friday', 'Saturday'])[extract(dow from p_date)::int + 1]
$$;

revoke all on function public.clinic_hours_for(date) from public, anon;
grant execute on function public.clinic_hours_for(date) to authenticated, service_role;

-- 3. The week's hours for the website. clinic_settings itself is staff-only
--    (and anon has no table rights), but the public booking form needs the
--    hours, which are public information anyway. Returns only the hours.
create or replace function public.get_operating_hours()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select operating_hours from public.clinic_settings where id = 1
$$;

revoke all on function public.get_operating_hours() from public;
grant execute on function public.get_operating_hours() to anon, authenticated, service_role;

-- 4. Every new booking, and every change to a booking's date or time, must
--    be on an open day, inside the hours, and not already passed. Editing
--    anything else (notes, status, the patient) is never blocked, so past
--    visits can still be completed or corrected.
--    TP002-TP004 are our own codes; the app shows these messages to staff.
create or replace function public.check_booking_within_clinic_hours()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_is_open boolean;
  v_open_time time;
  v_close_time time;
  v_clinic_now timestamp := now() at time zone 'Asia/Manila';
  v_day_name text := (array['Sunday', 'Monday', 'Tuesday', 'Wednesday',
                            'Thursday', 'Friday', 'Saturday'])[extract(dow from new.appointment_date)::int + 1];
begin
  if tg_op = 'UPDATE'
     and new.appointment_date = old.appointment_date
     and new.start_time = old.start_time
     and new.end_time = old.end_time then
    return new;
  end if;

  select hours.is_open, hours.open_time, hours.close_time
    into v_is_open, v_open_time, v_close_time
    from public.clinic_hours_for(new.appointment_date) as hours;

  if not coalesce(v_is_open, false) then
    raise exception 'The clinic is closed on %s. Pick another date.', v_day_name
      using errcode = 'TP002';
  end if;

  if new.start_time < v_open_time or new.end_time > v_close_time then
    raise exception 'That time is outside clinic hours (% to %).',
      to_char(v_open_time, 'FMHH12:MI AM'), to_char(v_close_time, 'FMHH12:MI AM')
      using errcode = 'TP003';
  end if;

  if new.appointment_date < v_clinic_now::date
     or (new.appointment_date = v_clinic_now::date and new.start_time < v_clinic_now::time) then
    raise exception 'That time has already passed. Pick a later time.'
      using errcode = 'TP004';
  end if;

  return new;
end;
$$;

revoke all on function public.check_booking_within_clinic_hours() from public, anon, authenticated;

create or replace trigger trg_check_booking_within_clinic_hours
  before insert or update of appointment_date, start_time, end_time
  on public.appointment_details
  for each row execute function public.check_booking_within_clinic_hours();

-- 5. Online requests: same checks as 20261105040000, plus the preferred
--    date must be an open day, "today" can't be asked for once the clinic
--    has closed, and today's time window can't already be over.
create or replace function public.submit_appointment_request(
  p_full_name text,
  p_email text,
  p_age integer,
  p_date_of_birth date,
  p_preferred_date date,
  p_preferred_time_window text,
  p_reason text,
  p_notes text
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
    requester_full_name, requester_email, requester_age, requester_date_of_birth,
    preferred_date, preferred_time_window, reason, notes, status
  )
  values (
    btrim(p_full_name),
    v_email,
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

-- Undo (run by hand if this migration has to be rolled back):
-- drop trigger if exists trg_check_booking_within_clinic_hours on public.appointment_details;
-- drop function if exists public.check_booking_within_clinic_hours();
-- drop function if exists public.get_operating_hours();
-- Re-run the submit_appointment_request statement from
-- 20261105040000_booking_request_limits.sql unchanged, then:
-- drop function if exists public.clinic_hours_for(date);
-- update public.clinic_settings set operating_hours = '[]'::jsonb where id = 1;
--   (only if the hours were empty before this migration)
