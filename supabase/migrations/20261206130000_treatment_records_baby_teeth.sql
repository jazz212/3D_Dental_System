-- The 3D dental chart now charts patients 6 and under on the primary (baby)
-- teeth (20261206120000_dental_chart_baby_teeth.sql), so treatments done on
-- those teeth must be recordable too.
--
-- One change: treatment_records.tooth_numbers also accepts the FDI baby-tooth
-- numbers 51-55, 61-65, 71-75, 81-85.
--
-- Additive only: no existing rows are changed or deleted. Every saved record
-- today uses adult teeth (11-48) or no tooth, so the new check accepts them all.

begin;

-- FDI numbering, permanent teeth 11-48 plus primary (baby) teeth 51-85: the
-- same sets the 3D chart shows. null = no specific tooth (e.g. cleaning).
alter table public.treatment_records
  drop constraint treatment_records_tooth_numbers_fdi,
  add constraint treatment_records_tooth_numbers_fdi check (
    tooth_numbers is null
    or (
      cardinality(tooth_numbers) > 0
      and tooth_numbers <@ array[
        -- permanent (adult) teeth
        11,12,13,14,15,16,17,18,
        21,22,23,24,25,26,27,28,
        31,32,33,34,35,36,37,38,
        41,42,43,44,45,46,47,48,
        -- primary (baby) teeth
        51,52,53,54,55,
        61,62,63,64,65,
        71,72,73,74,75,
        81,82,83,84,85
      ]::smallint[]
    )
  );

commit;

-- ROLLBACK (run by hand if this migration has to be undone).
--
-- Put back the adult-only tooth check:
-- WARNING: re-adding this check FAILS while any record with a baby tooth
-- (51-85) in tooth_numbers exists in public.treatment_records. Making it pass
-- means deleting or editing those rows, which loses saved patient treatment
-- and billing data: do not do that without the user's explicit OK. Check
-- first with:
--   select count(*) from public.treatment_records
--   where tooth_numbers && array[51,52,53,54,55,61,62,63,64,65,
--                                71,72,73,74,75,81,82,83,84,85]::smallint[];
--
-- alter table public.treatment_records
--   drop constraint treatment_records_tooth_numbers_fdi,
--   add constraint treatment_records_tooth_numbers_fdi check (
--     tooth_numbers is null
--     or (
--       cardinality(tooth_numbers) > 0
--       and tooth_numbers <@ array[
--         11,12,13,14,15,16,17,18,
--         21,22,23,24,25,26,27,28,
--         31,32,33,34,35,36,37,38,
--         41,42,43,44,45,46,47,48
--       ]::smallint[]
--     )
--   );
