"use strict";

/**
 * The words a guardian actually reads.
 *
 * Split from the Cloud Functions so they are testable without a runtime, and
 * because the content is a compliance artefact rather than incidental copy:
 * Play's Families policy and Zambia's Data Protection Act both expect a
 * guardian to be told WHO is asking, WHAT is collected about their child, and
 * HOW to say no — before they approve anything. A consent that was obtained
 * without saying those things is not consent.
 *
 * Two rules the templates follow:
 *
 *   • The decline route is as prominent as the approve route. A message that
 *     only offers "approve" is not asking a question, and a guardian who did
 *     not expect the email is exactly the person the flow exists to catch.
 *
 *   • The child's name is used, but nothing else about them. The email goes to
 *     an address a CHILD typed in, so it must be assumed to be capable of
 *     reaching the wrong person: it names the app, the first name, and the
 *     grade, and no more. If it went astray, nothing in it identifies a
 *     specific child to a stranger.
 *
 * Pure module — no firebase-admin, no nodemailer, no I/O.
 */

const APP_NAME = "ZedExams";
const SUPPORT_EMAIL = "support@zedexams.com";
const SUPPORT_WHATSAPP = "+260 977 740 465";
const PRIVACY_URL = "https://zedexams.com/privacy";
const TERMS_URL = "https://zedexams.com/terms";
const DELETE_URL = "https://zedexams.com/delete-account";

// What stands in for the tokenised link on the child's confirm screen. The
// token does not exist until the message is actually sent, and inventing one
// to make the preview look complete would mint a live consent credential for
// a message nobody has agreed to send yet.
const PREVIEW_LINK = "zedexams.com/consent/\u00b7\u00b7\u00b7\u00b7\u00b7";

// What we tell a guardian we hold about their child. Kept as a list rather
// than prose so it can be asserted against, and so a new learner field has an
// obvious place to be declared — or an obvious test to fail if it isn't.
const LEARNER_DATA_SUMMARY = Object.freeze([
  "their first name and the grade they are in",
  "their school name, if they add one",
  "the email address they sign in with",
  "quiz and exam results, and study progress",
]);

// What a child can and cannot do while we wait for the guardian. One wording for
// the email and the approval page, because the parent agrees to one thing. It
// must match what the app does: only the leaderboard and the free trial are
// refused (consentGuard.assertLearnerCapability); a payment may START
// (assertMayStartPurchase) and a confirmed one is recorded as the approval
// (paymentConsent.js); live races and Spelling Bee ask for no approval.
const BEFORE_APPROVAL = Object.freeze([
  "Until you approve, they can use the free notes, past papers, quizzes and games. " +
    "Some games are played against other learners, who see a nickname and never their real name.",
  "Their name does not show on a leaderboard, and they cannot start the free trial.",
  "They can start a purchase, but no money moves unless the person paying agrees to it. " +
    "We record a completed payment as a parent or guardian's approval.",
]);

/**
 * The same, for an account made with the guardian's own address: nothing opens
 * until they answer. `closed` is false for a Google account, whose address
 * Google has already checked, so it works in limited mode like any other.
 */
function whileYouDecide({sharedAddress = false, closed = false} = {}, childName) {
  const name = safeName(childName);
  const shared = `${name} signed up with this email address and told us it is yours. ` +
    "They sign in with it, and emails about their password come to it.";
  if (sharedAddress && closed) {
    return [shared, "Their account stays closed until you approve it."];
  }
  return sharedAddress ? [shared, ...BEFORE_APPROVAL] : [...BEFORE_APPROVAL];
}

/** Said before the yes, as section 15(3) of the Data Protection Act asks. */
const TAKE_IT_BACK = `You can take your approval back at any time: email ${SUPPORT_EMAIL}.`;

function safeName(value) {
  const s = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return s.slice(0, 60) || "your child";
}

/**
 * Build the guardian consent email.
 *
 * @param {object} args
 * @param {string} args.childName   First name, or a fallback.
 * @param {string} args.approveUrl  The tokenised approve link.
 * @param {string} args.declineUrl  The tokenised decline link.
 * @param {number} args.expiryDays
 * @param {boolean} [args.sharedAddress] The child signs in with this address.
 * @param {boolean} [args.closed] Nothing opens until it is answered.
 * @return {{subject: string, text: string}}
 */
function buildConsentEmail({childName, approveUrl, declineUrl, expiryDays, sharedAddress, closed}) {
  const name = safeName(childName);
  const subject = `${APP_NAME}: please approve ${name}'s learning account`;

  const text = [
    "Hello,",
    "",
    `${name} has created a learner account on ${APP_NAME}, a Zambian learning `,
    `platform for the CBC curriculum (zedexams.com). Because they are under 18, `,
    "we need a parent or guardian to approve the account before they can use it fully.",
    "",
    ...whileYouDecide({sharedAddress, closed}, childName),
    "",
    "TO APPROVE:",
    approveUrl,
    "",
    "One tap on Approve also confirms this email address is yours. We will not",
    "send you a second email to check it.",
    "",
    "IF YOU DID NOT EXPECT THIS, or you do not want the account to exist:",
    declineUrl,
    "",
    `Either link works for ${expiryDays} days.`,
    "",
    `WHAT WE STORE ABOUT ${name.toUpperCase()}:`,
    ...LEARNER_DATA_SUMMARY.map((line) => `  - ${line}`),
    "",
    "We do not show advertising to learners, we never sell their data, and we do",
    "not record their screen or track their location.",
    "",
    "As a parent or guardian you can, at any time, ask us to show you, correct, or",
    `delete everything we hold about them: ${DELETE_URL}`,
    TAKE_IT_BACK,
    "",
    `Terms & Conditions: ${TERMS_URL}`,
    `Full privacy policy: ${PRIVACY_URL}`,
    "",
    `${APP_NAME} — ${SUPPORT_EMAIL} — WhatsApp ${SUPPORT_WHATSAPP}`,
  ].join("\n");

  return {subject, text};
}

/**
 * Build the WhatsApp message body. Shorter — a wall of text in WhatsApp does
 * not get read — but it still carries both links, because the decline route
 * cannot be the one that gets trimmed for length.
 *
 * EACH LINK ENDS A LINE. WhatsApp linkifies up to the next whitespace, so
 * joining these lines with "" — as this did until the channel became the
 * default one — glued `Not expected...` onto the end of the approve URL and
 * produced a link whose token was several words long. Every WhatsApp consent
 * link sent that way was dead on arrival, and the pre-existing test could not
 * see it: the message still CONTAINS the approve URL, as a prefix of a longer
 * broken one.
 */
function buildConsentWhatsAppText({childName, approveUrl, declineUrl}) {
  const name = safeName(childName);
  return [
    `Hello! ${name} created a learner account on ${APP_NAME} (zedexams.com), ` +
      "a Zambian CBC learning app. They are under 18, so we need a parent or " +
      "guardian to approve it.",
    "",
    `Approve: ${approveUrl}`,
    "",
    `Not expected / remove the account: ${declineUrl}`,
    "",
    `Questions: ${SUPPORT_EMAIL}`,
  ].join("\n");
}

/**
 * The message as it will actually go out, for the CHILD to check before we
 * send it.
 *
 * Built by the same two builders the send uses, with the token elided,
 * because a preview assembled by a second function is a preview that can
 * drift from the message — and the whole point of showing it is that a
 * mistyped digit is invisible to everyone otherwise: the child waits, the
 * guardian got nothing, and support cannot see why the account is stuck.
 *
 * @param {object} args
 * @param {string} args.channel   "email" | "whatsapp"
 * @param {string} args.childName
 * @return {{channel: string, subject: string, body: string, linkPlaceholder: string}}
 */
function buildConsentPreview({channel, childName}) {
  const approveUrl = `${PREVIEW_LINK}`;
  const declineUrl = `${PREVIEW_LINK}`;
  if (channel === "whatsapp") {
    return {
      channel: "whatsapp",
      subject: "",
      body: buildConsentWhatsAppText({childName, approveUrl, declineUrl}),
      linkPlaceholder: PREVIEW_LINK,
    };
  }
  const {subject, text} = buildConsentEmail({
    childName, approveUrl, declineUrl, expiryDays: 7,
  });
  return {channel: "email", subject, body: text, linkPlaceholder: PREVIEW_LINK};
}

module.exports = {
  APP_NAME,
  SUPPORT_EMAIL,
  SUPPORT_WHATSAPP,
  PRIVACY_URL,
  TERMS_URL,
  DELETE_URL,
  BEFORE_APPROVAL,
  LEARNER_DATA_SUMMARY,
  TAKE_IT_BACK,
  whileYouDecide,
  safeName,
  buildConsentEmail,
  buildConsentWhatsAppText,
  buildConsentPreview,
  PREVIEW_LINK,
};
