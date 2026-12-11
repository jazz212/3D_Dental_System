-- The Patient Consent form saves the parent/guardian and the witness
-- signatures, and a consent signed by the parent/guardian alone can be saved.
--
-- Why: the form (PatientConsent.js) shows a parent/guardian section (name,
-- relationship, signature, date) and a witness signature pad, but
-- patient_consents had no columns for them, so they were lost on save. The
-- consent is a legal record, so everything signed on it must be kept. Also,
-- for a young child or a patient who cannot sign, the form lets the
-- parent/guardian sign alone, but signature_png was not null, so that
-- consent could not be saved at all.
-- Checked on 2026-12-11: the 3 consents saved so far all have a patient
-- signature. They keep it and the new columns start empty (null), so every
-- check below accepts them without changing any row.
--
-- 1. New nullable columns: guardian_name, guardian_relationship,
--    guardian_signature_png, guardian_signed_on, witness_signature_png.
-- 2. signature_png (the patient's own signature) may be null. Its PNG and
--    size check is re-added as "null, or a PNG data URL of at most
--    1,000,000 characters".
-- 3. The same check on the parent/guardian and witness signatures.
-- 4. The patient or the parent/guardian (or both) signed.
-- 5. The parent/guardian is saved whole or not at all: name, signature and
--    date together (relationship optional), or none of the four.
--
-- No needs_guardian column: a guardian_name already says a parent/guardian
-- signed. No policy or grant changes: the row policies "Staff can view
-- patient consents" / "Staff can insert patient consents" cover every
-- column, and 20261123130000_revoke_anon_on_clinical_tables.sql took anon's
-- rights on the whole table, which includes columns added later.

begin;

-- 1. Parent/guardian and witness signatures
alter table public.patient_consents
  add column guardian_name text,
  add column guardian_relationship text,
  add column guardian_signature_png text,
  add column guardian_signed_on date,
  add column witness_signature_png text;

-- 2. signature_png is the PATIENT's own signature. It may now be empty
--    because a parent/guardian can sign alone (check 4 makes sure someone
--    signed). "is null or" is spelled out so the rule reads the same as
--    the form: unsigned, or a PNG of limited size.
alter table public.patient_consents
  alter column signature_png drop not null,
  drop constraint patient_consents_signature_png_check,
  add constraint patient_consents_signature_png_check check (
    signature_png is null
    or (signature_png like 'data:image/png;base64,%' and length(signature_png) <= 1000000)
  );

-- 3. Same rule for the parent/guardian and witness signatures.
alter table public.patient_consents
  add constraint patient_consents_guardian_signature_png_check check (
    guardian_signature_png is null
    or (guardian_signature_png like 'data:image/png;base64,%' and length(guardian_signature_png) <= 1000000)
  ),
  add constraint patient_consents_witness_signature_png_check check (
    witness_signature_png is null
    or (witness_signature_png like 'data:image/png;base64,%' and length(witness_signature_png) <= 1000000)
  );

-- 4. A consent nobody agreed to is not a consent. The witness only watches,
--    so a witness signature alone does not count.
alter table public.patient_consents
  add constraint patient_consents_someone_signed check (
    signature_png is not null or guardian_signature_png is not null
  );

-- 5. A parent/guardian is recorded completely or not at all, so a saved
--    consent never shows a guardian name with no signature, or a signature
--    with no name or date. "guardian_name is not null" is needed: without it
--    a null name makes the second half null (not false), and a check that
--    is null passes.
alter table public.patient_consents
  add constraint patient_consents_guardian_complete check (
    (
      guardian_name is null
      and guardian_relationship is null
      and guardian_signature_png is null
      and guardian_signed_on is null
    )
    or (
      guardian_name is not null
      and length(btrim(guardian_name)) > 0
      and guardian_signature_png is not null
      and guardian_signed_on is not null
    )
  );

commit;

-- ROLLBACK (run by hand if this migration has to be undone).
--
-- WARNING 1: dropping the new columns DELETES every saved parent/guardian
-- name, relationship, signature and date and every witness signature.
-- Signed consents are legal records: count them first and do not run the
-- rollback without the user's explicit OK if the count is above 0:
--   select count(*) from public.patient_consents
--   where guardian_name is not null
--      or guardian_relationship is not null
--      or guardian_signature_png is not null
--      or guardian_signed_on is not null
--      or witness_signature_png is not null;
--
-- WARNING 2: putting back "signature_png not null" FAILS while any consent
-- signed by the parent/guardian alone exists. Making it pass means deleting
-- those consents (legal records): do not do that without the user's
-- explicit OK. Check first with:
--   select count(*) from public.patient_consents where signature_png is null;
-- If it fails, the begin/commit below makes the whole rollback stop with
-- nothing changed.
--
-- begin;
--
-- alter table public.patient_consents
--   drop constraint patient_consents_guardian_complete,
--   drop constraint patient_consents_someone_signed,
--   drop constraint patient_consents_witness_signature_png_check,
--   drop constraint patient_consents_guardian_signature_png_check,
--   drop constraint patient_consents_signature_png_check,
--   add constraint patient_consents_signature_png_check check (
--     signature_png like 'data:image/png;base64,%' and length(signature_png) <= 1000000
--   ),
--   alter column signature_png set not null;
--
-- alter table public.patient_consents
--   drop column witness_signature_png,
--   drop column guardian_signed_on,
--   drop column guardian_signature_png,
--   drop column guardian_relationship,
--   drop column guardian_name;
--
-- commit;

-- TEST (after applying; everything is rolled back, nothing is saved).
-- a) Read-only: signature_png may be null now. Expect 'YES'.
--
-- select is_nullable
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'patient_consents'
--    and column_name = 'signature_png';
--
-- b) Read-only: the checks on the table. Expect these 6 names:
--    patient_consents_guardian_complete,
--    patient_consents_guardian_signature_png_check,
--    patient_consents_patient_name_check,
--    patient_consents_signature_png_check,
--    patient_consents_someone_signed,
--    patient_consents_witness_signature_png_check.
--
-- select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--  where conrelid = 'public.patient_consents'::regclass and contype = 'c'
--  order by conname;
--
-- c) Rolled back: each case is inserted for a real patient (the id is
--    looked up, not typed in) and must be accepted, or rejected by exactly
--    the check named. Each rejected case breaks only that one check, because
--    Postgres tests checks in name order and reports the first that fails.
--    The insert of a rejected case is undone at once (the inner
--    begin/exception block is a savepoint); accepted rows are undone by the
--    final rollback. Passing ends with the notice 'patient consent checks
--    test passed'; any failure stops with an error listing the failed cases.
--
-- begin;
-- do $test$
-- declare
--   v_patient_id uuid := (select id from public.patients limit 1);
--   v_today date := (now() at time zone 'Asia/Manila')::date;
--   v_png text := 'data:image/png;base64,iVBORw0KGgo=';
--   v_png_at_limit text := 'data:image/png;base64,' || repeat('A', 1000000 - 22);
--   v_png_over_limit text := 'data:image/png;base64,' || repeat('A', 1000000);
--   v_case record;
--   v_rejected_by text;
--   v_failures text[] := '{}';
-- begin
--   if v_patient_id is null then
--     raise exception 'no patient to test with';
--   end if;
--
--   for v_case in
--     select *
--       from (values
--         -- label, patient signature, guardian name, relationship,
--         -- guardian signature, guardian date, witness signature,
--         -- check expected to reject it (null = accepted)
--         ('patient only',
--           v_png, null, null, null, null, null, null),
--         ('patient and witness',
--           v_png, null, null, null, null, v_png, null),
--         ('guardian only (patient did not sign)',
--           null, 'Test Guardian', 'Mother', v_png, v_today, null, null),
--         ('patient and guardian',
--           v_png, 'Test Guardian', 'Mother', v_png, v_today, null, null),
--         ('guardian without relationship',
--           null, 'Test Guardian', null, v_png, v_today, null, null),
--         ('signature of exactly 1,000,000 characters',
--           v_png_at_limit, null, null, null, null, null, null),
--         ('nobody signed',
--           null, null, null, null, null, null, 'patient_consents_someone_signed'),
--         ('only the witness signed',
--           null, null, null, null, null, v_png, 'patient_consents_someone_signed'),
--         ('guardian name without signature',
--           v_png, 'Test Guardian', null, null, v_today, null, 'patient_consents_guardian_complete'),
--         ('guardian signature without date',
--           v_png, 'Test Guardian', null, v_png, null, null, 'patient_consents_guardian_complete'),
--         ('guardian signature without name',
--           v_png, null, null, v_png, v_today, null, 'patient_consents_guardian_complete'),
--         ('guardian name of only spaces',
--           v_png, '   ', null, v_png, v_today, null, 'patient_consents_guardian_complete'),
--         ('relationship with no guardian',
--           v_png, null, 'Mother', null, null, null, 'patient_consents_guardian_complete'),
--         ('witness signature not a PNG data URL',
--           v_png, null, null, null, null, 'data:image/jpeg;base64,AAAA', 'patient_consents_witness_signature_png_check'),
--         ('patient signature over 1,000,000 characters',
--           v_png_over_limit, null, null, null, null, null, 'patient_consents_signature_png_check'),
--         ('guardian signature over 1,000,000 characters',
--           v_png, 'Test Guardian', null, v_png_over_limit, v_today, null, 'patient_consents_guardian_signature_png_check'),
--         ('witness signature over 1,000,000 characters',
--           v_png, null, null, null, null, v_png_over_limit, 'patient_consents_witness_signature_png_check')
--       ) as cases(label, signature_png, guardian_name, guardian_relationship,
--                  guardian_signature_png, guardian_signed_on, witness_signature_png,
--                  expected_rejected_by)
--   loop
--     v_rejected_by := null;
--     begin
--       insert into public.patient_consents (
--         patient_id, patient_name, signed_on, signature_png,
--         guardian_name, guardian_relationship, guardian_signature_png,
--         guardian_signed_on, witness_signature_png
--       )
--       values (
--         v_patient_id, 'Test Patient', v_today, v_case.signature_png,
--         v_case.guardian_name, v_case.guardian_relationship, v_case.guardian_signature_png,
--         v_case.guardian_signed_on, v_case.witness_signature_png
--       );
--     exception when check_violation then
--       get stacked diagnostics v_rejected_by = constraint_name;
--     end;
--
--     if v_rejected_by is distinct from v_case.expected_rejected_by then
--       v_failures := v_failures || format(
--         '%s: expected %s, got %s',
--         v_case.label,
--         coalesce(v_case.expected_rejected_by, 'accepted'),
--         coalesce(v_rejected_by, 'accepted')
--       );
--     end if;
--   end loop;
--
--   if cardinality(v_failures) > 0 then
--     raise exception 'patient consent checks test FAILED: %', array_to_string(v_failures, '; ');
--   end if;
--   raise notice 'patient consent checks test passed';
-- end;
-- $test$;
-- rollback;
