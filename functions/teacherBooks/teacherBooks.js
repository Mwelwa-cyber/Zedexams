"use strict";

/** Wires the books endpoint to Firebase. What it does: teacherBooksHandler.js. The builder is in index.js. */

const {getAuth} = require("firebase-admin/auth");
const {getFirestore} = require("firebase-admin/firestore");
const {getStorage} = require("firebase-admin/storage");
const {applyCors} = require("../cors");
const {assertDecodedVerified} = require("../authGuard");
const {softVerifyAppCheckHttp} = require("../appCheckHttp");
const {guardHttpRateLimit} = require("../rateLimit");
const {getUserPlanContext} = require("../teacherTools/usageMeter");
const {createTeacherBooksHandler} = require("./teacherBooksHandler");

async function verifyIdToken(req) {
  const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    return await getAuth().verifyIdToken(token);
  } catch {
    return null;
  }
}

const SWITCH_TTL_MS = 60 * 1000;
let kept = {at: 0, on: false};

/** settings/global.featureFlags.booksForTeachers. Unreadable means closed. */
async function readSwitch() {
  if (Date.now() - kept.at < SWITCH_TTL_MS) return kept.on;
  try {
    const snap = await getFirestore().doc("settings/global").get();
    kept = {at: Date.now(), on: snap.exists && snap.data()?.featureFlags?.booksForTeachers === true};
    return kept.on;
  } catch (err) {
    console.warn("[apiTeacherBooks] switch unreadable, staying closed:", err?.message || err);
    return false;
  }
}

const handleTeacherBooks = createTeacherBooksHandler({
  applyCors,
  verifyIdToken,
  assertDecodedVerified,
  softVerifyAppCheckHttp,
  guardHttpRateLimit,
  readRole: async (uid) => (await getFirestore().doc(`users/${uid}`).get()).data()?.role,
  readPlan: async (uid) => (await getUserPlanContext(uid)).plan,
  readSwitch,
  readFile: async (path) => (await getStorage().bucket().file(path).download())[0],
});

module.exports = {handleTeacherBooks};
