"use strict";

/**
 * What a parent or teacher wrote to the WhatsApp helper and what it answered,
 * so that an admin can check it at /admin/whatsapp-chats (owner, 2026-12-27).
 *
 *   • Admins read it, nobody writes it from an app (firestore.rules).
 *   • A row is deleted after CHAT_KEEP_DAYS. /privacy says so: change both.
 *   • Never a learner's or a stranger's words. When a number that answered
 *     "parent" turns out to be a learner, what that sitting left is removed.
 *   • A child safety message is not here. It is in the Reports inbox.
 *
 * Firestore is passed in, so this runs under plain `node`.
 */

const crypto = require("node:crypto");
const {senderContact} = require("../learnerSafety/childSafetyReport");
const {ADULT_KEEP_MS} = require("./runners/bongaAudience");

const COLLECTION = "whatsappChats";
const CHAT_KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 400; // under Firestore's 500 writes to a batch

/** One question and its answer, as the document it is stored in. */
function chatRow({msg, audience, kind, answer, status, now}) {
  const key = msg.messageId || `${msg.from}:${msg.timestamp}`;
  return {
    id: crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 40),
    data: {
      chat: msg.from,
      contact: senderContact(msg).phone,
      name: msg.name || null,
      role: audience,
      question: msg.text.slice(0, 2000),
      withFile: Boolean(msg.type) && msg.type !== "text",
      answer: String(answer || "").slice(0, 1600),
      kind,
      status,
      at: new Date(now), // a Date, so that Firestore stores a time and not a number
    },
  };
}

/** Remove what this number left in the sitting that has just turned out to be a learner's. */
async function forgetSitting({db, phone, now}) {
  const snap = await db.collection(COLLECTION).where("chat", "==", phone).get();
  const since = now - ADULT_KEEP_MS;
  await Promise.all(snap.docs.filter((d) => {
    const at = d.data().at;
    return (typeof at?.toMillis === "function" ? at.toMillis() : Number(at)) >= since;
  }).map((d) => d.ref.delete()));
}

/**
 * Delete every row older than CHAT_KEEP_DAYS.
 * @returns {Promise<number>} how many went
 */
async function pruneWhatsAppChats({db, now}) {
  const cutoff = new Date(now - CHAT_KEEP_DAYS * DAY_MS);
  let gone = 0;
  for (let round = 0; round < 25; round += 1) {
    const snap = await db.collection(COLLECTION).where("at", "<", cutoff).limit(PAGE).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    gone += snap.docs.length;
    if (snap.docs.length < PAGE) break;
  }
  return gone;
}

module.exports = {COLLECTION, CHAT_KEEP_DAYS, chatRow, forgetSitting, pruneWhatsAppChats};
