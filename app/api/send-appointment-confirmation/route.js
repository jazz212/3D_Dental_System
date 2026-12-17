// Emails a patient once staff have confirmed their appointment request.
//
// The browser sends only ids ({ requestId, bookingId }), never the email
// address or message. The route looks those up itself as the signed-in
// staff member, so it can't be used to send arbitrary email to anyone.
//
// Sends through SMTP with nodemailer (lib/mailer.js lists the env vars).
// The email itself is built in lib/patientEmails.js.
import { describeError } from "@/lib/errorLogging";
import { buildConfirmationEmail } from "@/lib/patientEmails";
import { createMailTransport, describeSendError, isMailConfigured, sendPatientEmail } from "@/lib/mailer";
import { jsonResponse, readJson, staffClientFor } from "@/lib/staffRoute";

// nodemailer needs Node's networking, not the Edge runtime.
export const runtime = "nodejs";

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

export async function POST(req) {
  try {
    if (!isMailConfigured()) {
      console.error("SMTP_USER or SMTP_PASS is not set. Add them to .env.local and the Vercel project settings.");
      return jsonResponse({ error: "Email is not configured." }, 500);
    }

    const { supabase, response } = await staffClientFor(req);
    if (response) return response;

    const body = await readJson(req);
    const { requestId, bookingId } = body ?? {};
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
      .select("appointment_date, start_time, end_time, service, email")
      .eq("id", bookingId)
      .single();
    if (bookingError) {
      console.error(`Could not load booking ${bookingId}. Check the id and that the caller is signed-in staff:`, describeError(bookingError));
      return jsonResponse({ error: "Booking not found." }, 404);
    }

    // Confirming copies the request's email onto its booking, so a different
    // one means the two ids don't belong together: sending would tell this
    // patient about someone else's visit.
    if ((booking.email || "").toLowerCase() !== request.requester_email.toLowerCase()) {
      return jsonResponse({ error: "That booking isn't for this request." }, 409);
    }

    const email = buildConfirmationEmail(request.requester_full_name, booking);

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

    // The claim is already taken, so a failed send must release it;
    // otherwise the request would stay marked as emailed and nothing could
    // resend it.
    let info;
    try {
      info = await sendPatientEmail(createMailTransport(), request.requester_email, email);
    } catch (sendError) {
      console.error(
        `SMTP send failed for request ${requestId} (${describeSendError(sendError)}). Check SMTP_USER/SMTP_PASS (Gmail needs an App Password).`,
      );
      await releaseEmailClaim(supabase, requestId);
      return jsonResponse({ error: "Email provider rejected the message." }, 502);
    }

    return jsonResponse({ emailId: info?.messageId ?? null }, 200);
  } catch (error) {
    console.error("send-appointment-confirmation failed unexpectedly:", describeError(error));
    return jsonResponse({ error: "Unexpected error sending email." }, 500);
  }
}
