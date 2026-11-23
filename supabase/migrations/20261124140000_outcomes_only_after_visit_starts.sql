-- A visit's outcome can only be recorded once it can actually be known:
--   * No Show: only after the visit's start time has passed. Before that the
--     patient simply hasn't arrived yet.
--   * Completed: only from the visit's own day. (A patient may be seen a
--     little early, so not tied to the start time.)
-- The dashboard menu shows the actions only at those times; this check holds
-- the same rule in the database, like the opening-hours check
-- (20261124130000). Times are the clinic's own (Asia/Manila).
-- Separate from guard_appointment_status (which decides which status can
-- follow which), so that tested function stays unchanged.
-- TP005 / TP006 are our own codes; the app shows these messages to staff.
create or replace function public.check_outcome_after_visit_starts()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_clinic_now timestamp := now() at time zone 'Asia/Manila';
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'no_show'
     and (new.appointment_date + new.start_time) > v_clinic_now then
    raise exception 'A visit can be marked No Show only after its start time has passed.'
      using errcode = 'TP005';
  end if;

  if new.status = 'completed' and new.appointment_date > v_clinic_now::date then
    raise exception 'A visit can be marked Completed only on or after its day.'
      using errcode = 'TP006';
  end if;

  return new;
end;
$$;

revoke all on function public.check_outcome_after_visit_starts() from public, anon, authenticated;

create or replace trigger trg_check_outcome_after_visit_starts
  before update of status
  on public.appointment_details
  for each row execute function public.check_outcome_after_visit_starts();

-- Undo (run by hand if this migration has to be rolled back):
-- drop trigger if exists trg_check_outcome_after_visit_starts on public.appointment_details;
-- drop function if exists public.check_outcome_after_visit_starts();
