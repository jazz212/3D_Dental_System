-- Walk-ins share the appointment book with bookings: same chair, same
-- no-overlap rule, same status workflow. This column only records how the
-- visit came about, so the dashboard can tag and filter walk-ins.
-- Additive only: every existing row becomes 'booked'.
alter table public.appointment_details
  add column visit_type text not null default 'booked'
  constraint appointment_details_visit_type_check
  check (visit_type in ('booked', 'walk_in'));

-- Undo (run by hand if this migration has to be rolled back):
-- alter table public.appointment_details drop column visit_type;
