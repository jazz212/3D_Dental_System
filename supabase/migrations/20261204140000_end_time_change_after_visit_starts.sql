-- Staff can change a visit's end time after the visit has started.
--
-- Before this, check_booking_within_clinic_hours (20261124130000) ran its
-- "already passed" check on every date or time change. Once a visit's start
-- time had passed, even moving only its end time (the visit ran long, or
-- finished early) was refused with "That time has already passed".
--
-- Now the "already passed" check only runs when the start is new: a new
-- booking, or a change to the date or start time. Changing only the end time
-- still has to stay on an open day and inside clinic hours.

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

-- Undo (run by hand if this migration has to be rolled back): re-run the
-- check_booking_within_clinic_hours statement and its revoke from
-- 20261124130000_bookings_follow_clinic_hours.sql unchanged.
