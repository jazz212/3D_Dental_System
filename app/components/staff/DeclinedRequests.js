"use client";
import { useEffect, useState } from "react";
import { fetchDeclinedRequests } from "@/lib/appointmentRequests";
import { getClinicDateString } from "@/lib/appointmentTimes";

// "2026-12-19T02:13:45Z" -> "Dec 19", the clinic's calendar day.
function formatDeclinedDay(timestamp) {
  const dayString = getClinicDateString(new Date(timestamp));
  return new Date(`${dayString}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// The requests staff declined, newest first, so one can still be looked up
// (for example when the patient calls about it). Closed until asked for, and
// loaded only then: the pending requests above are the daily work.
// refreshKey: the dashboard bumps it after a decline, which reloads the list.
export default function DeclinedRequests({ refreshKey }) {
  const [isOpen, setIsOpen] = useState(false);
  const [requests, setRequests] = useState(null); // null while loading
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let ignore = false;

    const loadDeclinedRequests = async () => {
      try {
        const found = await fetchDeclinedRequests();
        if (ignore) return;
        setRequests(found);
        setLoadFailed(false);
      } catch {
        // Already logged in lib.
        if (!ignore) setLoadFailed(true);
      }
    };

    loadDeclinedRequests();
    return () => {
      ignore = true;
    };
  }, [isOpen, refreshKey]);

  return (
    <div className="mt-4 border-t border-gray-200 pt-3">
      <button
        type="button"
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        aria-expanded={isOpen}
        className="rounded text-sm font-medium text-[#00685F] cursor-pointer hover:text-[#004D45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] pointer-coarse:min-h-11"
      >
        {isOpen ? "Hide declined requests" : "Show declined requests"}
      </button>

      {isOpen && loadFailed && (
        <p role="alert" className="mt-2 text-sm text-red-600 bg-red-50 p-3 rounded">
          Couldn&apos;t load declined requests. Check your connection and refresh the page.
        </p>
      )}
      {isOpen && !loadFailed && requests === null && (
        <p className="mt-2 text-sm text-gray-500">Loading declined requests...</p>
      )}
      {isOpen && !loadFailed && requests?.length === 0 && (
        <p className="mt-2 text-sm text-gray-500">No declined requests.</p>
      )}
      {isOpen && !loadFailed && requests?.length > 0 && (
        <ul className="mt-1 divide-y divide-gray-100 lg:max-h-96 lg:overflow-y-auto">
          {requests.map((request) => (
            <li key={request.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-medium text-gray-800">
                  {request.requester_full_name}
                </p>
                <p className="shrink-0 text-xs text-gray-500">
                  Declined {formatDeclinedDay(request.updated_at)}
                </p>
              </div>
              <p className="text-xs text-gray-500 break-words">
                {request.requester_email}
                {request.requester_contact_number ? ` · ${request.requester_contact_number}` : ""}
              </p>
              <p className="text-xs text-gray-500 break-words">{request.reason}</p>
              <p className="text-xs text-gray-500">
                Preferred {request.preferred_date}
                {request.preferred_time_window ? `, ${request.preferred_time_window}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
