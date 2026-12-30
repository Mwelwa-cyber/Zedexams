/**
 * getBlopHello — "Hello, Grace!" in Blop's voice, for the learner who asks.
 *
 * The page asks in the background and never waits for it. The name is read from
 * the learner's own account, never taken from the request, so nobody can have
 * other words recorded. Only this function talks to ElevenLabs, and all it
 * sends is those two words: no surname, no grade, no id. The rules are in
 * blopNameCore.js.
 *
 * What is recorded sits in the locked Storage folder `blop-names/`, which no
 * browser can read (storage.rules), and goes out only as this answer.
 *
 * An admin can ask for one name of their own choosing with the switch off
 * (`tryName`), to hear it before any learner's name is sent. It is counted.
 *
 * Handler only: the onCall options live in functions/index.js, where the
 * frozen-surface guard reads them.
 */

"use strict";

const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {getStorage} = require("firebase-admin/storage");
const {assertVerifiedAuth} = require("../authGuard");
const {assertCallableRateLimit} = require("../rateLimit");
const {getUserRole, isAdminRole} = require("../aiService");
const {resolveCallerAccess} = require("../consentGuard");
const core = require("./blopNameCore");

const MAX_BYTES = 400 * 1024; // two words are about 25 KB

async function readRecording(path) {
  try {
    const [audio] = await getStorage().bucket().file(path).download();
    return audio?.length && audio.length <= MAX_BYTES ? audio : null;
  } catch (err) {
    if (err?.code === 404) return null;
    // Not "there is none": recording it again would be paid for again.
    throw err;
  }
}

/** One change of the counts doc. `change` gets what is there and returns what to write, or null. */
async function changeCounts(change) {
  const db = getFirestore();
  const ref = db.doc(core.COUNTS_PATH);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const {write, answer} = change(snap.exists ? snap.data() : null);
    if (write) tx.set(ref, {...write, updatedAt: FieldValue.serverTimestamp()});
    return answer;
  });
}

async function recordHello({uid, name, key, path}) {
  const text = core.helloFor(name);
  const reserved = await changeCounts((counts) => {
    const answer = core.reserveName(counts, {key, uid, credits: text.length, nowMs: Date.now()});
    return {write: answer.next, answer};
  });
  if (!reserved.ok) return {audio: null, reason: reserved.reason};

  let audio = null;
  try {
    const made = await require("../elevenLabsClient").synthesize({text, voiceId: core.BLOP_VOICE, modelId: core.BLOP_MODEL});
    if (made.ok && made.audio.length <= MAX_BYTES) {
      audio = made.audio;
      await require("../aiCostTracking").recordAiTtsUsage({
        uid, voice: core.BLOP_VOICE, characters: text.length, tool: "blop-name", provider: "elevenlabs",
      });
      await getStorage().bucket().file(path).save(audio, {contentType: "audio/mpeg", metadata: {cacheControl: "private, no-store"}});
    } else {
      // Never the name: these logs are read by people.
      console.error("[blopName] not recorded:", made.error || "too long");
    }
  } catch (err) {
    console.error("[blopName] recording failed:", err?.message || err);
  }
  await changeCounts((counts) => ({write: core.settleName(counts, {key, ok: Boolean(audio), nowMs: Date.now()})}))
      .catch((err) => console.error("[blopName] counts not settled:", err?.message || err));
  return {audio, reason: audio ? null : "failed"};
}

exports.getBlopHelloHandler = async (request) => {
  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "getBlopHello", userPerMin: 6});
  const uid = request.auth.uid;

  let name = null;
  const tryName = request.data?.tryName;
  if (tryName !== undefined) {
    if (!isAdminRole(await getUserRole(uid))) throw new HttpsError("permission-denied", "Admins only.");
    name = core.sayableName({displayName: typeof tryName === "string" ? tryName : ""});
    if (!name) throw new HttpsError("invalid-argument", "Type one first name.");
  } else {
    const snap = await getFirestore().doc(core.SWITCH_PATH).get();
    if (!core.nameSwitchOn(snap.exists ? snap.data() : null)) return {status: "off"};
    // The same approval every other thing a child's account waits for goes by.
    const {access, user} = await resolveCallerAccess(uid);
    if (!core.mayRecordName(user, access)) return {status: "not-yet"};
    name = core.sayableName(user);
    if (!name) return {status: "plain"};
  }

  const key = core.recordingKey(name);
  const path = core.recordingPath(key);
  let audio = await readRecording(path);
  let reason = null;
  if (!audio) ({audio, reason} = await recordHello({uid, name, key, path}));
  if (!audio) return {status: "later", reason};
  return {status: "ready", hello: core.helloFor(name), audioBase64: audio.toString("base64")};
};
