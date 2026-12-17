"use client";
import {
  Pencil,
  Eye,
  Trash2,
  Plus,
  ChevronDown,
  UserX,
  CalendarX,
  CircleCheck,
  Ellipsis,
  Footprints,
  UserPlus,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import CalendarView from "./CalendarView";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import {
  fetchAppointmentsPage,
  fetchUpcomingVisits,
  deleteAppointment,
  cancelAppointment,
  changeAppointmentStatus,
  databaseRuleMessage,
  STATUS_ACTION_FROM,
  STATUS_ALREADY_CHANGED_CODE,
  VISIT_TYPE_LABELS,
} from "@/lib/appointments";
import {
  ALREADY_HANDLED_CODE,
  declineAppointmentRequest,
  fetchPendingRequests,
  translateRequestError,
} from "@/lib/appointmentRequests";
import { formatTime, getClinicMinutesNow, timeToMinutes } from "@/lib/appointmentTimes";
import { fetchUpcomingClosures } from "@/lib/clinicClosures";
import { useClinicToday } from "@/lib/useClinicToday";
import { isPatientArchived } from "@/lib/patients";
import AddAppointmentPopup from "./AddAppointmentPopup";
import AddWalkInPopup from "./AddWalkInPopup";
import PendingRequests from "./PendingRequests";
import ScheduleRequestPopup from "./ScheduleRequestPopup";
import DeleteTreatmentPopup from "./DeleteTreatmentPopup";
import ConfirmModal, { ReasonField } from "./ConfirmModal";
import AppointmentDetailsPopup from "./AppointmentDetailsPopup";
import EditAppointmentPopup from "./EditAppointmentPopup";
import TreatmentRecordPopup from "./TreatmentRecordPopup";
import UpcomingVisits from "./UpcomingVisits";
import Pagination from "./Pagination";
import TableFillerRows from "./TableFillerRows";
import {
  pagedTableRowClass,
  panelClass,
  primaryButtonClass,
  rowActionButtonClass,
  secondaryButtonClass,
  tableCellClass,
  tableHeaderCellClass,
} from "./staffStyles";

// appointment_details.status values -> what staff read in the table.
const STATUS_LABELS = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No Show",
};

// Tinted pill per status. The word is always shown, so colour is never
// the only cue.
const STATUS_PILL_STYLES = {
  requested: "bg-amber-50 text-amber-800",
  confirmed: "bg-[#F0FDFA] text-[#004D45]",
  completed: "bg-gray-100 text-gray-700",
  cancelled: "bg-red-50 text-red-700",
  no_show: "bg-orange-50 text-orange-800",
};

const APPOINTMENT_COLUMNS = ["Patient Name", "Date", "Time", "Service", "Status", "Actions"];

const TIMEFRAME_TABS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
  { value: "all", label: "All" },
];

// Rough height of the row actions menu, to decide whether it fits below
// its button or has to open upwards.
const ACTION_MENU_HEIGHT = 190;

// The menu's width (w-52) plus a small margin. The menu opens to the left of
// its button; on a phone card the button is near the left edge, so the menu
// is pushed right far enough to stay on screen.
const ACTION_MENU_MIN_LEFT = 208 + 8;

export default function Dashboard() {
  const router = useRouter();
  const todayString = useClinicToday();
  const today = new Date(`${todayString}T00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [appointmentToDelete, setAppointmentToDelete] = useState(null);
  const [appointmentToView, setAppointmentToView] = useState(null);
  const [appointmentToEdit, setAppointmentToEdit] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalAppointments, setTotalAppointments] = useState(0);
  const appointmentsPerPage = 10;
  const totalPages = Math.max(1, Math.ceil(totalAppointments / appointmentsPerPage));
  // "all" or one of the STATUS_LABELS keys.
  const [statusFilter, setStatusFilter] = useState("all");
  // "all" or one of the VISIT_TYPE_LABELS keys.
  const [visitTypeFilter, setVisitTypeFilter] = useState("all");
  // One of the TIMEFRAME_TABS values.
  const [timeframe, setTimeframe] = useState("upcoming");
  // { appointment, top, left, openUp } while a row's ⋯ menu is open.
  const [actionMenu, setActionMenu] = useState(null);
  const actionMenuRef = useRef(null);
  const [upcomingVisits, setUpcomingVisits] = useState([]);
  const [upcomingLoading, setUpcomingLoading] = useState(true);
  const [upcomingClosures, setUpcomingClosures] = useState([]);
  const upcomingVisitsLimit = 30;
  const [pendingRequests, setPendingRequests] = useState([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [pendingError, setPendingError] = useState(null);
  const [requestToSchedule, setRequestToSchedule] = useState(null);
  const [decliningId, setDecliningId] = useState(null);
  // Separate from error: the table reload clears that one, which would hide
  // an "already changed" message straight away.
  const [statusActionError, setStatusActionError] = useState(null);
  const [statusChangingId, setStatusChangingId] = useState(null);
  // The appointment whose "Cancel appointment?" pop-up is open, and that
  // pop-up's own progress and error.
  const [appointmentToCancel, setAppointmentToCancel] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  // The pending request whose "Decline request?" pop-up is open, its reason
  // and its error.
  const [requestToDecline, setRequestToDecline] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  const [declineModalError, setDeclineModalError] = useState(null);
  // What happened to the patient's email after a cancel or decline
  // ({ tone, text } from emailNotice), shown until the next one.
  const [cancelNotice, setCancelNotice] = useState(null);
  const [declineNotice, setDeclineNotice] = useState(null);
  // The visit just marked completed, while the treatment record form for it
  // is open. Marking a visit done and writing down what was done are one
  // step for the dentist, so the form opens by itself.
  const [completedVisit, setCompletedVisit] = useState(null);
  // Shown instead of the form when the treatment can't be recorded here
  // (the patient is archived, or the check failed).
  const [completedNotice, setCompletedNotice] = useState(null);
  // upcomingVisits holds only visits still going to happen (requested or
  // confirmed; see fetchUpcomingVisits), so today's are the ones expected.
  const todaysExpectedVisits = upcomingVisits.filter(
    (visit) => visit.appointment_date === todayString,
  ).length;
  // Bumping this number re-runs both fetch effects below.
  const [refreshKey, setRefreshKey] = useState(0);

  // Adding, editing or deleting changes both lists.
  const refreshAppointments = () => {
    setRefreshKey((previous) => previous + 1);
  };

  const goToPage = (pageNumber) => {
    setLoading(true);
    setCurrentPage(pageNumber);
  };

  // A new filter can have fewer pages than the current one, so start at page 1.
  const handleStatusFilterChange = (e) => {
    setLoading(true);
    setStatusFilter(e.target.value);
    setCurrentPage(1);
  };

  const handleVisitTypeFilterChange = (e) => {
    setLoading(true);
    setVisitTypeFilter(e.target.value);
    setCurrentPage(1);
  };

  const handleTimeframeChange = (value) => {
    // The active tab is already shown. Nothing would reload, so "Loading"
    // would never end.
    if (value === timeframe) return;
    setLoading(true);
    setTimeframe(value);
    setCurrentPage(1);
  };

  // The table scrolls sideways, which would clip a menu inside it, so the
  // menu is placed on screen next to its button instead.
  const toggleActionMenu = (e, appointment) => {
    if (actionMenu?.appointment.id === appointment.id) {
      setActionMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const openUp = rect.bottom + ACTION_MENU_HEIGHT > window.innerHeight;
    setActionMenu({
      appointment,
      left: Math.max(rect.right, ACTION_MENU_MIN_LEFT),
      top: openUp ? rect.top : rect.bottom,
      openUp,
    });
  };

  // Close the menu on a click elsewhere, Escape, scrolling or resizing
  // (the last two would leave it floating away from its row).
  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const handleMouseDown = (e) => {
      if (actionMenuRef.current?.contains(e.target)) return;
      // Its own ⋯ button toggles it in the click handler instead.
      if (e.target.closest("[data-row-menu-button]")) return;
      close();
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [actionMenu]);

  // Closes the menu and runs the chosen action.
  const runMenuAction = (action) => {
    setActionMenu(null);
    action();
  };

  const handleDeleteAppointment = (appointment) => {
    setAppointmentToDelete(appointment);
    setDeleteOpen(true);
  };

  const handleViewAppointment = (appointment) => {
    setAppointmentToView(appointment);
    setDetailsOpen(true);
  };

  const handleEditAppointment = (appointment) => {
    setAppointmentToEdit(appointment);
    setEditOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!appointmentToDelete) return;

    try {
      await deleteAppointment(appointmentToDelete.id);
      refreshAppointments();
    } catch {
      setError("Appointment wasn't deleted. Check your connection and try again.");
    } finally {
      setDeleteOpen(false);
      setAppointmentToDelete(null);
    }
  };

  // Decline asks first, in a pop-up with an optional reason for the email.
  const handleDeclineRequest = (request) => {
    setRequestToDecline(request);
    setDeclineReason("");
    setDeclineModalError(null);
  };

  // The decline and its email are one server call. A failure keeps the
  // pop-up open with its message, so it can be tried again; while it runs
  // the pop-up can't be closed.
  const handleConfirmDecline = async () => {
    if (!requestToDecline) return;
    setDecliningId(requestToDecline.id);
    setDeclineModalError(null);
    setDeclineNotice(null);
    try {
      const email = await declineAppointmentRequest(requestToDecline.id, declineReason);
      refreshAppointments();
      setDeclineNotice(emailNotice("Declined", email));
      setRequestToDecline(null);
    } catch (err) {
      if (err?.code === ALREADY_HANDLED_CODE) {
        setDeclineModalError(translateRequestError(err));
        refreshAppointments();
      } else {
        setDeclineModalError("Request wasn't declined. Check your connection and try again.");
      }
    } finally {
      setDecliningId(null);
    }
  };

  const handleCloseDecline = () => {
    if (decliningId) return;
    setRequestToDecline(null);
  };

  // After Mark Completed: open the treatment form for that visit. A visit
  // with no patient yet goes to the intake form first, because patient
  // records are only made there; intake then links the visit and opens the
  // treatment form itself. An archived patient's treatment records are
  // read-only, so they get a notice instead. Never throws: the status is
  // already saved, so a failed check must not be reported as "status wasn't
  // changed".
  const openTreatmentFormForCompletedVisit = async (appointment) => {
    if (!appointment.patient_id) {
      router.push(registerPatientHref(appointment));
      return;
    }
    try {
      if (await isPatientArchived(appointment.patient_id)) {
        setCompletedNotice(
          `${appointment.patient_name}'s visit is marked completed. Their record is archived, so treatment can't be recorded until it is restored in Patient Records.`,
        );
        return;
      }
      setCompletedVisit(appointment);
    } catch {
      // Already logged in lib.
      setCompletedNotice(
        `${appointment.patient_name}'s visit is marked completed, but the treatment form couldn't be opened. Add the treatment from their patient record.`,
      );
    }
  };

  // Saves a status change and refreshes the list. save does the saving
  // (changeAppointmentStatus unless given) and its result is passed back.
  // Resolves to { problem: null, result } when it worked, or to
  // { problem: the message to show } when it didn't; it never throws.
  const applyStatusChange = async (
    appointment,
    newStatus,
    save = () => changeAppointmentStatus(appointment.id, newStatus),
  ) => {
    setStatusChangingId(appointment.id);
    setCompletedNotice(null);
    try {
      const result = await save();
      refreshAppointments();
      if (newStatus === "completed") {
        await openTreatmentFormForCompletedVisit(appointment);
      }
      return { problem: null, result };
    } catch (err) {
      if (err?.code === STATUS_ALREADY_CHANGED_CODE) {
        refreshAppointments();
        return { problem: "Someone already changed this appointment's status. The list has been refreshed." };
      }
      // A database rule (for example No Show before the start time) says
      // why; anything else is a connection problem.
      return { problem: databaseRuleMessage(err) || "Status wasn't changed. Check your connection and try again." };
    } finally {
      setStatusChangingId(null);
    }
  };

  // Mark Completed and Mark No Show: saved straight away, errors above the table.
  const handleChangeStatus = async (appointment, newStatus) => {
    setStatusActionError(null);
    const { problem } = await applyStatusChange(appointment, newStatus);
    setStatusActionError(problem);
  };

  // Cancel appointment asks first, in a pop-up (ConfirmModal below).
  const handleCancelAppointment = (appointment) => {
    setAppointmentToCancel(appointment);
    setCancelError(null);
    setCancelReason("");
  };

  // The cancel and the patient's email are one server call
  // (cancelAppointment). A failed cancel keeps the pop-up open with its
  // message, so it can be tried again; while it runs the pop-up can't be
  // closed. A failed email only shows a notice: the cancel stays.
  const handleConfirmCancel = async () => {
    if (!appointmentToCancel) return;
    setCancelling(true);
    setCancelError(null);
    setStatusActionError(null);
    setCancelNotice(null);
    const { problem, result: email } = await applyStatusChange(appointmentToCancel, "cancelled", () =>
      cancelAppointment(appointmentToCancel.id, cancelReason),
    );
    setCancelling(false);
    if (problem) {
      setCancelError(problem);
    } else {
      setCancelNotice(emailNotice("Cancelled", email));
      setAppointmentToCancel(null);
    }
  };

  const handleCloseCancel = () => {
    if (cancelling) return;
    setAppointmentToCancel(null);
    setCancelError(null);
  };

  const handleCancelDelete = () => {
    setDeleteOpen(false);
    setAppointmentToDelete(null);
  };

  // `ignore` drops a response that arrives after the user already moved to
  // another page, so a slow page 2 can't overwrite page 3.
  useEffect(() => {
    let ignore = false;

    const loadAppointments = async () => {
      try {
        const result = await fetchAppointmentsPage(
          currentPage,
          appointmentsPerPage,
          statusFilter === "all" ? null : statusFilter,
          timeframe,
          todayString,
          visitTypeFilter === "all" ? null : visitTypeFilter,
        );
        if (ignore) return;
        setAppointments(result.appointments);
        setTotalAppointments(result.total);
        setError(null);
      } catch {
        if (!ignore) {
          setError("Couldn't load appointments. Refresh the page to try again.");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    loadAppointments();
    return () => {
      ignore = true;
    };
  }, [currentPage, statusFilter, visitTypeFilter, timeframe, todayString, refreshKey]);

  useEffect(() => {
    let ignore = false;

    const loadUpcomingVisits = async () => {
      try {
        const visits = await fetchUpcomingVisits(todayString, upcomingVisitsLimit);
        if (!ignore) setUpcomingVisits(visits);
      } catch {
        // Already logged in lib; the panel shows its empty state.
      } finally {
        if (!ignore) setUpcomingLoading(false);
      }
    };

    loadUpcomingVisits();
    return () => {
      ignore = true;
    };
  }, [todayString, refreshKey]);

  // Separate from the visits: if the closures can't be loaded, the visits
  // still show, only without their "Clinic closed" line.
  useEffect(() => {
    let ignore = false;

    const loadUpcomingClosures = async () => {
      try {
        const closures = await fetchUpcomingClosures(todayString);
        if (!ignore) setUpcomingClosures(closures);
      } catch {
        // Already logged in lib.
      }
    };

    loadUpcomingClosures();
    return () => {
      ignore = true;
    };
  }, [todayString, refreshKey]);

  useEffect(() => {
    let ignore = false;

    const loadPendingRequests = async () => {
      try {
        const requests = await fetchPendingRequests();
        if (ignore) return;
        setPendingRequests(requests);
        setPendingError(null);
      } catch {
        if (!ignore) {
          setPendingError("Couldn't load pending requests. Refresh the page to try again.");
        }
      } finally {
        if (!ignore) setPendingLoading(false);
      }
    };

    loadPendingRequests();
    return () => {
      ignore = true;
    };
    // todayString: a page left open overnight also reloads the requests.
  }, [todayString, refreshKey]);

  // Date and status look the same on the phone card and in the table row.
  const renderAppointmentDate = (appt) =>
    appt.appointment_date === todayString ? (
      <span className="font-semibold text-[#00685F]">Today</span>
    ) : (
      formatTableDate(appt.appointment_date, todayString)
    );

  // Bookings are the normal case, so only walk-ins get a tag next to the name.
  const renderWalkInTag = (appt) =>
    appt.visit_type === "walk_in" && (
      <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 align-middle">
        {VISIT_TYPE_LABELS.walk_in}
      </span>
    );

  const renderStatusPill = (appt) => (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${
        STATUS_PILL_STYLES[appt.status] || "bg-gray-100 text-gray-700"
      }`}
    >
      {STATUS_LABELS[appt.status] || appt.status}
    </span>
  );

  // View, Edit and More actions for one appointment: the same buttons in
  // the table row and on the phone card. Buttons (not bare icons) give a
  // finger-sized tap area and keyboard access.
  const renderRowActions = (appt) => (
    <div className="flex gap-1">
      <button
        type="button"
        onClick={() => handleViewAppointment(appt)}
        aria-label={`View ${appt.patient_name}'s appointment`}
        title="View"
        className={rowActionButtonClass}
      >
        <Eye className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => handleEditAppointment(appt)}
        aria-label={`Edit ${appt.patient_name}'s appointment`}
        title="Edit"
        className={rowActionButtonClass}
      >
        <Pencil className="w-4 h-4" />
      </button>
      <button
        type="button"
        data-row-menu-button
        onClick={(e) => toggleActionMenu(e, appt)}
        disabled={statusChangingId === appt.id}
        aria-label={`More actions for ${appt.patient_name}'s appointment`}
        aria-haspopup="menu"
        aria-expanded={actionMenu?.appointment.id === appt.id}
        title="More actions"
        className={`${rowActionButtonClass} aria-expanded:text-[#00685F] aria-expanded:bg-[#F0FDFA]`}
      >
        <Ellipsis className="w-4 h-4" />
      </button>
    </div>
  );

  return (
    <div className="bg-white w-full p-4 pt-2 pb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold">Overview</h1>
          <p className="text-gray-500">Today is {today}</p>
        </div>

        <div className="flex flex-wrap gap-2 sm:gap-4">
          {/* Booking is the daily task, so it is the one primary button */}
          <Link
            href="/dashboard/add-patient"
            className={`${secondaryButtonClass} flex items-center gap-2`}
          >
            <Plus aria-hidden="true" className="w-4 h-4 text-[#00685F]" />
            Add New Patient
          </Link>

          {/* A patient at the desk right now: no date or time to pick */}
          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className={`${secondaryButtonClass} flex items-center gap-2`}
          >
            <Footprints aria-hidden="true" className="w-4 h-4 text-[#00685F]" />
            Add Walk-in
          </button>

          <button
            type="button"
            onClick={() => setOpen(true)}
            className={`${primaryButtonClass} flex items-center gap-2`}
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add Appointment
          </button>
        </div>
      </div>

      {/* The code order is the phone order: the numbers, who is coming, the
          requests to act on, then the calendar. From lg a grid puts the
          calendar under the numbers and Upcoming Visits in a right column. */}
      <div className="mt-4 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-x-4 lg:gap-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:col-start-1 lg:row-start-1">
            <div className="bg-white border border-gray-200 rounded-lg px-5 py-4">
              <p className="text-sm text-gray-500">Today&apos;s expected visits</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-[#00685F]">
                {upcomingLoading ? "–" : todaysExpectedVisits}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg px-5 py-4">
              <p className="text-sm text-gray-500">Pending appointments</p>
              {/* "–" until loaded, so a slow fetch doesn't read as "0 pending" */}
              <p className="mt-1 text-3xl font-bold tabular-nums text-[#00685F]">
                {pendingLoading || pendingError ? "–" : pendingRequests.length}
              </p>
            </div>
          </div>

        {/* The ids are where the notification bell jumps to. */}
        <div id="upcoming-visits" className="flex lg:col-start-2 lg:row-start-1 lg:row-span-3">
          <UpcomingVisits
            visits={upcomingVisits}
            closures={upcomingClosures}
            todayString={todayString}
            loading={upcomingLoading}
            onSelectVisit={handleViewAppointment}
          />
        </div>

        <div id="pending-requests" className="min-w-0 lg:col-start-1 lg:row-start-3">
          <EmailNotice notice={declineNotice} className="mb-3" />
          <PendingRequests
            requests={pendingRequests}
            loading={pendingLoading}
            error={pendingError}
            decliningId={decliningId}
            refreshKey={refreshKey}
            onSchedule={setRequestToSchedule}
            onDecline={handleDeclineRequest}
          />
        </div>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <CalendarView
            refreshKey={refreshKey}
            todayString={todayString}
            onAppointmentClick={handleViewAppointment}
          />
        </div>
      </div>

      <section className={`${panelClass} mt-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 className="font-bold text-lg">All Appointments</h2>

          <div className="flex flex-wrap gap-2">
            {/* Same look as the Patient Records tabs: gray track, white pill */}
            <div
              role="group"
              aria-label="Show appointments by date"
              className="flex bg-gray-100 rounded-full p-1"
            >
              {TIMEFRAME_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => handleTimeframeChange(tab.value)}
                  aria-pressed={timeframe === tab.value}
                  className={`px-4 py-1.5 pointer-coarse:min-h-11 text-sm rounded-full cursor-pointer transition-all duration-150 ${
                    timeframe === tab.value
                      ? "bg-white shadow-sm font-medium text-[#00685F]"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* appearance-none hides the browser arrow; the chevron replaces it
                and pointer-events-none lets clicks reach the select underneath. */}
            <div className="relative bg-gray-100 rounded-full p-1">
              <select
                value={statusFilter}
                onChange={handleStatusFilterChange}
                aria-label="Filter appointments by status"
                className="appearance-none bg-white shadow-sm rounded-full pl-4 pr-9 py-1.5 pointer-coarse:min-h-11 text-base sm:text-sm font-medium text-[#00685F] cursor-pointer outline-none transition-shadow duration-150 hover:shadow focus-visible:ring-2 focus-visible:ring-[#00685F]/30"
              >
                {/* No "requested": website requests live in Pending Requests until scheduled */}
                <option value="all">All Statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="no_show">No Show</option>
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#00685F]"
              />
            </div>

            {/* Booked vs walk-in, same look as the status filter */}
            <div className="relative bg-gray-100 rounded-full p-1">
              <select
                value={visitTypeFilter}
                onChange={handleVisitTypeFilterChange}
                aria-label="Filter appointments by visit type"
                className="appearance-none bg-white shadow-sm rounded-full pl-4 pr-9 py-1.5 pointer-coarse:min-h-11 text-base sm:text-sm font-medium text-[#00685F] cursor-pointer outline-none transition-shadow duration-150 hover:shadow focus-visible:ring-2 focus-visible:ring-[#00685F]/30"
              >
                <option value="all">All Visits</option>
                <option value="booked">{VISIT_TYPE_LABELS.booked}</option>
                <option value="walk_in">{VISIT_TYPE_LABELS.walk_in}</option>
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#00685F]"
              />
            </div>
          </div>
        </div>

        {error && (
          <p className="mx-4 mb-3 text-sm text-red-600 bg-red-50 p-3 rounded">
            {error}
          </p>
        )}
        {statusActionError && (
          <p className="mx-4 mb-3 text-sm text-red-600 bg-red-50 p-3 rounded">
            {statusActionError}
          </p>
        )}
        {completedNotice && (
          <p role="status" className="mx-4 mb-3 text-sm text-amber-800 bg-amber-50 p-3 rounded">
            {completedNotice}
          </p>
        )}
        <EmailNotice notice={cancelNotice} className="mx-4 mb-3" />

        {/* Phones: one card per appointment, so status and actions are on
            screen without scrolling sideways. From sm the table is used. */}
        <ul className="divide-y divide-gray-200 border-t border-gray-200 sm:hidden">
          {loading ? (
            <li className="px-4 py-3 text-center text-gray-500">Loading appointments...</li>
          ) : appointments.length === 0 ? (
            <li className="px-4 py-3 text-center text-gray-500">
              {emptyTableMessage(timeframe, statusFilter)}
            </li>
          ) : (
            appointments.map((appt) => (
              <li key={appt.id} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium break-words">
                    {appt.patient_name}
                    {renderWalkInTag(appt)}
                  </p>
                  <div className="shrink-0">{renderStatusPill(appt)}</div>
                </div>
                <p className="text-sm text-gray-600 tabular-nums">
                  {renderAppointmentDate(appt)}
                  {" · "}
                  {formatTime(appt.start_time)} – {formatTime(appt.end_time)}
                </p>
                {/* Full service list: phones have no hover tooltip to reveal it */}
                <p className="text-sm break-words">{appt.service}</p>
                <div className="-ml-1.5">{renderRowActions(appt)}</div>
              </li>
            ))
          )}
        </ul>

        {/* Wider screens: the table, scrolling sideways in the panel if needed */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              {/* One line, like the body rows: a header that wraps on a short
                  page would make the table taller and move the paging bar. */}
              <tr className="whitespace-nowrap">
                {APPOINTMENT_COLUMNS.map((column) => (
                  <th key={column} className={tableHeaderCellClass}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {loading ? (
                <tr className={pagedTableRowClass}>
                  <td colSpan={6} className={`${tableCellClass} text-center text-gray-500`}>
                    Loading appointments...
                  </td>
                </tr>
              ) : appointments.length === 0 ? (
                <tr className={pagedTableRowClass}>
                  <td colSpan={6} className={`${tableCellClass} text-center text-gray-500`}>
                    {emptyTableMessage(timeframe, statusFilter)}
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => (
                  <tr key={appt.id} className={`${pagedTableRowClass} hover:bg-gray-50`}>
                    <td className={`${tableCellClass} font-medium`}>
                      {/* A long name is cut with "…" (hover shows all) so the
                          row actions stay on screen; the Walk-in tag always shows. */}
                      <div className="flex items-center">
                        <span className="max-w-[15rem] truncate" title={appt.patient_name}>
                          {appt.patient_name}
                        </span>
                        {renderWalkInTag(appt)}
                      </div>
                    </td>
                    <td className={`${tableCellClass} tabular-nums whitespace-nowrap`}>
                      {renderAppointmentDate(appt)}
                    </td>
                    <td className={`${tableCellClass} tabular-nums whitespace-nowrap`}>
                      {formatTime(appt.start_time)} – {formatTime(appt.end_time)}
                    </td>
                    <td className={`${tableCellClass} max-w-[16rem]`}>
                      {/* Several services can make this long; hover shows all */}
                      <span className="block truncate" title={appt.service}>
                        {appt.service}
                      </span>
                    </td>
                    <td className={tableCellClass}>{renderStatusPill(appt)}</td>
                    <td className={tableCellClass}>{renderRowActions(appt)}</td>
                  </tr>
                ))
              )}
              {/* While loading, or with nothing found, one message row shows. */}
              <TableFillerRows
                rowsShown={loading || appointments.length === 0 ? 1 : appointments.length}
                pageSize={appointmentsPerPage}
                columnCount={6}
              />
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          pageSize={appointmentsPerPage}
          totalItems={totalAppointments}
          itemLabel="appointments"
          onPageChange={goToPage}
        />
      </section>

      {actionMenu && (
        <div
          ref={actionMenuRef}
          role="menu"
          aria-label={`Actions for ${actionMenu.appointment.patient_name}'s appointment`}
          style={{
            top: actionMenu.top,
            left: actionMenu.left,
            transform: `translate(-100%, ${actionMenu.openUp ? "calc(-100% - 4px)" : "4px"})`,
          }}
          className="fixed z-50 w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          {/* Status changes only where the database allows them. Completed and
              No Show are outcomes, so only from the appointment's day onwards. */}
          {STATUS_ACTION_FROM.completed.includes(actionMenu.appointment.status) &&
            actionMenu.appointment.appointment_date <= todayString && (
              <MenuItem
                icon={<CircleCheck className="w-4 h-4" />}
                label="Mark Completed"
                onClick={() => runMenuAction(() => handleChangeStatus(actionMenu.appointment, "completed"))}
              />
            )}
          {/* No Show only once the start time has passed: before that the
              patient simply hasn't arrived yet. */}
          {STATUS_ACTION_FROM.no_show.includes(actionMenu.appointment.status) &&
            hasVisitStarted(actionMenu.appointment, todayString) && (
              <MenuItem
                icon={<UserX className="w-4 h-4" />}
                label="Mark No Show"
                onClick={() => runMenuAction(() => handleChangeStatus(actionMenu.appointment, "no_show"))}
              />
            )}
          {canRegisterPatient(actionMenu.appointment, todayString) && (
            <MenuItem
              icon={<UserPlus className="w-4 h-4" />}
              label="Register patient"
              onClick={() => runMenuAction(() => router.push(registerPatientHref(actionMenu.appointment)))}
            />
          )}
          {STATUS_ACTION_FROM.cancelled.includes(actionMenu.appointment.status) && (
            <MenuItem
              icon={<CalendarX className="w-4 h-4" />}
              label="Cancel appointment"
              onClick={() => runMenuAction(() => handleCancelAppointment(actionMenu.appointment))}
            />
          )}
          <div className="my-1 border-t border-gray-100" />
          <MenuItem
            icon={<Trash2 className="w-4 h-4" />}
            label="Delete"
            danger
            onClick={() => runMenuAction(() => handleDeleteAppointment(actionMenu.appointment))}
          />
        </div>
      )}

      {open && (
        <AddAppointmentPopup
          onClose={() => setOpen(false)}
          onAppointmentAdded={refreshAppointments}
        />
      )}
      {walkInOpen && (
        <AddWalkInPopup
          onClose={() => setWalkInOpen(false)}
          onAppointmentAdded={refreshAppointments}
        />
      )}
      {deleteOpen && (
        <DeleteTreatmentPopup
          onClose={handleCancelDelete}
          onDelete={handleConfirmDelete}
          appointment={appointmentToDelete}
        />
      )}
      {appointmentToCancel && (
        <ConfirmModal
          title="Cancel appointment"
          message={
            <>
              Are you sure you want to cancel{" "}
              <span className="font-semibold text-gray-900">{appointmentToCancel.patient_name}</span>&apos;s
              appointment on{" "}
              <span className="font-semibold text-gray-900">
                {formatTableDate(appointmentToCancel.appointment_date, todayString)}
              </span>{" "}
              at{" "}
              <span className="font-semibold text-gray-900 tabular-nums">
                {formatTime(appointmentToCancel.start_time)} – {formatTime(appointmentToCancel.end_time)}
              </span>
              ?
            </>
          }
          cancelLabel="Keep appointment"
          confirmLabel="Cancel appointment"
          loadingLabel="Cancelling..."
          icon={X}
          onConfirm={handleConfirmCancel}
          onClose={handleCloseCancel}
          loading={cancelling}
          error={cancelError}
          closeOnBackdropClick
        >
          <ReasonField
            id="cancel-reason"
            value={cancelReason}
            onChange={setCancelReason}
            disabled={cancelling}
          />
        </ConfirmModal>
      )}
      {requestToDecline && (
        <ConfirmModal
          title="Decline request"
          message={
            <>
              Decline{" "}
              <span className="font-semibold text-gray-900">{requestToDecline.requester_full_name}</span>
              &apos;s request for{" "}
              <span className="font-semibold text-gray-900">
                {formatTableDate(requestToDecline.preferred_date, todayString)}
                {requestToDecline.preferred_time_window ? `, ${requestToDecline.preferred_time_window}` : ""}
              </span>
              ?
            </>
          }
          cancelLabel="Keep request"
          confirmLabel="Decline request"
          loadingLabel="Declining..."
          icon={X}
          onConfirm={handleConfirmDecline}
          onClose={handleCloseDecline}
          loading={decliningId === requestToDecline.id}
          error={declineModalError}
          closeOnBackdropClick
        >
          <ReasonField
            id="decline-reason"
            value={declineReason}
            onChange={setDeclineReason}
            disabled={decliningId === requestToDecline.id}
          />
        </ConfirmModal>
      )}
      {detailsOpen && (
        <AppointmentDetailsPopup
          onClose={() => setDetailsOpen(false)}
          appointment={appointmentToView}
        />
      )}
      {requestToSchedule && (
        <ScheduleRequestPopup
          request={requestToSchedule}
          onClose={() => setRequestToSchedule(null)}
          onRequestHandled={refreshAppointments}
        />
      )}
      {editOpen && (
        <EditAppointmentPopup
          onClose={() => setEditOpen(false)}
          onSave={refreshAppointments}
          appointment={appointmentToEdit}
        />
      )}
      {completedVisit && (
        <TreatmentRecordPopup
          patientId={completedVisit.patient_id}
          visit={completedVisit}
          onClose={() => setCompletedVisit(null)}
          onSaved={() => {}}
        />
      )}
    </div>
  );
}

function emptyTableMessage(timeframe, statusFilter) {
  if (timeframe === "all" && statusFilter === "all") return "No appointments yet.";
  const when = timeframe === "all" ? "" : `${timeframe} `;
  const status = statusFilter === "all" ? "" : `${STATUS_LABELS[statusFilter].toLowerCase()} `;
  return `No ${when}${status}appointments.`;
}

// The notice after a cancel or decline, from what happened to the patient's
// email ("sent" | "failed" | "no_email" | "past_date", from the server).
// null for a visit in the past: cleaning up old data sends nothing and says
// nothing. tone "info" or "warning".
function emailNotice(action, email) {
  if (email === "past_date") return null;
  if (email === "sent") return { tone: "info", text: `${action}. The patient was emailed.` };
  if (email === "no_email") {
    return { tone: "warning", text: `${action}. The patient has no email on file, so no email was sent.` };
  }
  return { tone: "warning", text: `${action}, but the email couldn't be sent. Please contact the patient directly.` };
}

// One notice line, in the tone emailNotice gave it.
function EmailNotice({ notice, className = "" }) {
  if (!notice) return null;
  const toneClass =
    notice.tone === "info" ? "text-[#004D45] bg-[#F0FDFA]" : "text-amber-800 bg-amber-50";
  return (
    <p role="status" className={`${className} text-sm p-3 rounded ${toneClass}`}>
      {notice.text}
    </p>
  );
}

// "2026-09-22" -> "Tue, Sep 22"; the year is added only when it isn't this
// year. "T00:00" reads the date as local time; a bare date is parsed as UTC.
function formatTableDate(dateString, todayString) {
  const sameYear = dateString.slice(0, 4) === todayString.slice(0, 4);
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}

// True once the visit's start time has passed, by the clinic's clock. The
// database checks the same rule for No Show.
function hasVisitStarted(appointment, todayString) {
  if (appointment.appointment_date !== todayString) {
    return appointment.appointment_date < todayString;
  }
  return timeToMinutes(appointment.start_time) <= getClinicMinutesNow();
}

// "Register patient" opens the patient form, filled in with what was typed at
// booking, for a visit that has no patient record yet. Offered from the day
// of a confirmed visit, so staff can hand the device to the patient when
// they arrive, and after a completed visit whose intake was left unfinished
// (which has no other way back to the form). Not before the visit's day: a
// booking that is cancelled or missed must not leave a patient record behind.
function canRegisterPatient(appointment, todayString) {
  if (appointment.patient_id) return false;
  if (appointment.status === "completed") return true;
  return appointment.status === "confirmed" && appointment.appointment_date === todayString;
}

// The intake form for a visit that has no patient yet (see AddPatient's
// visitId). Shared by Mark Completed and the "Register patient" menu item.
function registerPatientHref(appointment) {
  return `/dashboard/add-patient?visit=${appointment.id}`;
}

function MenuItem({ icon, label, onClick, danger = false }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm cursor-pointer ${
        danger
          ? "text-red-600 hover:bg-red-50"
          : "text-gray-700 hover:bg-[#F0FDFA] hover:text-[#00685F]"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
