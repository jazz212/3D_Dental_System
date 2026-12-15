// Declines a pending online appointment request, then emails the requester.
//
// POST { requestId, reason? } with the staff member's token. The browser
// sends only the id and the optional reason; the address and the email come
// from here.
//
// The status change is the same one the dashboard made before:
// appointments.status 'requested' -> 'cancelled' (there is no separate
// "declined" status), only while the request is still 'requested', as the
// signed-in staff member. Only the call that really declines it sends, so a
// double click or a retry gets 409 and sends nothing. The email goes out
// after the decline is saved and can never undo it. The reason is put in the
// email only; it isn't stored.
//
// 200 { email: "sent" | "failed" | "no_email" | "past_date" }
// 409 { error, code: "already_handled" }  someone already confirmed or declined it
import { describeError } from "@/lib/errorLogging";
import { getClinicDateString } from "@/lib/appointmentTimes";
import { buildDeclinedRequestEmail, isValidReason, REASON_MAX_LENGTH } from "@/lib/patientEmails";
import { bookingUrl, sendStatusChangeEmail } from "@/lib/mailer";
import { jsonResponse, readJson, staffClientFor } from "@/lib/staffRoute";

// nodemailer needs Node's networking, not the Edge runtime.
export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { supabase, response } = await staffClientFor(req);
    if (response) return response;

    const body = await readJson(req);
    const { requestId, reason } = body ?? {};
    if (typeof requestId !== "string" || requestId === "") {
      return jsonResponse({ error: "Send JSON: { requestId, reason? }." }, 400);
    }
    if (!isValidReason(reason)) {
      return jsonResponse({ error: `The reason can be at most ${REASON_MAX_LENGTH} characters.` }, 400);
    }

    const { data: declined, error: declineError } = await supabase
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", requestId)
      .eq("status", "requested")
      .select("requester_full_name, requester_email, preferred_date, preferred_time_window");
    if (declineError) {
      console.error(`Could not decline request ${requestId}:`, describeError(declineError));
      return jsonResponse({ error: declineError.message, code: declineError.code }, 500);
    }
    if (declined.length === 0) {
      return jsonResponse(
        { error: `Request ${requestId} was no longer pending.`, code: "already_handled" },
        409,
      );
    }

    // The decline is saved: from here on the answer is always 200, whatever
    // happens to the email.
    const request = declined[0];
    let email;
    try {
      email = await sendStatusChangeEmail({
        to: request.requester_email,
        date: request.preferred_date,
        today: getClinicDateString(),
        email: buildDeclinedRequestEmail({
          patientName: request.requester_full_name,
          preferredDate: request.preferred_date,
          timeWindow: request.preferred_time_window,
          reason,
          bookingUrl: bookingUrl(),
        }),
        logLabel: `Declined request ${requestId}`,
      });
    } catch (emailError) {
      console.error(`Declined request ${requestId}, but its email couldn't be built:`, describeError(emailError));
      email = "failed";
    }

    return jsonResponse({ email }, 200);
  } catch (error) {
    console.error("decline-request failed unexpectedly:", describeError(error));
    return jsonResponse({ error: "Unexpected error declining the request." }, 500);
  }
}
