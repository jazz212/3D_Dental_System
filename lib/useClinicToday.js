import { useEffect, useState } from "react";
import { getClinicDateString } from "@/lib/appointmentTimes";

const CHECK_EVERY_MS = 60 * 1000;

// The clinic's date ("YYYY-MM-DD", Asia/Manila), kept right on a page that is
// left open: the front desk's dashboard can stay up overnight, and without
// this it would still call yesterday "Today". The screen only re-renders when
// the date really changes, because setting the same text again does nothing.
export function useClinicToday() {
  const [todayString, setTodayString] = useState(() => getClinicDateString());

  useEffect(() => {
    const checkDate = () => setTodayString(getClinicDateString());
    const timer = setInterval(checkDate, CHECK_EVERY_MS);
    // Browsers slow down timers in a hidden tab, and a sleeping computer
    // stops them, so check again as soon as the page is looked at.
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  return todayString;
}
