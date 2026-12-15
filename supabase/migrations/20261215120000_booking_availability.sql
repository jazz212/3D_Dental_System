-- Public booking form: show which time windows are already booked, and
-- refuse a request for a window that was booked in the meantime.
--
-- 1. pending_requests_block_slots(): the one switch for whether online
--    requests still waiting for staff (appointments.status = 'requested')
--    block their window. false = only real bookings block.
-- 2. get_booked_slots(p_from, p_to): the booked times between two dates, for
--    signed-out visitors. Returns ONLY appointment_date, start_time and
--    end_time: no names, contacts, services or ids. Read access to
--    appointments / appointment_details is NOT opened up; this SECURITY
--    DEFINER function is the only way in.
-- 3. submit_appointment_request: one new check before the rate limits (the
--    block marked "NEW"). Everything else is unchanged from
--    20261209120000_request_age_leap_day.sql (the live definition).
--
-- What counts as booked: appointment_details rows with status 'requested'
-- or 'confirmed', the same rows its no-overlap constraint
-- (appointment_details_no_overlap) protects. cancelled, completed and
-- no_show rows free the time. appointments rows that staff confirmed are
-- not read here: confirming one books it into appointment_details, which
-- has the real start and end times.
--
-- The three windows are the ones the appointments_preferred_time_window_check
-- constraint allows: Morning 09:00-11:00, Midday 11:00-14:00, Afternoon
-- 14:00-17:00. A window is taken when a booking overlaps it, start included
-- and end excluded (the '[)' rule): a 10:30-11:00 booking blocks Morning
-- only, an 11:00-11:30 booking blocks Midday only.

begin;

-- 1. The switch. Change false to true (and re-run this statement) to let
--    pending online requests block their window too.
create or replace function public.pending_requests_block_slots()
returns boolean
language sql
immutable
set search_path to ''
as $$
  select false
$$;

revoke all on function public.pending_requests_block_slots() from public, anon;
grant execute on function public.pending_requests_block_slots() to authenticated, service_role;

-- 2. Booked times between two dates (both included). Past dates are left
--    out: they can't be booked, and nobody needs their history. At most 62
--    days per call (the form asks for one month at a time).
create or replace function public.get_booked_slots(p_from date, p_to date)
returns table (appointment_date date, start_time time, end_time time)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_clinic_today date := (now() at time zone 'Asia/Manila')::date;
  v_from date;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Give a start date on or before the end date';
  end if;
  if p_to - p_from > 62 then
    raise exception 'Ask for at most 62 days at a time';
  end if;

  v_from := greatest(p_from, v_clinic_today);

  return query
    select booking.appointment_date, booking.start_time, booking.end_time
      from public.appointment_details as booking
     where booking.status in ('requested', 'confirmed')
       and booking.appointment_date between v_from and p_to
    union all
    -- A pending request has no exact time, so it blocks its whole window.
    select request.preferred_date,
           case request.preferred_time_window
             when 'Morning (9:00 AM - 11:00 AM)' then time '09:00'
             when 'Midday (11:00 AM - 2:00 PM)' then time '11:00'
             when 'Afternoon (2:00 PM - 5:00 PM)' then time '14:00'
           end,
           case request.preferred_time_window
             when 'Morning (9:00 AM - 11:00 AM)' then time '11:00'
             when 'Midday (11:00 AM - 2:00 PM)' then time '14:00'
             when 'Afternoon (2:00 PM - 5:00 PM)' then time '17:00'
           end
      from public.appointments as request
     where public.pending_requests_block_slots()
       and request.status = 'requested'
       and request.preferred_time_window is not null
       and request.preferred_date between v_from and p_to
    order by 1, 2;
end;
$function$;

revoke all on function public.get_booked_slots(date, date) from public;
grant execute on function public.get_booked_slots(date, date) to anon, authenticated, service_role;

-- 3. The request form's function, with the availability check added.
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
  v_window_start time;
  v_open_windows integer;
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

  -- NEW: the window, or the whole date when no window was chosen, may have
  -- been booked after the form loaded. Checked here, at submit time, so a
  -- stale page can't ask for a taken time. When pending requests block
  -- (pending_requests_block_slots), two requests for the same date are
  -- checked one after the other (the lock is released at commit), so both
  -- can't take the last free window.
  if public.pending_requests_block_slots() then
    perform pg_advisory_xact_lock(hashtext('submit_appointment_request:' || p_preferred_date::text));
  end if;

  if p_preferred_time_window is not null then
    v_window_start := case p_preferred_time_window
      when 'Morning (9:00 AM - 11:00 AM)' then time '09:00'
      when 'Midday (11:00 AM - 2:00 PM)' then time '11:00'
      when 'Afternoon (2:00 PM - 5:00 PM)' then time '14:00'
    end;

    if exists (
      select 1 from public.get_booked_slots(p_preferred_date, p_preferred_date) as booked
       where booked.start_time < v_window_end and v_window_start < booked.end_time
    ) then
      raise exception 'That time was just taken, please choose another.';
    end if;
  else
    -- No window chosen: refuse only a date with no window left (booked, or
    -- already over today).
    select count(*) into v_open_windows
      from (values (time '09:00', time '11:00'),
                   (time '11:00', time '14:00'),
                   (time '14:00', time '17:00')) as windows(window_start, window_end)
     where not (p_preferred_date = v_clinic_today and v_clinic_time >= windows.window_end)
       and not exists (
         select 1 from public.get_booked_slots(p_preferred_date, p_preferred_date) as booked
          where booked.start_time < windows.window_end and windows.window_start < booked.end_time
       );

    if v_open_windows = 0 then
      raise exception 'That date was just fully booked, please choose another.';
    end if;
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

revoke all on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text) from public;
grant execute on function public.submit_appointment_request(text, text, integer, date, date, text, text, text, text)
  to anon, authenticated, service_role;

commit;

-- ROLLBACK (by hand):
-- drop function if exists public.get_booked_slots(date, date);
-- drop function if exists public.pending_requests_block_slots();
-- Then re-run the submit_appointment_request statement from
-- 20261209120000_request_age_leap_day.sql unchanged (it doesn't call either
-- function, so drop them after it if you prefer).

-- TEST (after applying; read-only).
-- a) Visitors can read booked times but still not the tables. Expect
--    true, false, false.
--
-- select has_function_privilege('anon', 'public.get_booked_slots(date,date)', 'execute'),
--        has_table_privilege('anon', 'public.appointment_details', 'select'),
--        has_table_privilege('anon', 'public.appointments', 'select');
--
-- b) Only the three time columns come back.
--
-- select * from public.get_booked_slots(current_date, current_date + 30);
