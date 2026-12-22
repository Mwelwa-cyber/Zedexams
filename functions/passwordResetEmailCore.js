"use strict";

/**
 * The password-reset email: its text, its HTML, and the lines that say when
 * the reset was asked for, on what kind of device, and whether whoever asked
 * was signed in to the account.
 *
 * Mahenga kept getting reset emails nobody had asked for, and the email gave
 * no clue where they came from (21 December 2026). The time and device let
 * the reader recognise their own tap, or see that it was not theirs.
 *
 * The device words come from a FIXED list, never from the request's own text.
 * The endpoint is public, so the User-Agent is whatever a stranger chose to
 * send, and this email goes to somebody else's inbox: echoing it would let
 * them write in our email. It is also only a hint, since it can be faked.
 * No internet address or place is shown.
 *
 * The signed-in line is not a hint: the caller must compare the uid from the
 * request's VERIFIED sign-in token with the account's own. The device line
 * reads the same for a phone signed in to the account and for a stranger who
 * typed the address into "Forgot password"; this line tells them apart.
 *
 * Pure: no firebase import, so it tests under bare `node`.
 */

const {parseUserAgent} = require("./visitorTrackingCore");

// The Android app's pages are served from here (Capacitor, androidScheme
// "https"), so its requests carry this Origin. No website visitor's do.
const APP_ORIGIN = "https://localhost";

const BROWSERS = new Set(["Chrome", "Edge", "Firefox", "Opera", "Safari", "Samsung Internet"]);
const COMPUTERS = {
  Windows: "a Windows computer",
  macOS: "a Mac",
  ChromeOS: "a Chromebook",
  Linux: "a Linux computer",
};

function deviceNoun({os, device}, ua) {
  if (os === "Android") return device === "tablet" ? "an Android tablet" : "an Android phone";
  if (os === "iOS") return /ipad/i.test(ua) ? "an iPad" : "an iPhone";
  return COMPUTERS[os] || "";
}

/** "Chrome on a Windows computer", "ZedExams app on an Android phone", … */
function describeDevice(userAgent, origin) {
  const ua = typeof userAgent === "string" ? userAgent.slice(0, 512) : "";
  const parsed = parseUserAgent(ua);
  if (parsed.bot) return "An automated tool";
  const noun = deviceNoun(parsed, ua);
  const isApp = origin === APP_ORIGIN && parsed.os === "Android";
  const via = isApp ? "ZedExams app" : (BROWSERS.has(parsed.browser) ? parsed.browser : "");
  if (via && noun) return `${via} on ${noun}`;
  if (noun) return noun[0].toUpperCase() + noun.slice(1);
  return via || "Unknown device";
}

/** "21 December 2026, 22:45 (Zambian time)": 24-hour, like the rest of the site. */
function describeTime(at) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lusaka",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")} (Zambian time)`;
}

/**
 * @param {{
 *   headers?: Object<string, string|string[]|undefined>,
 *   signedIn?: boolean, at?: Date,
 * }} args signedIn: the request carried a verified token for THIS account.
 * @returns {{time: string, device: string, signedIn: string}}
 */
function describePasswordResetRequest({headers, signedIn = false, at = new Date()} = {}) {
  return {
    time: describeTime(at),
    device: describeDevice(headers?.["user-agent"], headers?.origin),
    signedIn: signedIn === true ? "Yes" : "No, only your email address was entered",
  };
}

function requestInfoLines(info) {
  if (!info) return [];
  return ["", `Asked for: ${info.time}`, `Device: ${info.device}`,
    `Signed in to your account: ${info.signedIn}`, ""];
}

function requestInfoHtml(info) {
  if (!info) return "";
  return `<p style="margin:0 0 16px;padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:14px;line-height:1.7;color:#374151;">
            <strong>Asked for:</strong> ${info.time}<br />
            <strong>Device:</strong> ${info.device}<br />
            <strong>Signed in to your account:</strong> ${info.signedIn}
          </p>
          `;
}

function buildPasswordResetEmailHtml({resetLink, recipientEmail, requestInfo}) {
  const logoUrl = "https://zedexams.com/password-reset-logo.png";
  return `
    <div style="margin:0;padding:24px;background-color:#f4f1ea;font-family:Arial,sans-serif;color:#1f2937;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="padding:28px 32px;background:#1a1f2e;color:#ffffff;">
          <div style="margin-bottom:16px;">
            <img
              src="${logoUrl}"
              alt="ZedExams"
              width="96"
              height="96"
              style="display:block;width:96px;height:96px;border-radius:20px;"
            />
          </div>
          <div style="font-size:28px;font-weight:700;letter-spacing:0.02em;">ZedExams</div>
          <div style="margin-top:8px;font-size:14px;line-height:1.5;color:#d1d5db;">
            Password reset request
          </div>
        </div>
        <div style="padding:32px;">
          <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#111827;">Reset your password</h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#374151;">
            We received a request to reset the password for your ZedExams account.
          </p>
          ${requestInfoHtml(requestInfo)}<p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#374151;">
            Use the button below to choose a new password. If you did not request this, you can ignore this message and your password will stay the same.
          </p>
          <div style="margin:0 0 24px;">
            <a href="${resetLink}" style="display:inline-block;background:#c5613f;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:10px;">
              Reset password
            </a>
          </div>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.7;color:#4b5563;">
            If the button does not work, open this link:
          </p>
          <p style="margin:0 0 24px;padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:12px;line-height:1.7;word-break:break-word;color:#374151;">
            ${resetLink}
          </p>
          <p style="margin:0;font-size:13px;line-height:1.7;color:#6b7280;">
            This email was sent to ${recipientEmail}.
          </p>
        </div>
      </div>
    </div>
  `;
}

function buildPasswordResetEmailText({resetLink, requestInfo}) {
  return [
    "ZedExams password reset request",
    "",
    "We received a request to reset the password for your ZedExams account.",
    ...requestInfoLines(requestInfo),
    "Open the link below to choose a new password:",
    resetLink,
    "",
    "If you did not request this, you can ignore this email.",
  ].join("\n");
}

module.exports = {
  buildPasswordResetEmailHtml,
  buildPasswordResetEmailText,
  describePasswordResetRequest,
};
