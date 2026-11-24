# Flow Audit Report
Date: 2026-11-24 (Asia/Manila) | Scope: `.claude/system-overview.md`, `CLAUDE.md`, `PRODUCT.md`; all booking, patient, treatment, hours and notification helpers in `lib/`; staff screens (Dashboard, Add / Edit / Walk-in / Schedule popups, TimeSlotSelects, PatientPicker, UpcomingVisits, CalendarView, AppointmentDetailsPopup, AddPatient, PatientConsent, PatientRecords, MedicalRecords, TreatmentRecords, TreatmentRecordPopup, OperatingHoursEditor, Settings, NotificationBell, Navbar search, HelpMenu, DentalChart3D page); public AppointmentForm, BookAppointment, ClinicHoursText; all 20 files in `supabase/migrations/`; the Edge Function; the live schema (list_tables verbose, pg_constraint, pg_trigger, pg_policies, pg_proc source of all 16 public functions). No table rows were read. | Findings: 4 High, 18 Medium, 6 Low (12 need confirmation)

## Intended rules
R1. The clinic's opening hours come from one place (Settings, `clinic_settings.operating_hours`). Every booking form builds its times from them and the database refuses anything outside them. Evidence: `lib/clinicHours.js:5-8`, trigger `check_booking_within_clinic_hours` (`supabase/migrations/20261124130000_bookings_follow_clinic_hours.sql:68-123`).
R2. Nobody can book a time that has already passed, by clinic time (Asia/Manila). Evidence: `20261124130000_bookings_follow_clinic_hours.sql:1-2,108-112`, `app/components/staff/AddAppointmentPopup.js:29-30`.
R3. Only visits with status requested or confirmed hold a slot. A cancelled slot is free. Evidence: live constraint `appointment_details_no_overlap` (only counts requested/confirmed), `lib/appointments.js:175-177`.
R4. Status flow: requested can become confirmed or cancelled. Confirmed can become completed, cancelled or no_show. Nothing changes after completed, cancelled or no_show. Evidence: live `guard_appointment_status`, `lib/appointments.js:357-363`.
R5. No Show can only be set after the start time has passed. Completed can only be set on or after the visit's day. Evidence: `supabase/migrations/20261124140000_outcomes_only_after_visit_starts.sql:1-5,24-33`, `app/components/staff/Dashboard.js:772-791`.
R6. Changing a booking's date or time must follow R1 and R2. Changing anything else is never blocked, "so past visits can still be completed or corrected". Evidence: `20261124130000_bookings_follow_clinic_hours.sql:68-71`.
R7. A walk-in is a visit for right now: today, at the next free slot, with its length estimated from the services. Staff can change the time afterwards with Edit. visit_type can't change. Evidence: `lib/appointments.js:32-35,255-258`, `app/components/staff/AddWalkInPopup.js:27-30`.
R8. A patient record is only made at intake (Add Patient). Booking never creates a patient. A visit with no patient gets one at intake, when the visit is marked completed. Evidence: `lib/appointments.js:93-97`, `app/components/staff/AddPatient.js:104-110`, `supabase/migrations/20261124120000_confirm_request_no_new_patient.sql:1-8`.
R9. Returning patients are matched to their existing record, not duplicated. Evidence: `20261124120000_confirm_request_no_new_patient.sql:46-67`, `AddPatient.js:362-370`.
R10. One patient can have repeated intakes and many examinations. Each visit day on the record shows that day's exam. Evidence: `lib/patients.js:156-157`, `app/components/staff/MedicalRecords.js:38-40`, `lib/patientTimeline.js:6-7`.
R11. Staff can't book archived patients, and their records are read-only until restored. An online request from an archived patient makes them active again, and staff are told. Evidence: `MedicalRecords.js:384-389`, `lib/patients.js:129-131`, `app/components/staff/TreatmentRecords.js:167-174`, `Dashboard.js:283-289`, `20261124120000_confirm_request_no_new_patient.sql:71-77`, `app/components/staff/ScheduleRequestPopup.js:43-46`.
R12. Contact numbers are optional, but a number that is typed must be a Philippine number staff can call. Evidence: `lib/phoneNumber.js:1-9`, constraints `appointment_details_contact_number_format` and `patients_contact_number_format`.
R13. The patient gets an email once staff confirm a request. A failed email never undoes the booking, and the "sent" mark is released "so staff can try again". Evidence: `lib/appointmentRequests.js:97-119`, `supabase/functions/send-appointment-confirmation/index.ts:34-35,234-235`, `app/components/public/AppointmentForm.js:445`.
R14. Age is never typed in. It is worked out from the date of birth, and the whole-year age column is kept for the age-group filter. Evidence: `lib/patients.js:31-33`, `supabase/migrations/20261105000000_allow_infant_ages.sql:3-7`.
R15. Online requests must be for today or later, on an open day, and today's time window must not be over yet. Evidence: `20261124130000_bookings_follow_clinic_hours.sql:125-127,175-224`.
R16. Content must be truthful, and placeholders must be clearly marked. Evidence: `PRODUCT.md:58`.

## Findings
### High

#### H1. Cancelled and no-show visits still block their slot in every booking form - CONFIRMED BUG - Status flow / Frontend-backend mismatch
- Where: `lib/appointments.js:217-242` (`fetchBookedRanges` loads every visit on the date, whatever its status). It feeds `AddAppointmentPopup.js:53`, `EditAppointmentPopup.js:64`, `ScheduleRequestPopup.js:54` and `AddWalkInPopup.js:58`. Those slots are greyed out in `TimeSlotSelects.js:61,87` and refused on save (`AddAppointmentPopup.js:164-168`, `EditAppointmentPopup.js:175-179`, `ScheduleRequestPopup.js:83-86`). The walk-in suggestion skips them too (`lib/appointmentTimes.js:72-75`). Other side: the live constraint `appointment_details_no_overlap` only counts requested/confirmed visits, and `lib/appointments.js:175-177` says "a cancelled slot is free".
- What's wrong: the database frees a slot when a visit is cancelled, marked No Show or completed early, but the forms still treat the slot as taken.
- Why it matters in a clinic: a patient cancels at 10:00 and another caller wants that time, but staff can't pick 10:00. After a no-show at 2:00, the walk-in form suggests a later time although the chair is empty. The only workaround is deleting the cancelled visit, which also deletes its history (see M17).
- Suggested fix: make `fetchBookedRanges` load only visits whose status still holds a slot (the same statuses as the constraint), so the forms and the database agree.
- Breaks rule: R3

#### H2. Returning patients: no way to record a new exam or medical history, or to update their details - CONFIRMED BUG - Data integrity / Blocked workflow
- Where: `lib/patients.js:156-157` ("their most recent medical history (intake can be repeated) and every examination"), `MedicalRecords.js:38-40` and `lib/patientTimeline.js:6-7` (each visit day shows its own exam). Other side: the only code that saves these is `createPatientWithHistory` (`lib/patients.js:280-285`, which always inserts a new patient) and `createExamination` (`lib/patients.js:321-333`). They are called only from `AddPatient.js:218` and `AddPatient.js:258`, for the patient that form has just created (`AddPatient.js:104`: "The only place a patient record is made"). Diagnostic tests and consent work the same way (`AddPatient.js:278,297`). `lib/patients.js` has no function that updates profile fields; its only update is archive (`lib/patients.js:262-275`).
- What's wrong: exams, medical history, diagnostic tests and consent can only be recorded once, at first registration. A registered patient's name, contact number or address can't be changed anywhere.
- Why it matters in a clinic: at a returning patient's next visit the dentist can't record vital signs, a new intraoral exam or a newly reported allergy, and staff can't update a changed phone number. The only way is Add New Patient, which makes a second record for the same person.
- Suggested fix: add actions on the patient record to add a new examination, update the medical history (and diagnostic tests and consent) and edit the patient's details. They should reuse the intake steps but save against the existing patient instead of creating one.
- Breaks rule: R10, R9

#### H3. Once a first-time online request is confirmed, staff have no way to reach that patient - CONFIRMED BUG - Data integrity
- Where: `confirm_appointment_request` (the live source matches `20261124120000_confirm_request_no_new_patient.sql:86-91`) copies name, date, times, reason and notes into `appointment_details`. It copies no contact number, email or date of birth. `appointment_details` has no email column and no link back to the request (live schema). `lib/appointmentRequests.js:46-54` only loads requests that are still `requested`, so once a request is confirmed it, and its email, appear on no screen. Other side: `ScheduleRequestPopup.js:171-176` tells staff to "contact the patient directly at" that email, but only inside the popup, which then closes. `AppointmentDetailsPopup.js:18` shows the booking's contact as "N/A". At intake, `AddPatient.js:154-158` fills in only name and contact number, so staff have to ask again for the birth date the patient already typed online.
- What's wrong: for a new person (one the request doesn't match to an existing patient), the only contact detail the patient gave is lost from every staff screen as soon as the request is confirmed. Also, because the booking and the request aren't linked, cancelling or deleting the booking leaves the request marked "confirmed" forever.
- Why it matters in a clinic: when a dentist is sick and visits must be moved, or the confirmation email failed and the popup was closed, staff have no phone number or email for that patient anywhere in the dashboard.
- Suggested fix: when a request is confirmed, copy the requester's email and date of birth onto the booking, or store the request id on the booking. Then show those details in the appointment details popup and fill them in on the intake form.
- Breaks rule: R13 (its "contact the patient directly" fallback), R8

#### H4. One booking at a time for the whole clinic, which has two dentists - NEEDS CONFIRMATION - Date/time (overlapping slots)
- Where: the live constraint `appointment_details_no_overlap` allows one booking at a time for the whole clinic, because `appointment_details` has no dentist or chair column (also noted in `.claude/system-overview.md:74-75`). `PRODUCT.md:29,49` list two dentists. The dentist is only typed as free text afterwards, on the treatment record (`TreatmentRecordPopup.js:180-193`).
- What's wrong: only one patient can be booked for any given time. If both dentists treat patients at the same time, the second booking or walk-in is refused with "That time overlaps another appointment".
- Why it matters in a clinic: on a day both dentists work, half of the real capacity can't be booked, and walk-ins are sent away while a chair is free.
- Suggested fix: if the answer is A, keep the rule as it is. If B, add a dentist (or chair) to each booking, check overlaps per dentist or chair, and have the forms ask for it.
- Question (NEEDS CONFIRMATION only): Do the two dentists treat patients at the same time? A: No, there is one chair, so keep one booking at a time for the clinic. B: Yes, so overlaps should be checked per dentist (or per chair).

### Medium

#### M1. Edit can move a Completed, No Show or Cancelled visit to another date - CONFIRMED BUG - Status flow
- Where: Edit is offered for every status (`Dashboard.js:470-478`, `MedicalRecords.js:836-843`). `EditAppointmentPopup.js:27-33,166-170` accepts any date from today on, and `lib/appointments.js:270-288` saves it. Other side: `check_outcome_after_visit_starts` only runs when the status changes and stops early when it doesn't (`20261124140000_outcomes_only_after_visit_starts.sql:20-22,41-44`). `check_booking_within_clinic_hours` only checks opening hours and "not in the past" (`20261124130000_bookings_follow_clinic_hours.sql:97-112`).
- What's wrong: a visit marked Completed today can be moved to next week and stays Completed. A No Show can be moved into the future. A Cancelled visit can be "rescheduled" but stays Cancelled and hidden from the calendar.
- Why it matters in a clinic: records show treatment completed on a day that hasn't happened yet. Staff who reschedule a cancelled visit believe the patient is booked, but nothing holds that slot.
- Suggested fix: only allow date and time changes while a visit is requested or confirmed. For other statuses, hide the date and time fields and also refuse the change in the database. Notes and the patient link can stay editable.
- Breaks rule: R5

#### M2. The time of a visit that has already started can't be changed, though the form offers it - CONFIRMED BUG - Frontend-backend mismatch / Walk-in
- Where: end times in the form are never greyed out because time has passed (`TimeSlotSelects.js:83-90`). `lib/appointments.js:32-35` says staff can change a walk-in's estimated time afterwards with Edit. Other side: the trigger re-checks every change to the date, start or end, and refuses it when the visit's start is already before now, with error TP004 (`20261124130000_bookings_follow_clinic_hours.sql:86-91,108-112`).
- What's wrong: once a visit has started, changing only its end time fails with "That time has already passed. Pick a later time.", which points at the wrong field. The promise in `20261124130000_bookings_follow_clinic_hours.sql:69-71` that past visits "can still be completed or corrected" doesn't hold for times.
- Why it matters in a clinic: a walk-in estimated at 30 minutes runs to an hour, or staff want to record when yesterday's visit really ended. They pick the new end time, press Save and get an error.
- Suggested fix: on an update, apply the "already passed" check only when the start date or time itself changes, so the end time of a running or past visit can be corrected. Alternatively, grey out the time fields for visits that have started and say why.
- Breaks rule: R6, R7

#### M3. The public time windows are fixed at 9:00 AM to 5:00 PM while the hours can be edited - CONFIRMED BUG - Date/time
- Where: `AppointmentForm.js:28-34`, the live check `appointments_preferred_time_window_check`, and the list of windows inside `submit_appointment_request` (`20261124130000_bookings_follow_clinic_hours.sql:208-224`). Other side: `lib/clinicHours.js:5-8` ("The clinic's opening hours come from one place"), and the hours editor offers any time from 6 AM to 10 PM for each day (`OperatingHoursEditor.js:36-46`).
- What's wrong: if Saturday is set to 9 to 12, patients can still ask for "Afternoon (2:00 PM - 5:00 PM)" on Saturday. If the clinic opens at 8 AM or closes at 7 PM, those hours can't be asked for at all. For today, the windows are checked against fixed end times (11 AM, 2 PM, 5 PM), not the real closing time.
- Why it matters in a clinic: patients ask for times when the clinic is closed, and staff have to contact them to pick another time.
- Suggested fix: build the windows from the saved hours of the chosen date (or hide windows outside them), and have `submit_appointment_request` check against those hours instead of a fixed list.
- Breaks rule: R1, R15

#### M4. The Upcoming Visits panel lists cancelled and no-show visits as if the patients are coming - CONFIRMED BUG - Status flow / Contradictory UI
- Where: `lib/appointments.js:156-163` (no status filter). `UpcomingVisits.js:69-91` shows the visits without any status, and the details popup it opens has no status row (`AppointmentDetailsPopup.js:16-28`). Other side: the calendar leaves cancelled visits out (`lib/appointments.js:175-177,185`), and `Dashboard.js:144-152` already notes that "those patients aren't coming".
- What's wrong: the same cancelled visit is missing from the calendar but listed under Upcoming Visits, and nothing on the panel or in its popup says it is cancelled.
- Why it matters in a clinic: staff at the desk prepare for, or call, patients who already cancelled.
- Suggested fix: leave cancelled visits out of the panel (or show a status pill on each row), and add the status to the details popup.
- Breaks rule: R3

#### M5. A failed confirmation email can't be resent - CONFIRMED BUG - Dead UI
- Where: `index.ts:34-35,234-236` release the "sent" mark so that "staff can try again". Other side: the email is only sent from inside `confirmAppointmentRequest` (`lib/appointmentRequests.js:97-100`). After a failure `ScheduleRequestPopup.js:186-194` only offers Close, and the request leaves Pending Requests (`lib/appointmentRequests.js:52`).
- What's wrong: the Edge Function is designed for a retry, but no screen lets staff retry.
- Why it matters in a clinic: the patient never gets the confirmation, and staff have no button to send it again (and, per H3, no address left on screen to write to).
- Suggested fix: add a "Resend confirmation email" action on bookings that came from a request. This needs the booking-to-request link from H3.
- Breaks rule: R13

#### M6. With the current sender, confirmation emails can't reach patients - CONFIRMED BUG - Other
- Where: `index.ts:8` (the sender is Resend's test address) and `index.ts:231-233` (that sender can only email the Resend account's own address); also `PRODUCT.md:30`. Other side: the public form promises "We'll email you to confirm your booking" (`AppointmentForm.js:445`), and `HelpMenu.js:39` tells staff "The patient gets a confirmation email."
- What's wrong: as configured, every confirmation to a real patient is rejected by the email provider.
- Why it matters in a clinic: every confirmation ends in the "email couldn't be sent" warning, and patients wait for an email that never comes.
- Suggested fix: verify a clinic domain with the email provider and change the sender. Until then, change the public text and the Help guide to say the clinic will contact the patient.
- Breaks rule: R13, R16

#### M7. The age-group filter uses the patient's age at registration - CONFIRMED BUG - Data integrity
- Where: `lib/patients.js:31-33` (the age is stored "for the age-group filter") and `lib/patients.js:241-244` (the filter uses that stored age). The age is only worked out at insert (`buildPatientRow`, `lib/patients.js:23-42`, used only at `lib/patients.js:283`), and nothing updates it later. Other side: the list itself shows the age worked out from the birth date (`PatientRecords.js:441`, `lib/age.js:95-99`).
- What's wrong: a child registered at 12 still appears under "Child (0-12)" years later, while the same row says "15 years".
- Why it matters in a clinic: lists filtered by age group (for example for children's check-ups) are wrong and contradict the age shown on the same row.
- Suggested fix: turn the chosen age group into a range of birth dates counted from today and filter on the date of birth. Use the stored age only for patients without a birth date.
- Breaks rule: R14

#### M8. Visits booked by staff and walk-ins get no duplicate check at intake - CONFIRMED BUG - Data integrity
- Where: online requests are matched to existing patients (`20261124120000_confirm_request_no_new_patient.sql:46-67`). Other side: a visit whose patient name was typed in goes straight to the new-patient form at Mark Completed (`Dashboard.js:291-293`). `AddPatient.js:362-370` only warns in text, and `createPatientWithHistory` (`lib/patients.js:280-285`) inserts without looking for the same name or birth date. The booking picker hides archived patients (`lib/patients.js:141`), so a returning archived patient can never be picked and always ends up at intake.
- What's wrong: the matching rule is enforced on the online path but skipped on the staff path.
- Why it matters in a clinic: duplicate records split one patient's allergies, X-rays and balance across two charts.
- Suggested fix: at intake from a visit (and in Add New Patient), search active and archived patients by name and birth date first, and offer to link or restore an existing record before creating a new one.
- Breaks rule: R9

#### M9. 3D Chart marks disappear when staff leave the page, with no warning - CONFIRMED BUG - Dead UI
- Where: `DentalChart3D.js:16` (findings "are not saved yet"). The page only says "Mark caries and restorations on each tooth." (`DentalChart3D.js:126-129`) and has no notice. Background: `PRODUCT.md:25`. Other side: `PRODUCT.md:58` (placeholders must be clearly marked).
- What's wrong: the chart looks like a working part of the record, but everything marked on it is lost.
- Why it matters in a clinic: a dentist charts a full mouth, goes back to the record and loses all the findings.
- Suggested fix: show a clear "practice only, not saved yet" notice on the chart page and on the button that opens it, until saving exists.
- Breaks rule: R16

#### M10. A new patient's intake (history, allergies, consent) can only be opened after their visit is marked Completed - NEEDS CONFIRMATION - Status flow
- Where: Mark Completed leads to intake (`Dashboard.js:283-293`), "Register patient" is only offered for completed visits (`Dashboard.js:792-800`), and `AddPatient.js:107-110` describes this. Other side: the intake itself is written for before treatment: "Please wait for the dentist to continue your examination" (`AddPatient.js:830-834`), the consent covers "any dental procedure that will be rendered" (`PatientConsent.js:271-279`), and `MedicalRecords.js:438-439` notes that treatment without consent is the clinic's risk.
- What's wrong: from a booked visit or walk-in, staff must mark the visit Completed to reach intake. The other route (Add New Patient, then Edit the visit to link it) isn't described in the Help guide.
- Why it matters in a clinic: allergies and consent end up recorded after treatment, or the visit shows Completed while the patient is still in the waiting area.
- Suggested fix: if A, offer "Register patient" on confirmed visits and leave the status alone, and mark the visit Completed after treatment. If B, keep the current order.
- Question (NEEDS CONFIRMATION only): When should a new patient's intake happen for a booked visit or a walk-in? A: when they arrive, before treatment. B: after treatment, as now.

#### M11. Mark No Show is one click and can't be undone - NEEDS CONFIRMATION - Status flow
- Where: only Cancel asks for confirmation (`Dashboard.js:311-317`). No Show is offered as soon as the start time passes (`Dashboard.js:782-791`, `20261124140000_outcomes_only_after_visit_starts.sql:24-28`). The live `guard_appointment_status` allows no change away from no_show.
- What's wrong: a mis-click, or marking a patient who is just running late, can't be reversed.
- Why it matters in a clinic: a patient arrives 10 minutes late after being marked No Show. Their visit can't be marked Completed, so the treatment can't be linked to it. Staff have to add a walk-in, and that form won't suggest the freed slot (H1).
- Suggested fix: depends on the answer. Either allow No Show to go back to Confirmed or Completed on the same day, or keep it final and ask "Are you sure?" first.
- Question (NEEDS CONFIRMATION only): A: allow No Show to be undone on the same day. B: keep it final, but confirm before saving.

#### M12. Walk-ins start at the next half hour, never now, and there is no waiting list - NEEDS CONFIRMATION - Walk-in vs scheduled
- Where: the walk-in suggestion takes the first half-hour slot that hasn't started yet (`lib/appointmentTimes.js:61-80`; line 66 skips the current half hour; `lib/clinicHours.js:12-13`), and the database refuses a start before now (TP004, `20261124130000_bookings_follow_clinic_hours.sql:108-112`). When nothing fits today, staff are told to "Book an appointment instead" (`AddWalkInPopup.js:94`). Other side: `lib/appointments.js:255` describes a walk-in as "a booking made at the desk for right now".
- What's wrong: a patient who arrives at 10:05 while the chair is free is booked for 10:30. When today is full there is no queue, only a referral to another day.
- Why it matters in a clinic: walk-ins wait up to 29 minutes in front of a free chair, or are sent away when a cancellation later frees a slot.
- Suggested fix: depends on the answers. Either let a walk-in start at the current time (rounded down to the minute), or keep the next half hour. Separately, decide whether a same-day waiting list is wanted.
- Question (NEEDS CONFIRMATION only): A: a walk-in starts now. B: a walk-in starts at the next half hour (as now). Also: is a same-day waiting list for walk-ins wanted (yes / no)?

#### M13. Archiving a patient: one click, no warning, and their upcoming visits stay booked - NEEDS CONFIRMATION - Data integrity
- Where: `PatientRecords.js:114-127,164-181` (no confirmation and no check), `lib/patients.js:262-275`. Other side: "Archived patients can't be booked" (`MedicalRecords.js:384-389`), Mark Completed then refuses to record treatment (`Dashboard.js:296-300`), and an online request quietly makes the patient active again (`20261124120000_confirm_request_no_new_patient.sql:71-77`).
- What's wrong: a patient with future visits can be archived by accident in one click, and their visits stay on the calendar.
- Why it matters in a clinic: the patient comes in, is treated, and then the treatment can't be recorded until someone restores the record.
- Suggested fix: depends on the answer. In every case, ask for confirmation before archiving.
- Question (NEEDS CONFIRMATION only): When a patient with future visits is archived: A: block archiving until those visits are cancelled. B: cancel them automatically. C: allow it, but show a warning listing them.

#### M14. Changing the clinic hours doesn't check existing bookings - NEEDS CONFIRMATION - Date/time
- Where: `OperatingHoursEditor.js:171-188` and `lib/clinicSettings.js:22-39` save the hours without looking at bookings. The trigger only re-checks a booking when its own date or time changes (`20261124130000_bookings_follow_clinic_hours.sql:86-91,120-123`). `TimeSlotSelects.js:35-39` shows such a time as "(current)".
- What's wrong: bookings that fall outside the new hours stay booked, and nobody is told.
- Why it matters in a clinic: Saturdays are closed, but confirmed Saturday patients still come.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): A: block saving while bookings fall outside the new hours. B: save, then list the affected bookings for staff to move. C: save without a check (as now).

#### M15. Patients are never told when a request is declined, or when a booking is cancelled or moved - NEEDS CONFIRMATION - Other
- Where: the only email is the confirmation (`index.ts:1,217`). Declining (`lib/appointmentRequests.js:121-143`), cancelling (`lib/appointments.js:367-387`) and editing (`lib/appointments.js:270-288`) send nothing. Other side: the public form promises "We'll email you to confirm your booking" (`AppointmentForm.js:445`).
- What's wrong: a declined patient keeps waiting for an email. A rescheduled patient still has the old time in their confirmation email.
- Why it matters in a clinic: patients come at the old time, or never hear back.
- Suggested fix: depends on the answer. If B, the dashboard must at least show how to reach the patient (H3).
- Question (NEEDS CONFIRMATION only): When a request is declined, or a booking is cancelled or rescheduled: A: email the patient automatically each time. B: staff contact the patient themselves.

#### M16. The public form asks for no phone number, and contact numbers are optional everywhere - NEEDS CONFIRMATION - Required vs optional
- Where: `AppointmentForm.js:55-66` (name, email, birth date, date, time window, reasons and notes only). `submit_appointment_request` has no phone parameter. The staff forms only check the format of a number (`lib/phoneNumber.js:14-17`, `AddAppointmentPopup.js:145-150`). Other side: `BookAppointment.js:15-16` says "our team will contact you", and many patients are older adults (`PRODUCT.md:12`).
- What's wrong: an online patient can only be reached by email, and a staff booking can be saved with no way to contact the patient at all.
- Why it matters in a clinic: last-minute changes need a call, and email may not be read in time.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): A: add a required mobile number to the public form and require one on staff bookings. B: add an optional phone number to the public form. C: keep email only (as now).

#### M17. Delete is offered for every visit, including completed ones, and erases its history - NEEDS CONFIRMATION - Data integrity
- Where: Delete is offered for every status (`Dashboard.js:808-814`), `lib/appointments.js:389-402`. In the live database, deleting a visit also deletes its `appointment_status_history` rows (ON DELETE CASCADE) and its notifications, and clears `treatment_records.appointment_id` (SET NULL). Other side: the live `guard_appointment_status` protects the status stamps "so they can't be edited directly", which shows the status log is meant to be a record.
- What's wrong: one click (after a confirmation box) removes a completed visit and its whole status history.
- Why it matters in a clinic: a completed visit disappears from the patient's timeline, and its treatment entry is no longer tied to any visit.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): A: allow Delete only for visits made by mistake (for example, still confirmed and in the future) and use Cancel otherwise. B: allow deleting any visit (as now).

#### M18. Consent must be signed by the patient, even for babies and children - NEEDS CONFIRMATION - Required vs optional
- Where: `PatientConsent.js:219-221` ("The patient needs to sign"), `PatientConsent.js:263-279` (the statement is in the first person), `PatientConsent.js:298-300`. Ages from 0 are accepted (`20261105000000_allow_infant_ages.sql:1`). For a visit, the treatment form only opens after the consent is saved (`AddPatient.js:297-304`).
- What's wrong: there is no field for a parent or guardian, so a parent has to sign as if they were the child.
- Why it matters in a clinic: the signed consent, a legal record under the Data Privacy Act, names the wrong signer.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): For minors: A: add the guardian's name and relationship and let the guardian sign. B: keep the patient's signature only.

### Low

#### L1. The Export button on Patient Records does nothing - CONFIRMED BUG - Dead UI
- Where: `PatientRecords.js:256-258` (the button has no click handler).
- What's wrong: the button looks active but does nothing.
- Why it matters in a clinic: staff press it, nothing happens, and they assume it is broken.
- Suggested fix: hide it until an export exists, or build the export, keeping the privacy rules for exported patient data in mind.

#### L2. Visits opened from Upcoming Visits, the top-bar search or a notification show walk-ins as "Booked" and an empty "Created" date - CONFIRMED BUG - Contradictory UI
- Where: the queries `lib/appointments.js:159`, `lib/appointments.js:204` and `lib/notifications.js:70` don't load visit_type, and the first and last also don't load created_at. They feed the details popup through `Dashboard.js:556-560`, `Navbar.js:97-100` and the bell. Other side: `AppointmentDetailsPopup.js:25-26` falls back to "Booked", and `AppointmentDetailsPopup.js:44-46` prints "Created" followed by nothing. The table and calendar load full rows (`lib/appointments.js:121,182`).
- What's wrong: the same visit shows a different visit type depending on where it was opened.
- Why it matters in a clinic: staff can't tell from these views whether the patient walked in or booked ahead.
- Suggested fix: load visit_type, created_at and status (see M4) in those three queries.

#### L3. A start time is offered during its first minute, but the database refuses it - CONFIRMED BUG - Date/time
- Where: `lib/clinicHours.js:71,75` and `lib/appointmentTimes.js:66` compare whole minutes, so at 10:30:20 the 10:30 slot still counts as not started. Other side: the trigger compares to the second (`20261124130000_bookings_follow_clinic_hours.sql:108-109`) and raises TP004. The walk-in form has no time picker, yet the message tells staff to "Pick a later time" (`AddWalkInPopup.js:149-172`).
- What's wrong: the form and the database disagree for up to a minute at the start of every slot.
- Why it matters in a clinic: a save at the start of a slot fails with a message staff can't act on in the walk-in form.
- Suggested fix: treat a slot as passed once its minute has begun, or have the trigger compare at minute precision.

#### L4. "Archived records are read-only" only applies to treatment records - CONFIRMED BUG - Contradictory UI
- Where: `TreatmentRecords.js:167-174` makes treatment records read-only for archived patients. Other side: an archived patient's page still allows uploading and deleting X-rays (`MedicalRecords.js:281-286` passes no archived flag; `PatientImagingGallery.js:258,389`) and editing visits (`MedicalRecords.js:304-310`). The database doesn't enforce the rule either: the `treatment_records` policies only check `is_staff()`.
- What's wrong: the rule is enforced on one part of the record and skipped on the others.
- Why it matters in a clinic: staff are told the record is read-only, yet some of it can still be changed.
- Suggested fix: pass the archived state to the gallery and to the visit rows and hide their change buttons, or stop calling the record read-only.
- Breaks rule: R11

#### L5. One email per patient prevents a parent and child from sharing an email - NEEDS CONFIRMATION - Required vs optional
- Where: the live unique constraint `patients_email_key`, and the intake error "A patient with this email already exists." (`AddPatient.js:227-228`). Other side: `20261124120000_confirm_request_no_new_patient.sql:46-48` accepts that "a parent may book for their child with their own email".
- What's wrong: a child whose parent is already registered with the family email can't have that email on their own record.
- Why it matters in a clinic: the child's record ends up with no email, so emails and record matching for the child rely on name and birth date only.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): A: allow the same email on several patients, and keep matching by email plus name. B: keep one email per patient and leave the child's email empty.

#### L6. Patient-data tables have mixed delete rules toward `patients` - NEEDS CONFIRMATION - Data integrity
- Where (live foreign keys): `patient_medical_history`, `intraoral_examinations`, `patient_images`, `tooth_records` and `appointments` use ON DELETE CASCADE. `treatment_records`, `diagnostic_tests` and `patient_consents` use RESTRICT. `appointment_details` uses SET NULL. The RLS policy "Staff can delete patients" exists. The app only hard-deletes a patient in the intake clean-up (`lib/patients.js:305-308`). Note: this differs from the brief I was given, which said these keys are NO ACTION.
- What's wrong: whether a patient can be deleted, and what goes with them, depends on which records they happen to have.
- Why it matters in a clinic: if a patient is ever deleted (in the Supabase Table Editor, or by a future button) and has no treatment or consent rows, their medical history, exams, X-ray entries and online requests disappear without warning, and the X-ray files stay in storage with nothing pointing to them.
- Suggested fix: depends on the answer.
- Question (NEEDS CONFIRMATION only): A: patients are never hard-deleted, so every key should block the delete (the intake clean-up still works, because nothing is attached yet at that point). B: deleting a patient is allowed and should remove everything, including the storage files.

## Questions for you
1. (H4) Can the two dentists treat patients at the same time? A: no, keep one booking at a time for the clinic. B: yes, check overlaps per dentist (or per chair).
2. (M10) When should a new patient's intake happen for a booked visit or walk-in? A: on arrival, before treatment, without marking the visit Completed. B: after treatment, as now.
3. (M11) Should Mark No Show be reversible? A: yes, on the same day. B: no, but ask "Are you sure?" first.
4. (M12) Should a walk-in start now or at the next half hour? A: now. B: next half hour (as now). Also: is a same-day waiting list for walk-ins wanted (yes / no)?
5. (M13) When a patient with future visits is archived: A: block it. B: cancel the visits automatically. C: allow it with a warning listing them.
6. (M14) When the hours are changed and bookings fall outside them: A: block the save. B: save, then list the affected bookings. C: save without a check (as now).
7. (M15) When a request is declined or a booking is cancelled or moved: A: email the patient automatically. B: staff contact the patient themselves.
8. (M16) Phone number on bookings: A: required on the public form and on staff bookings. B: optional on the public form. C: email only (as now).
9. (M17) Which visits can be deleted? A: only visits made by mistake (still confirmed, in the future). Use Cancel otherwise. B: any visit (as now).
10. (M18) Consent for minors: A: add a guardian's name and relationship and let the guardian sign. B: patient signature only.
11. (L5) Can several patients share one email (for example a parent and child)? A: yes. B: no, leave the child's email empty.
12. (L6) Can a patient ever be hard-deleted? A: never, so make every key block the delete. B: yes, and it should remove everything, including storage files.

## Not checked
- Behaviour that only shows in a browser: greyed-out options, phone date pickers, live updates of the notification bell, and how long popups stay open. This was a read-only code and schema audit; nothing was run.
- The saved opening hours themselves. The `clinic_settings` row was not read (it isn't a system catalog). `pg_stat_user_tables` shows the row has been updated, so it exists, but its content wasn't seen.
- Whether the Resend account has a verified domain, and whether the deployed Edge Function matches the repo file. Only `supabase/functions/send-appointment-confirmation/index.ts` was read.
- Staff devices' clock and timezone. The forms use the browser clock for "today" and "already passed" (for example `Dashboard.js:888-897`, `lib/clinicHours.js:70-71`), while the database uses Asia/Manila. A device set to another timezone would make them disagree; this can't be checked from here.
- The migration history: the live list of applied migrations uses different timestamps and names than the repo files (for example, there is no entry for `confirm_request_safe_patient_match`). I compared the live source of `confirm_appointment_request`, `submit_appointment_request`, `check_booking_within_clinic_hours`, `check_outcome_after_visit_starts`, `clinic_hours_for`, `get_operating_hours` and `refresh_notifications` with the latest files, and they match.
- Inside the DiagnosticTests step, the Login screen, the internals of the 3D chart's model and picker, and the storage bucket's settings beyond its policies.
- No build, lint or tests were run.
