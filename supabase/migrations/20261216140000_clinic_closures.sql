-- Clinic closures: a dentist closes the whole clinic on a specific date, for
-- the whole day or for a time range (a half day), so nobody can book then.
--
-- Why a new table: the weekly hours (clinic_settings.operating_hours) say
-- which weekdays the clinic opens; a closure is a one-off on top of them
-- (a day off, a seminar afternoon) that must not change every other week.
--
-- Why only two functions change: every booking already passes one of two
-- database checks, so a closure is added to those two and nothing else.
-- 1. get_booked_slots(): the public form's calendar and windows read it, and
--    submit_appointment_request() counts free slots through it
--    (free_booking_slots_in_window). A closure returned as taken time blocks
--    the public side; submit_appointment_request itself is not changed.
-- 2. check_booking_within_clinic_hours(), the trigger on appointment_details:
--    staff Add, Walk-in, Edit and confirm_appointment_request (which inserts
--    into appointment_details) all go through it. A booking that overlaps a
--    closure is refused with TP009, a message written for staff.
--
-- Existing bookings inside a new closure are NOT cancelled or blocked: the
-- dentist is shown who is affected and the desk contacts them. Their status
-- can still change (complete, cancel, no-show), because the trigger only
-- runs its checks when a booking's date or times change.
--
-- A whole day is stored as 00:00-24:00, so every closure is one time range
-- and every check is the same overlap test ('[)': start included, end
-- excluded, the same rule as the no-overlap constraint).
--
-- Who: only dentists (public.is_dentist()) add or remove closures; all staff
-- can see them; signed-out visitors can't read the table at all, they only
-- see the times as taken through get_booked_slots (never the reason).
-- No update: a closure is removed and added again instead.

begin;

-- 1. The closures.
create table public.clinic_closures (
  id uuid primary key default gen_random_uuid(),
  closure_date date not null,
  start_time time not null,
  end_time time not null,
  -- Optional note for staff ("Seminar", "Dr. away"); never shown publicly.
  reason text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint clinic_closures_end_after_start check (start_time < end_time),
  constraint clinic_closures_reason_check
    check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 100))
);

alter table public.clinic_closures enable row level security;

-- Every staff member sees the closures (the booking forms and the calendar
-- need them); only a dentist adds or removes one. A closure is added for
-- today or later (the clinic's own date, Asia/Manila): closing a day that
-- has passed blocks nothing. created_by must be the dentist adding it, so
-- nobody can add one in someone else's name. (select auth.uid()) is read
-- once per statement instead of once per row (Supabase's advice).
create policy "Staff can view clinic closures"
  on public.clinic_closures for select to authenticated
  using (public.is_staff());

create policy "Dentists can add clinic closures"
  on public.clinic_closures for insert to authenticated
  with check (
    public.is_dentist()
    and created_by = (select auth.uid())
    and closure_date >= (now() at time zone 'Asia/Manila')::date
  );

create policy "Dentists can remove clinic closures"
  on public.clinic_closures for delete to authenticated
  using (public.is_dentist());

-- Supabase gives anon and authenticated every right on a new table; RLS
-- already blocks them, this is the second lock (see
-- 20261123130000_revoke_anon_on_clinical_tables.sql). authenticated gets
-- back only what the policies above use: no update, no truncate.
revoke all on table public.clinic_closures from anon, authenticated;
grant select, insert, delete on table public.clinic_closures to authenticated;

-- 2. Booked or closed times between two dates (both included). Unchanged
--    from 20261215120000_booking_availability.sql (the live definition)
--    except the block marked "NEW". Past dates are left out: they can't be
--    booked, and nobody needs their history. At most 62 days per call (the
--    form asks for one month at a time).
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
    -- NEW: a closure blocks its time like a booking. Only the times leave
    -- this function, never the reason or who added it.
    select closure.closure_date, closure.start_time, closure.end_time
      from public.clinic_closures as closure
     where closure.closure_date between v_from and p_to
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

-- 3. The booking check on appointment_details. Unchanged from
--    20261204140000_end_time_change_after_visit_starts.sql (the live
--    definition) except the block marked "NEW" and its two variables.
--    Runs as the caller (not security definer): everyone who writes
--    bookings is staff, and staff can read clinic_closures.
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
  v_start_is_new boolean;
  v_closure_start time;
  v_closure_end time;
begin
  if tg_op = 'UPDATE'
     and new.appointment_date = old.appointment_date
     and new.start_time = old.start_time
     and new.end_time = old.end_time then
    return new;
  end if;

  v_start_is_new := tg_op = 'INSERT'
                    or new.appointment_date <> old.appointment_date
                    or new.start_time <> old.start_time;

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

  -- NEW: a dentist closed the clinic for this date (clinic_closures). The
  -- same '[)' overlap as the no-overlap rule, so a visit may end exactly
  -- when a closure starts. TP009 is our own code; the app shows the message
  -- to staff. (TP008 is taken by another change.)
  select closure.start_time, closure.end_time
    into v_closure_start, v_closure_end
    from public.clinic_closures as closure
   where closure.closure_date = new.appointment_date
     and closure.start_time < new.end_time
     and new.start_time < closure.end_time
   order by closure.start_time
   limit 1;

  if found then
    if v_closure_start = time '00:00' and v_closure_end = time '24:00' then
      raise exception 'The clinic is closed all day on that date. Pick another date.'
        using errcode = 'TP009';
    end if;
    raise exception 'The clinic is closed from % to % on that date. Pick another time.',
      to_char(v_closure_start, 'FMHH12:MI AM'), to_char(v_closure_end, 'FMHH12:MI AM')
      using errcode = 'TP009';
  end if;

  if v_start_is_new
     and (new.appointment_date < v_clinic_now::date
          or (new.appointment_date = v_clinic_now::date and new.start_time < v_clinic_now::time)) then
    raise exception 'That time has already passed. Pick a later time.'
      using errcode = 'TP004';
  end if;

  return new;
end;
$$;

revoke all on function public.check_booking_within_clinic_hours() from public, anon, authenticated;

commit;

-- After applying: notify pgrst, 'reload schema';
--
-- ROLLBACK (by hand, in this order; the functions first, because they read
-- the table):
-- 1. Re-run the get_booked_slots statement and its revoke / grant from
--    20261215120000_booking_availability.sql unchanged.
-- 2. Re-run the check_booking_within_clinic_hours statement and its revoke
--    from 20261204140000_end_time_change_after_visit_starts.sql unchanged.
-- 3. drop table public.clinic_closures;   -- deletes every closure
--
-- TEST (after applying; read-only).
-- a) Visitors can't read closures; staff can't update them. Expect
--    false, false, true, true, true.
--
-- select has_table_privilege('anon', 'public.clinic_closures', 'select'),
--        has_table_privilege('authenticated', 'public.clinic_closures', 'update'),
--        has_table_privilege('authenticated', 'public.clinic_closures', 'select'),
--        has_table_privilege('authenticated', 'public.clinic_closures', 'insert'),
--        has_table_privilege('authenticated', 'public.clinic_closures', 'delete');
--
-- b) The three policies. Expect DELETE, INSERT, SELECT.
--
-- select cmd from pg_policies
--  where schemaname = 'public' and tablename = 'clinic_closures' order by cmd;
--
-- c) get_booked_slots still returns only the three time columns
--    (appointment_date, start_time, end_time).
--
-- select * from public.get_booked_slots(current_date, current_date + 30);
