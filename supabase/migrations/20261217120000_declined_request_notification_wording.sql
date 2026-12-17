-- The bell said "Maria Santos's request for Nov 12 was cancelled" when staff
-- declined an online request, which reads as if the patient had cancelled.
-- It now says "was declined".
--
-- Only the wording changes. appointments.status stays 'cancelled' for a
-- declined request, and so does notifications.type: the app tells a declined
-- request from a cancelled booking by its missing booking_id.
-- Notifications already written keep their old text.

begin;

-- Unchanged from 20261105010000_notifications.sql (the live definition)
-- except the two texts marked "CHANGED".
create or replace function public.notify_appointment_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_name text;
  v_window text := nullif(split_part(coalesce(new.preferred_time_window, ''), ' (', 1), '');
begin
  select p.full_name into v_name from public.patients p where p.id = new.patient_id;
  v_name := coalesce(v_name, new.requester_full_name);

  if tg_op = 'INSERT' then
    insert into public.notifications (type, title, message, appointment_id, dedupe_key)
    values (
      'new_booking',
      'New online booking',
      v_name || ' booked ' || to_char(new.preferred_date, 'Mon FMDD') || coalesce(', ' || v_window, ''),
      new.id,
      'new_booking:' || new.id
    )
    on conflict (dedupe_key) do nothing;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    insert into public.notifications (type, title, message, appointment_id, dedupe_key)
    values (
      'cancelled',
      'Request declined',  -- CHANGED
      v_name || '''s request for ' || to_char(new.preferred_date, 'Mon FMDD') || ' was declined',  -- CHANGED
      new.id,
      'appointment_cancelled:' || new.id
    )
    on conflict (dedupe_key) do nothing;
  end if;
  return null;
end;
$function$;

revoke all on function public.notify_appointment_change() from public, anon, authenticated;

commit;

-- ROLLBACK (by hand): re-run the notify_appointment_change statement and its
-- revoke from 20261105010000_notifications.sql unchanged.
