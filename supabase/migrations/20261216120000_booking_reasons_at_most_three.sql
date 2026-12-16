-- A booking request may have at most 3 reasons for visit.
--
-- Why: professor's feedback. Ticking all 12 reasons on the booking form
-- gave an estimated 11 hr 30 min visit, longer than the clinic's day. The
-- form stops at MAX_BOOKING_REASONS in lib/bookingReasons.js; this makes
-- the database refuse more too, for anyone who calls the function without
-- the form. lib/bookingReasons.test.mjs checks the two numbers match.
--
-- Why not in the appointments_reason_check constraint: Postgres checks a
-- CHECK constraint again on every UPDATE of the row, even one that doesn't
-- change reason. Old requests saved with 4 or more reasons would then
-- block staff from confirming, declining or marking the email sent.
-- submit_appointment_request is the only writer of appointments.reason,
-- so checking here is enough.
--
-- Only the "Please choose up to 3 reasons" block right after the reason
-- check is new; everything else is unchanged from
-- 20261215140000_request_limit_messages.sql (the live definition, with the
-- slot checks and the request-limit messages). allowed_booking_reasons()
-- and the constraint are not touched. Same signature, so create or
-- replace keeps it a single function.

begin;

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

  if cardinality(string_to_array(p_reason, ', ')) > 3 then
    raise exception 'Please choose up to 3 reasons for visit.';
  end if;

  if p_preferred_time_window is not null and p_preferred_time_window not in (
    'Morning (9:00 AM - 11:00 AM)',
    'Midday (11:00 AM - 2:00 PM)',
    'Afternoon (2:00 PM - 5:00 PM)'
  ) then
    raise exception 'Invalid preferred time window';
  end if;

  v_window_start := case p_preferred_time_window
    when 'Morning (9:00 AM - 11:00 AM)' then time '09:00'
    when 'Midday (11:00 AM - 2:00 PM)' then time '11:00'
    when 'Afternoon (2:00 PM - 5:00 PM)' then time '14:00'
  end;

  v_window_end := case p_preferred_time_window
    when 'Morning (9:00 AM - 11:00 AM)' then time '11:00'
    when 'Midday (11:00 AM - 2:00 PM)' then time '14:00'
    when 'Afternoon (2:00 PM - 5:00 PM)' then time '17:00'
  end;

  -- Passed once its last half-hour slot has started (was: once the
  -- window had ended), the same as the page.
  if p_preferred_date = v_clinic_today
     and v_window_end is not null
     and date_trunc('minute', now() at time zone 'Asia/Manila')::time > v_window_end - interval '30 minutes' then
    raise exception 'That time window has already passed today. Please choose a later window or another date.';
  end if;

  -- The window, or the whole date when no window was chosen, may have been
  -- booked after the form loaded. Checked here, at submit time, so a stale
  -- page can't ask for a taken time. When pending requests block
  -- (pending_requests_block_slots), two requests for the same date are
  -- checked one after the other (the lock is released at commit), so both
  -- can't take the last free window.
  if public.pending_requests_block_slots() then
    perform pg_advisory_xact_lock(hashtext('submit_appointment_request:' || p_preferred_date::text));
  end if;

  -- Taken only when no half-hour slot in it is free (was: when any
  -- booking overlapped it).
  if p_preferred_time_window is not null then
    if public.free_booking_slots_in_window(p_preferred_date, v_window_start, v_window_end) = 0 then
      raise exception 'That time was just taken, please choose another.';
    end if;
  else
    -- No window chosen: refuse only a date with no free slot in any window.
    select count(*) into v_open_windows
      from (values (time '09:00', time '11:00'),
                   (time '11:00', time '14:00'),
                   (time '14:00', time '17:00')) as windows(window_start, window_end)
     where public.free_booking_slots_in_window(p_preferred_date, windows.window_start, windows.window_end) > 0;

    if v_open_windows = 0 then
      raise exception 'That date was just fully booked, please choose another.';
    end if;
  end if;

  if (
    select count(*) from public.appointments
    where requester_email = v_email
      and created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'You''ve sent several requests from this email in the last hour. Please try again later, or call the clinic at 0966 990 8551.';
  end if;

  if (
    select count(*) from public.appointments
    where created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'We''re receiving a lot of requests right now. Please call the clinic at 0966 990 8551 to book.';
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

-- ROLLBACK (run by hand if this migration has to be undone).
-- Re-run the submit_appointment_request statement and its revoke / grant
-- lines from 20261215140000_request_limit_messages.sql (its lines 23-213)
-- unchanged, i.e. the function above without the "Please choose up to 3
-- reasons" block. Nothing else changed, so nothing else needs undoing.
