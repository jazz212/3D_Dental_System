// Emails a patient once staff have confirmed their appointment request.
//
// The browser sends only ids ({ requestId, bookingId }), never the email
// address or message. The route looks those up itself as the signed-in
// staff member, so it can't be used to send arbitrary email to anyone.
//
// Sends through SMTP with nodemailer (Gmail by default). Set these in
// .env.local and in the Vercel project settings:
//   SMTP_USER  the sending address, e.g. toothpeak.clinic@gmail.com
//   SMTP_PASS  a Gmail App Password (not the normal account password)
//   SMTP_HOST  optional, defaults to smtp.gmail.com
//   SMTP_PORT  optional, defaults to 465
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import { describeError } from "@/lib/errorLogging";

// nodemailer needs Node's networking, not the Edge runtime.
export const runtime = "nodejs";

function jsonResponse(body, status) {
  return Response.json(body, { status });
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

export async function POST(req) {
  try {
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    if (!smtpUser || !smtpPass) {
      console.error("SMTP_USER or SMTP_PASS is not set. Add them to .env.local and the Vercel project settings.");
      return jsonResponse({ error: "Email is not configured." }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Sign in first." }, 401);
    }

    // Acts as the signed-in staff member, so the tables' RLS policies decide
    // what this route can read.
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
      return jsonResponse({ error: "Sign in first." }, 401);
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Send JSON: { requestId, bookingId }." }, 400);
    }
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

    const port = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    // The claim is already taken, so a failed send must release it;
    // otherwise the request would stay marked as emailed and nothing could
    // resend it.
    let info;
    try {
      info = await transporter.sendMail({
        from: `"ToothPeak Dental Clinic" <${smtpUser}>`,
        to: request.requester_email,
        subject: "Your ToothPeak appointment is confirmed",
        text,
        html,
      });
    } catch (sendError) {
      // Only the error codes are logged: an SMTP error's message can repeat
      // the recipient's address.
      console.error(
        `SMTP send failed for request ${requestId} (code: ${sendError?.code ?? "unknown"}, SMTP status: ${sendError?.responseCode ?? "none"}). Check SMTP_USER/SMTP_PASS (Gmail needs an App Password).`,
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
