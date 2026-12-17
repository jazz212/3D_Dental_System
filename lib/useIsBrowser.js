import { useSyncExternalStore } from "react";

// True only in the browser once React has taken over the page. While React
// takes over the server's page it is false, so the browser's first draw
// matches the server's; on a page opened from a link inside the site it is
// true at once. The home page's middle text and dentists band (Landing.js,
// DentistStrip.js) use it to hold something back for its entrance only in
// the browser, so a page whose JavaScript never runs still shows everything.
// Same pattern as the booking form's calendar (AppointmentForm.js), which
// keeps its own copy.
const subscribeToNothing = () => () => {};

export function useIsBrowser() {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}
