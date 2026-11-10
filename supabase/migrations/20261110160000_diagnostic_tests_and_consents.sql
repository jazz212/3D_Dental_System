-- Steps 4 and 5 of the intake form (Diagnostic Tests, Patient Consent) were
-- shown to staff but saved nothing. The consent is a legal record under the
-- Data Privacy Act; the diagnostic tests are the dentist's findings. Both
-- are now stored. Additive only.

-- One row per filled-in Diagnostic Tests form (a visit's findings).
create table public.diagnostic_tests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  radiographic_interpretation text,
  -- Numbered free-text lists, kept in the order typed.
  tentative_diagnosis text[] not null default '{}',
  treatment_plan text[] not null default '{}',
  recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- The per-tooth test rows. table_number keeps the form's "Table 1, Table 2"
-- grouping; row_number keeps the order within a table. Values are the short
-- free text the paper form uses ("Grade I", "Tender", "3s").
create table public.diagnostic_test_results (
  id uuid primary key default gen_random_uuid(),
  diagnostic_test_id uuid not null references public.diagnostic_tests(id) on delete cascade,
  table_number smallint not null check (table_number >= 1),
  row_number smallint not null check (row_number >= 1),
  tooth_number text,
  mobility text,
  palpation text,
  percussion text,
  hot_test text,
  cold_test text
);

-- The signed consent. The signature is the drawn PNG as a data URL; kept in
-- the row (not Storage) so the legal record is one thing, under one RLS rule.
-- RESTRICT: a patient with a signed consent is archived, never deleted.
create table public.patient_consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  patient_name text not null check (length(btrim(patient_name)) > 0),
  signature_png text not null check (
    signature_png like 'data:image/png;base64,%' and length(signature_png) <= 1000000
  ),
  signed_on date not null,
  witness_name text,
  examined_by text,
  examined_on date,
  recorded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index diagnostic_tests_patient_id_idx on public.diagnostic_tests (patient_id);
create index diagnostic_test_results_test_id_idx on public.diagnostic_test_results (diagnostic_test_id);
create index patient_consents_patient_id_idx on public.patient_consents (patient_id);

alter table public.diagnostic_tests enable row level security;
alter table public.diagnostic_test_results enable row level security;
alter table public.patient_consents enable row level security;

-- Same rule as the other patient tables: signed-in staff only.
create policy "Staff can view diagnostic tests"
on public.diagnostic_tests for select to authenticated using (public.is_staff());
create policy "Staff can insert diagnostic tests"
on public.diagnostic_tests for insert to authenticated with check (public.is_staff());
create policy "Staff can delete diagnostic tests"
on public.diagnostic_tests for delete to authenticated using (public.is_staff());

create policy "Staff can view diagnostic test results"
on public.diagnostic_test_results for select to authenticated using (public.is_staff());
create policy "Staff can insert diagnostic test results"
on public.diagnostic_test_results for insert to authenticated with check (public.is_staff());
create policy "Staff can delete diagnostic test results"
on public.diagnostic_test_results for delete to authenticated using (public.is_staff());

-- A signed consent is never edited or deleted from the app: view and add only.
create policy "Staff can view patient consents"
on public.patient_consents for select to authenticated using (public.is_staff());
create policy "Staff can insert patient consents"
on public.patient_consents for insert to authenticated with check (public.is_staff());

-- Undo (run by hand if this migration has to be rolled back):
-- drop table public.patient_consents;
-- drop table public.diagnostic_test_results;
-- drop table public.diagnostic_tests;
