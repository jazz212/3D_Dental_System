"use client";
/*installed this in the terminal
npm install @fullcalendar/react @fullcalendar/daygrid @fullcalendar/timegrid @fullcalendar/interaction
then imported the component in the dashboard
*/
import { useRef, useEffect, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import { fetchAppointmentsBetween } from "@/lib/appointments";

// One colour per status so a finished or missed visit doesn't look like one
// that is still expected. Cancelled visits are never loaded.
const STATUS_EVENT_COLORS = {
  confirmed: "#00685F",
  completed: "#6B7280",
  no_show: "#C2410C",
};
const DEFAULT_EVENT_COLOR = "#00685F";

// Turns one appointment row into the object FullCalendar draws. The whole
// row rides along so a click can open the details popup without refetching.
function toCalendarEvent(appointment) {
  return {
    id: String(appointment.id),
    title: appointment.patient_name,
    start: `${appointment.appointment_date}T${appointment.start_time}`,
    end: `${appointment.appointment_date}T${appointment.end_time}`,
    color: STATUS_EVENT_COLORS[appointment.status] || DEFAULT_EVENT_COLOR,
    extendedProps: { appointment },
  };
}

// refreshKey: the dashboard bumps it after any add, edit, delete or status
// change, so the calendar reloads together with the table.
// onAppointmentClick: called with the appointment row when a visit is clicked.
export default function CalendarView({ refreshKey, onAppointmentClick }) {
  const calendarRef = useRef(null); // ref to FullCalendar instance
  const wrapperRef = useRef(null); // ref to the outer wrapper we observe
  // The dates the calendar is showing, as "YYYY-MM-DD". Empty until
  // FullCalendar reports them on its first render.
  const [visibleStart, setVisibleStart] = useState("");
  const [visibleEnd, setVisibleEnd] = useState("");
  const [events, setEvents] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);

  // Re‑compute FullCalendar size whenever the wrapper (affected by sidebar) resizes
  useEffect(() => {
    if (!wrapperRef.current) return;
    const observer = new ResizeObserver(() => {
      calendarRef.current?.getApi()?.updateSize();
    });
    observer.observe(wrapperRef.current);
    return () => observer.disconnect();
  }, []);

  // Loads the visits for the month on screen. Runs again when staff move to
  // another month or when the dashboard reports a change.
  useEffect(() => {
    if (!visibleStart || !visibleEnd) return;
    // Set by the cleanup so a slow answer for a month staff already left
    // can't overwrite the month now on screen.
    let ignore = false;
    const loadEvents = async () => {
      try {
        const appointments = await fetchAppointmentsBetween(visibleStart, visibleEnd);
        if (ignore) return;
        setEvents(appointments.map(toCalendarEvent));
        setLoadFailed(false);
      } catch {
        if (ignore) return;
        // Clear the old month's visits, or they would stay on screen under
        // the error as if they belonged to the month now shown.
        setEvents([]);
        setLoadFailed(true);
      }
    };
    loadEvents();
    return () => {
      ignore = true;
    };
  }, [visibleStart, visibleEnd, refreshKey]);

  // FullCalendar calls this on first render and on every month change.
  // startStr and endStr begin with the date, which is all the query needs.
  const handleDatesSet = (dateInfo) => {
    setVisibleStart(dateInfo.startStr.slice(0, 10));
    setVisibleEnd(dateInfo.endStr.slice(0, 10));
  };

  const handleEventClick = (clickInfo) => {
    onAppointmentClick(clickInfo.event.extendedProps.appointment);
  };

  return (
    <div
      ref={wrapperRef}
      className="bg-white rounded-lg p-2 sm:p-4 border border-gray-200"
    >
      {loadFailed && (
        <p role="alert" className="mb-2 text-sm text-red-600">
          Couldn&apos;t load the calendar&apos;s appointments. Check your connection and refresh the page.
        </p>
      )}
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        events={events}
        datesSet={handleDatesSet}
        eventClick={handleEventClick}
        // A busy day shows three visits and a "+N more" link instead of
        // stretching the whole week row.
        dayMaxEvents={3}
        // Draw each visit as a filled bar; the default for timed events is a
        // small dot, which hides the status colour.
        eventDisplay="block"
        eventClassNames="cursor-pointer"
        height="auto"
      />
    </div>
  );
}
