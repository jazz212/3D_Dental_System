import { createClient } from "@supabase/supabase-js";

// Shared by the app/api routes that staff call from the dashboard.

export function jsonResponse(body, status) {
  return Response.json(body, { status });
}

// A Supabase client acting as the signed-in staff member who called the
// route, so the tables' RLS policies decide what it can read and change.
// Resolves to { supabase } or, when the caller isn't signed in,
// { response } to return as it is.
export async function staffClientFor(req) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return { response: jsonResponse({ error: "Sign in first." }, 401) };
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );

  const token = authHeader.replace("Bearer ", "");
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return { response: jsonResponse({ error: "Sign in first." }, 401) };
  }
  return { supabase };
}

// Reads the JSON body; null when it isn't JSON.
export async function readJson(req) {
  try {
    return (await req.json()) ?? null;
  } catch {
    return null;
  }
}
