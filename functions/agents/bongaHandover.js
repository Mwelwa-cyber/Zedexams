"use strict";

/**
 * The WhatsApp helper's way to a person: the message becomes a row in
 * `contactMessages`, the Reports inbox at /admin/reports, whose create trigger
 * tells the admins (notifications/adminNotificationTriggers.js).
 *
 * Only what a parent or teacher wrote AFTER choosing "Talk to a person" is
 * filed. The document id comes from the message id, so Meta delivering it twice
 * leaves one row.
 *
 * Firestore is passed in, so this runs under plain `node`.
 */

const crypto = require("node:crypto");
const {senderContact} = require("../learnerSafety/childSafetyReport");

const ALREADY_EXISTS = 6; // Firestore's code for create() on an existing document

/** @returns {Promise<void>} throws when it could not be saved */
async function fileWhatsAppMessage({db, msg, audience, now}) {
  const key = msg.messageId || `${msg.from}:${msg.timestamp}`;
  const id = `whatsapp_${crypto.createHash("sha256").update(String(key)).digest("hex").slice(0, 40)}`;
  const photo = msg.type && msg.type !== "text" ? "\n\n(Sent with a picture or file that cannot be opened here.)" : "";
  try {
    await db.collection("contactMessages").doc(id).create({
      source: "whatsapp",
      name: msg.name || "WhatsApp user",
      role: audience,
      ...senderContact(msg),
      message: msg.text.slice(0, 2000) + photo,
      status: "new",
      createdAt: now,
    });
  } catch (err) {
    if (err && err.code === ALREADY_EXISTS) return;
    throw err;
  }
}

module.exports = {fileWhatsAppMessage};
