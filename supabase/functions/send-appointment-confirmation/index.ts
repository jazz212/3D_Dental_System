// Emails a patient once staff have confirmed their appointment request.
//
// The browser sends only ids ({ requestId, bookingId }), never the email
// address or message. The function looks those up itself as the signed-in
// staff member, so it can't be used to send arbitrary email to anyone.
import { createClient } from "npm:@supabase/supabase-js@2";

const FROM_ADDRESS = "ToothPeak Dental Clinic <onboarding@resend.dev>";

// Lets the dashboard (a different origin) call this function from the browser.
// Set the ALLOWED_ORIGIN secret to the site's address (e.g. https://example.com)
// so other websites' browsers are told not to call it. When it isn't set, any
// origin is allowed, as before; the caller must still be signed-in staff.
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// Logs only an error's message and code. A Supabase error's `details` can
// repeat row values (such as the patient's email), which must stay out of
// the function logs. Same rule as lib/errorLogging.js in the app.
function describeError(error) {
  if (!error) return String(error);
  const parts = [error.message || String(error)];
  if (error.code) parts.push(`code: ${error.code}`);
  return parts.join(" | ");
}

// Sets the "sent" flag back to null after a send that didn't go out, so staff
// can try again. Without this the request would look emailed forever.
async function releaseEmailClaim(supabase, requestId) {
  const { error } = await supabase
    .from("appointments")
    .update({ confirmation_email_sent_at: null })
    .eq("id", requestId);
  if (error) {
    console.error(
      `Could not release the email claim for request ${requestId}; clear confirmation_email_sent_at in Supabase before resending:`,
      describeError(error),
    );
  }
}

// Patient names come from the public booking form, so they must not be able
// to inject HTML into the email.
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// "2026-09-22" -> "Tuesday, September 22, 2026". Read and printed as UTC so
// the server's timezone can't shift it to the day before.
function formatDate(dateText) {
  return new Date(`${dateText}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

// "13:30:00" -> "1:30 PM"
function formatTime(timeText) {
  const [hours, minutes] = timeText.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

function buildEmail(patientName, booking) {
  const date = formatDate(booking.appointment_date);
  const time = `${formatTime(booking.start_time)} - ${formatTime(booking.end_time)}`;

  const text = [
    `Hi ${patientName},`,
    "",
    "Your appointment at ToothPeak Dental Clinic is confirmed.",
    "",
    `Date: ${date}`,
    `Time: ${time}`,
    `Service: ${booking.service}`,
    "",
    "See you then!",
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(patientName)},</p>
    <p>Your appointment at ToothPeak Dental Clinic is confirmed.</p>
    <p>
      <strong>Date:</strong> ${escapeHtml(date)}<br />
      <strong>Time:</strong> ${escapeHtml(time)}<br />
      <strong>Service:</strong> ${escapeHtml(booking.service)}
    </p>
    <p>See you then!</p>
  `;

  return { text, html };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Use POST." }, 405);
  }

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      console.error("RESEND_API_KEY is not set. Add it with: supabase secrets set RESEND_API_KEY=...");
      return jsonResponse({ error: "Email is not configured." }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Sign in first." }, 401);
    }

    // Acts as the signed-in staff member, so the tables' RLS policies decide
    // what this function can read.
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL"),
      Deno.env.get("SUPABASE_ANON_KEY"),
      { global: { headers: { Authorization: authHeader } } },
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData.user) {
      return jsonResponse({ error: "Sign in first." }, 401);
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Send JSON: { requestId, bookingId }." }, 400);
    }
    const { requestId, bookingId } = body;
    if (!requestId || !bookingId) {
      return jsonResponse({ error: "Send JSON: { requestId, bookingId }." }, 400);
    }

    const { data: request, error: requestError } = await supabase
      .from("appointments")
      .select("status, requester_full_name, requester_email, confirmation_email_sent_at")
      .eq("id", requestId)
      .single();
    if (requestError) {
      console.error(`Could not load request ${requestId}. Check the id and that the caller is signed-in staff:`, describeError(requestError));
      return jsonResponse({ error: "Request not found." }, 404);
    }
    // Only email about requests that really ended up confirmed.
    if (request.status !== "confirmed") {
      return jsonResponse({ error: `Request is ${request.status}, not confirmed.` }, 409);
    }
    if (request.confirmation_email_sent_at) {
      return jsonResponse({ error: "The confirmation email was already sent." }, 409);
    }
    if (!request.requester_email) {
      return jsonResponse({ error: "This request has no email address." }, 422);
    }

    const { data: booking, error: bookingError } = await supabase
      .from("appointment_details")
      .select("appointment_date, start_time, end_time, service")
      .eq("id", bookingId)
      .single();
    if (bookingError) {
      console.error(`Could not load booking ${bookingId}. Check the id and that the caller is signed-in staff:`, describeError(bookingError));
      return jsonResponse({ error: "Booking not found." }, 404);
    }

    const { text, html } = buildEmail(request.requester_full_name, booking);

    // Claim the email before sending. The "is null" filter makes this a
    // one-winner update, so two calls at once can't both send.
    const { data: claimed, error: claimError } = await supabase
      .from("appointments")
      .update({ confirmation_email_sent_at: new Date().toISOString() })
      .eq("id", requestId)
      .is("confirmation_email_sent_at", null)
      .select("id");
    if (claimError) {
      console.error(`Could not mark the email for request ${requestId} as sent:`, describeError(claimError));
      return jsonResponse({ error: "Unexpected error sending email." }, 500);
    }
    if (claimed.length === 0) {
      return jsonResponse({ error: "The confirmation email was already sent." }, 409);
    }

    // The claim is already taken, so a send that throws (network down, Resend
    // unreachable) must release it too; otherwise the outer catch would leave
    // the request marked as emailed and nothing could resend it.
    let resendResponse;
    try {
      resendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: FROM_ADDRESS,
          to: [request.requester_email],
          subject: "Your ToothPeak appointment is confirmed",
          text,
          html,
        }),
      });
    } catch (sendError) {
      console.error(`Could not reach Resend for request ${requestId}:`, describeError(sendError));
      await releaseEmailClaim(supabase, requestId);
      return jsonResponse({ error: "Unexpected error sending email." }, 500);
    }

    if (!resendResponse.ok) {
      // Only the status is logged: Resend's error body can repeat the
      // recipient's address.
      console.error(
        `Resend rejected the email for request ${requestId} with status ${resendResponse.status}. With onboarding@resend.dev you can only send to your own Resend account email until a domain is verified.`,
      );
      // Nothing was sent, so release the claim and let staff try again.
      await releaseEmailClaim(supabase, requestId);
      return jsonResponse({ error: "Email provider rejected the message." }, 502);
    }

    // Resend accepted the email, so the claim stays even if its reply can't
    // be read: releasing it here would let staff send the same email twice.
    const resendResult = await resendResponse.json().catch(() => null);
    return jsonResponse({ emailId: resendResult?.id ?? null }, 200);
  } catch (error) {
    console.error("send-appointment-confirmation failed unexpectedly:", error);
    return jsonResponse({ error: "Unexpected error sending email." }, 500);
  }
});
