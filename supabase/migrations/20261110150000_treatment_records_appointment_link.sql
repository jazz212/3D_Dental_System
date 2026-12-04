-- A treatment record can now say which visit it was done at. Nullable:
-- records typed in later, or for visits before this existed, have none.
-- Deleting the appointment keeps the record (billing history) and only
-- clears the link.
alter table public.treatment_records
  add column appointment_id uuid references public.appointment_details(id) on delete set null;

create index treatment_records_appointment_id_idx
  on public.treatment_records (appointment_id);

-- Undo (run by hand if this migration has to be rolled back):
-- alter table public.treatment_records drop column appointment_id;
