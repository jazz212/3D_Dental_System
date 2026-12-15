// The appointment_details statuses of a visit that is still going to happen:
// it holds its time slot, and it belongs in "upcoming" lists. completed,
// cancelled and no_show are over. Must match the database's no-overlap rule
// (appointment_details_no_overlap), which counts only these two, so the
// forms, the lists and the database agree.
export const ACTIVE_APPOINTMENT_STATUSES = ["requested", "confirmed"];
