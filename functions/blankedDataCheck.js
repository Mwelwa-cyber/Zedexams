"use strict";

/**
 * adminCheckWipedData — the wiped-data check behind /admin/wiped-data.
 *
 * It runs on the server, not in the page, because the check needs every class
 * list: read from the browser, each row would bring the learner's name, date
 * of birth and parent's phone to the admin's device. Here only the fields the
 * rules need are read, and only the findings are sent back.
 *
 * This file only reads. The one repair is in wipedTotalsFix.js.
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {getFirestore} = require("firebase-admin/firestore");
const {requireAdminMfa} = require("./security/requireAdminMfa");

async function adminCheckWipedDataHandler(request) {
  await requireAdminMfa(request);
  const {KINDS, scanKind} = await import("./shared/blankedDocs/blankedDocs.js");
  const kind = String(request.data?.kind || "");
  if (!Object.hasOwn(KINDS, kind)) {
    throw new HttpsError("invalid-argument", "kind must be quizzes or classes.");
  }
  const {checked, rows, unread} = await scanKind(getFirestore(), kind);
  return {kind, checked, rows, unread: unread.length, levels: KINDS[kind].levels};
}

module.exports = {adminCheckWipedDataHandler};
