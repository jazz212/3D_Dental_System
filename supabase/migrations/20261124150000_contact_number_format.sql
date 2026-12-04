-- Contact numbers must be Philippine numbers staff can call. Optional (null
-- or empty is fine), but a typed number must be a mobile number (09 + 9
-- digits, or +639 + 9 digits) or a landline (0 + area code + number, 10
-- digits). Spaces, dashes, dots and brackets in between are ignored. The
-- forms check the same rule first (lib/phoneNumber.js); this keeps it true
-- for anything that reaches the database another way.
-- Checked on 2026-11-24: the only stored number (09170000000) passes.

alter table public.appointment_details
  add constraint appointment_details_contact_number_format
  check (
    contact_number is null
    or btrim(contact_number) = ''
    or regexp_replace(contact_number, '[[:space:]().-]', '', 'g') ~ '^(09[0-9]{9}|\+639[0-9]{9}|0[2-8][0-9]{8})$'
  );

alter table public.patients
  add constraint patients_contact_number_format
  check (
    contact_number is null
    or btrim(contact_number) = ''
    or regexp_replace(contact_number, '[[:space:]().-]', '', 'g') ~ '^(09[0-9]{9}|\+639[0-9]{9}|0[2-8][0-9]{8})$'
  );

-- Undo (run by hand if this migration has to be rolled back):
-- alter table public.appointment_details drop constraint if exists appointment_details_contact_number_format;
-- alter table public.patients drop constraint if exists patients_contact_number_format;
