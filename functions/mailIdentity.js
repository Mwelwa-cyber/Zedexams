"use strict";

/**
 * Who the people we email see a message from.
 *
 * Emails to learners, parents and teachers say they are from
 * "ZedExams Support" <support@zedexams.com>, and a reply goes to that inbox,
 * not to the personal mailbox whose SMTP login sends the mail
 * (EMAIL_SMTP_USER). Mahenga asked for this on 15 December 2026.
 *
 * The SMTP login still signs in and is still the envelope sender (the SMTP
 * "MAIL FROM", which only shows as the hidden Return-Path), because the mail
 * server checks that the envelope sender belongs to the login. Only the
 * visible From and Reply-To change. No `sender` field is set, so mail apps
 * show no "on behalf of" line with the login address in it.
 *
 * Pure: no Firebase, no nodemailer. Tested by mailIdentity.test.js.
 */

const SUPPORT_ADDRESS = "support@zedexams.com";
const SUPPORT_NAME = "ZedExams Support";

function cleanAddress(value) {
  const s = String(value || "").trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s) ? s : "";
}

function listOf(value) {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter(Boolean);
}

/**
 * The From, Reply-To and envelope for one outgoing email.
 *
 * @param {string} loginUser the SMTP account that sends (EMAIL_SMTP_USER)
 * @param {{to?: string|string[], cc?: string|string[], bcc?: string|string[]}} recipients
 * @returns {{from: string, replyTo: string, envelope?: {from: string, to: string[]}}}
 *   Spread into nodemailer's sendMail. `envelope` is left out when the login
 *   is missing or already is the support address.
 */
function supportMailHeaders(loginUser, recipients = {}) {
  const out = {
    from: `"${SUPPORT_NAME}" <${SUPPORT_ADDRESS}>`,
    replyTo: SUPPORT_ADDRESS,
  };
  const login = cleanAddress(loginUser);
  if (login && login.toLowerCase() !== SUPPORT_ADDRESS) {
    out.envelope = {
      from: login,
      to: [...listOf(recipients.to), ...listOf(recipients.cc), ...listOf(recipients.bcc)],
    };
  }
  return out;
}

module.exports = {SUPPORT_ADDRESS, SUPPORT_NAME, supportMailHeaders};
