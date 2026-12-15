import { supabase } from "@/lib/supabase";

// Calls one of the app/api routes as the signed-in staff member (the route
// checks the token and acts with the staff member's rights).
// Resolves to { ok, status, data } with the route's JSON (or null). Throws
// when not signed in or the network fails; the caller logs and explains.
export async function postAsStaff(path, body) {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("Not signed in");

  const response = await fetch(path, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

// An Error carrying the route's message and database code, so the screens
// can show a database rule's own message (databaseRuleMessage).
export function routeError(result, fallbackMessage) {
  const error = new Error(result.data?.error || fallbackMessage);
  error.code = result.data?.code;
  error.status = result.status;
  return error;
}
