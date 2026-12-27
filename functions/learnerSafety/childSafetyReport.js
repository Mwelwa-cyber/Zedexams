"use strict";

/**
 * What happens when a message that did not come through the contact form says a
 * child may be in danger: it is filed as a `child_safety` row in
 * `contactMessages`, whose create trigger
 * (notifications/adminNotificationTriggers.js) emails the team at once and puts
 * it first in /admin/reports.
 *
 * The child's words live in that report and nowhere else: not in a log line,
 * not in `whatsappConversations` (the AI helper reads that history back on the
 * next message), and they never reach a model.
 *
 * Everything that touches the outside is passed in, so this runs under plain
 * `node`.
 */

const crypto = require("node:crypto");
const {screenLearnerMessage} = require("./learnerSafetyCore");
const {buildHighPriorityReportAlert} = require("../notifications/highPriorityReportCore");

const COLLECTION = "contactMessages";
const ALREADY_EXISTS = 6; // Firestore's code for create() on an existing document
// A send that hangs must not eat the time the report needs.
const SEND_TIMEOUT_MS = 10000;
const WHATSAPP_NOTE = "\n\nA person at ZedExams will read your message too.";

/**
 * Write one report, once: the document id comes from the message it is about,
 * so a second delivery of the same message finds it there.
 * @returns {Promise<{filed: boolean, duplicate?: boolean}>} throws when it could not be saved
 */
async function fileChildSafetyReport({db, key, now, report}) {
  const id = `safety_${crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 40)}`;
  try {
    await db.collection(COLLECTION).doc(id).create({
      ...report,
      category: "child_safety",
      priority: "urgent",
      status: "new",
      createdAt: now,
    });
    return {filed: true};
  } catch (err) {
    if (err && err.code === ALREADY_EXISTS) return {filed: true, duplicate: true};
    throw err;
  }
}

/** How a person can find the sender: a phone number, or what WhatsApp gives in its place. */
function senderContact(msg) {
  if (/^\d+$/.test(msg.from)) return {phone: `+${msg.from}`};
  const username = msg.username ? `@${String(msg.username).replace(/^@/, "")}` : null;
  return {phone: `WhatsApp ${username || msg.from} (phone number hidden)`, whatsappUserId: msg.from};
}

function within(promise, ms) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve({status: "failed", error: "timed out"}), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * Answer and report one inbound WhatsApp message if its words say a child may
 * be in danger. The reply and the report do not depend on each other: whichever
 * fails, the other still happens and the team hears about it. A reply that did
 * not go out is written on the report (and so in its email); a report that
 * could not be saved is emailed whole.
 *
 * @param {object} args
 * @param {{from: string, name: ?string, text: string, messageId: string}} args.msg
 * @param {FirebaseFirestore.Firestore} args.db
 * @param {*} args.now server timestamp
 * @param {(body: string) => Promise<{status: string}>} args.send
 * @param {() => Promise<boolean>} args.claim true the first time this message id is seen
 * @param {(alert: object) => Promise<{delivered: boolean}>} args.sendAlert
 * @returns {Promise<boolean>} true when the message was one of these (the AI must not see it)
 */
async function handleUnsafeWhatsApp({msg, db, now, send, claim, sendAlert, sendTimeoutMs = SEND_TIMEOUT_MS}) {
  const verdict = screenLearnerMessage(msg.text);
  if (verdict.action !== "respond") return false;
  // A claim that cannot be read counts as a first sight: twice is better than never.
  if (!(await claim().catch(() => true))) return true;

  let replied = "failed";
  try {
    const res = await within(send(verdict.reply + WHATSAPP_NOTE), sendTimeoutMs);
    if (res && res.status === "sent") replied = "sent";
  } catch (err) {
    console.error("[whatsappSafety] reply failed", (err && err.message) || err);
  }

  const report = {
    source: "whatsapp",
    name: msg.name || "WhatsApp user",
    ...senderContact(msg),
    message: msg.text.slice(0, 4000),
    autoReply: replied,
  };
  let filed = false;
  try {
    await fileChildSafetyReport({db, key: `whatsapp:${msg.messageId || `${msg.from}:${msg.timestamp}`}`, now, report});
    filed = true;
  } catch (err) {
    console.error("[whatsappSafety] report could not be saved", (err && err.message) || err);
    const alert = buildHighPriorityReportAlert({data: {...report, category: "child_safety"}});
    try {
      const res = await sendAlert({
        ...alert,
        lines: ["This report could NOT be saved, so it is not in the Reports inbox. Keep this message.", "", ...alert.lines],
      });
      if (!res || !res.delivered) console.error("[whatsappSafety] the team could not be told about an unsaved report");
    } catch (alertErr) {
      console.error("[whatsappSafety] the team could not be told", (alertErr && alertErr.message) || alertErr);
    }
  }
  console.log("[whatsappSafety] handled", {category: verdict.category, replied, filed});
  return true;
}

module.exports = {fileChildSafetyReport, handleUnsafeWhatsApp, senderContact};
