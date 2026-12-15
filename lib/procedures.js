// The procedures a treatment record can be for, as staff will pick them.
//   label: saved as the record's procedure, as this exact text.
//   conditionId: the 3D chart mark the procedure stands for, or null when
//     it has no mark on the chart. Only "work done" marks have one.
//   needsTooth: the procedure is done on a tooth, so a tooth number goes
//     with it.
//   isOther: the choice for anything not on the list; the procedure is
//     typed, and it never changes the chart.
// Marking work on the 3D chart creates a record with the mapped label (the
// database has the same two labels, in chart_condition_procedure in
// 20261215170000_chart_treatment_sync.sql; lib/chartTreatmentSync.test.mjs
// checks they match). Older records keep the text they were saved with.
export const PROCEDURES = [
  { label: "Filling (Pasta)", conditionId: "restoration", needsTooth: true },
  { label: "Tooth Extraction", conditionId: "extracted", needsTooth: true },
  { label: "Cleaning", conditionId: null, needsTooth: false },
  { label: "Check-up", conditionId: null, needsTooth: false },
  // The clinic's other services (as on the booking form), with no chart mark.
  { label: "Root Canal Treatment", conditionId: null, needsTooth: true },
  { label: "Wisdom Tooth Surgery", conditionId: null, needsTooth: true },
  { label: "Crown / Bridge", conditionId: null, needsTooth: true },
  { label: "Veneers", conditionId: null, needsTooth: true },
  { label: "Dentures", conditionId: null, needsTooth: false },
  { label: "Braces / Orthodontics", conditionId: null, needsTooth: false },
  { label: "Dental Implant", conditionId: null, needsTooth: true },
  { label: "Teeth Whitening", conditionId: null, needsTooth: false },
  { label: "X-Ray", conditionId: null, needsTooth: false },
  { label: "Other (type it)", conditionId: null, needsTooth: false, isOther: true },
];

// The 3D chart marks that mean work was done, so they get a treatment
// record. Caries and planned extraction are findings and plans, never billed.
export const WORK_DONE_CONDITIONS = PROCEDURES.filter((procedure) => procedure.conditionId).map(
  (procedure) => procedure.conditionId,
);

// The procedure label for a work-done mark, or null for any other mark.
export function procedureForCondition(conditionId) {
  return PROCEDURES.find((procedure) => procedure.conditionId === conditionId)?.label ?? null;
}
