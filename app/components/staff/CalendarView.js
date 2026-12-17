"use client";
/*installed this in the terminal
npm install @fullcalendar/react @fullcalendar/daygrid @fullcalendar/timegrid @fullcalendar/interaction
then imported the component in the dashboard
*/
import { useRef, useEffect, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import { fetchAppointmentsBetween } from "@/lib/appointments";
import { getLocalDateString } from "@/lib/appointmentTimes";
import { describeClosureTime, fetchClosuresBetween } from "@/lib/clinicClosures";
import CalendarDayDot from "./CalendarDayDot";

// "YYYY-MM-DD" -> that day's appointments. The rows arrive sorted by date
// and start time (fetchAppointmentsBetween), so each day's list is already
// in time order.
function groupAppointmentsByDate(appointments) {
  const appointmentsByDate = {};
  for (const appointment of appointments) {
    const date = appointment.appointment_date;
    if (!appointmentsByDate[date]) {
      appointmentsByDate[date] = [];
    }
    appointmentsByDate[date].push(appointment);
  }
  return appointmentsByDate;
}

// A clinic closure under the day's number: "Closed", or for part of a day its
// hours ("Closed 1:00 PM – 5:00 PM"). A narrow calendar (phones) has no room
// for the hours, so it says "Part closed"; the hours stay in the title and for
// screen readers.
function DayClosure({ closure }) {
  const closureTime = describeClosureTime(closure);
  const isWholeDay = closureTime === "Whole day";
  const fullText = isWholeDay ? "Clinic closed all day" : `Clinic closed ${closureTime}`;
  return (
    <span
      title={closure.reason ? `${fullText}: ${closure.reason}` : fullText}
      className="text-right text-xs font-medium leading-tight text-red-700"
    >
      <span className="sr-only">{fullText}</span>
      <span aria-hidden="true" className="@2xl:hidden">{isWholeDay ? "Closed" : "Part closed"}</span>
      <span aria-hidden="true" className="hidden @2xl:inline">
        {isWholeDay ? "Closed" : `Closed ${closureTime}`}
      </span>
    </span>
  );
}

// todayString: the clinic's date, so the highlighted day is the clinic's
// today whatever time zone this device is set to.
// refreshKey: the dashboard bumps it after any add, edit, delete or status
// change, so the calendar reloads together with the table.
// onAppointmentClick: called with the appointment row when a visit is clicked.
export default function CalendarView({ refreshKey, todayString, onAppointmentClick }) {
  const calendarRef = useRef(null); // ref to FullCalendar instance
  const wrapperRef = useRef(null); // ref to the outer wrapper we observe
  // The dates the calendar is showing, as "YYYY-MM-DD". Empty until
  // FullCalendar reports them on its first render.
  const [visibleStart, setVisibleStart] = useState("");
  const [visibleEnd, setVisibleEnd] = useState("");
  const [appointments, setAppointments] = useState([]);
  const [closures, setClosures] = useState([]);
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

  // Loads the visits and clinic closures for the month on screen. Runs again
  // when staff move to another month or when the dashboard reports a change.
  useEffect(() => {
    if (!visibleStart || !visibleEnd) return;
    // Set by the cleanup so a slow answer for a month staff already left
    // can't overwrite the month now on screen.
    let ignore = false;
    const loadAppointments = async () => {
      try {
        const [visitRows, closureRows] = await Promise.all([
          fetchAppointmentsBetween(visibleStart, visibleEnd),
          fetchClosuresBetween(visibleStart, visibleEnd),
        ]);
        if (ignore) return;
        setAppointments(visitRows);
        setClosures(closureRows);
        setLoadFailed(false);
      } catch {
        if (ignore) return;
        // Clear the old month's visits, or they would stay on screen under
        // the error as if they belonged to the month now shown.
        setAppointments([]);
        setClosures([]);
        setLoadFailed(true);
      }
    };
    loadAppointments();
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

  const appointmentsByDate = groupAppointmentsByDate(appointments);

  // What FullCalendar draws in each day's corner: the day number, plus a dot
  // with the number of visits when there are any. Days from the next or
  // previous month are faded by FullCalendar and get no dot; their visits
  // show when staff move to that month.
  // In a narrow calendar (phones) a dot beside the number touches the
  // previous day's number, so it goes on its own line under the number
  // (flex-col-reverse: the dot comes first in the code, for Tab order).
  // "@2xl" is the calendar box's own width (42rem), not the screen's.
  const renderDayCellContent = (dayInfo) => {
    const dateString = getLocalDateString(dayInfo.date);
    const dayAppointments = appointmentsByDate[dateString];
    const showDot = dayAppointments && !dayInfo.isOther;
    const dayClosures = dayInfo.isOther
      ? []
      : closures.filter((closure) => closure.closure_date === dateString);
    return (
      <span className="flex flex-col items-end gap-1">
        <span className="flex flex-col-reverse items-end gap-1 @2xl:flex-row @2xl:items-center @2xl:gap-1.5">
          {showDot && (
            <CalendarDayDot
              dateString={dateString}
              appointments={dayAppointments}
              onAppointmentClick={onAppointmentClick}
            />
          )}
          {dayInfo.dayNumberText}
        </span>
        {dayClosures.map((closure) => (
          <DayClosure key={closure.id} closure={closure} />
        ))}
      </span>
    );
  };

  return (
    <div
      ref={wrapperRef}
      className="@container bg-white rounded-lg p-2 sm:p-4 border border-gray-200"
    >
      {loadFailed && (
        <p role="alert" className="mb-2 text-sm text-red-600">
          Couldn&apos;t load the calendar&apos;s appointments. Check your connection and refresh the page.
        </p>
      )}
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin]}
        initialView="dayGridMonth"
        now={todayString}
        datesSet={handleDatesSet}
        // Each day shows a count instead of one bar per visit, so a busy
        // day doesn't stretch its week and the month stays readable on a phone.
        dayCellContent={renderDayCellContent}
        height="auto"
      />
    </div>
  );
}
