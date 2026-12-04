import { useEffect, useState } from "react";
import { fetchClinicHours } from "@/lib/clinicHours";

// Loads the clinic's opening hours once, for a booking form. weekHours is
// null while loading. hoursFailed is true when they couldn't be loaded; the
// form then says so, and the database still refuses times outside the hours.
export function useClinicHours() {
  const [weekHours, setWeekHours] = useState(null);
  const [hoursFailed, setHoursFailed] = useState(false);

  useEffect(() => {
    let ignore = false;

    const loadHours = async () => {
      try {
        const hours = await fetchClinicHours();
        if (!ignore) setWeekHours(hours);
      } catch {
        // Already logged in lib.
        if (!ignore) setHoursFailed(true);
      }
    };

    loadHours();
    return () => {
      ignore = true;
    };
  }, []);

  return { weekHours, hoursFailed };
}
