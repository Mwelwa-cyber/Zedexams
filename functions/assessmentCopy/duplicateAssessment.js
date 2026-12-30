/**
 * duplicateAssessment — "Make a copy" of an assessment paper (callable).
 *
 * Order of work, chosen so a failure part-way leaves nothing a teacher sees:
 *   1. read + authorise (owner only),
 *   2. copy every Storage object the paper shows to a path the copy owns,
 *   3. write the copy's questions,
 *   4. write the copy's paper document LAST — until it exists, the questions
 *      above sit under a parent nobody can list.
 * On any failure after step 2 the copied blobs and written questions are
 * removed best-effort and the call fails; the original is never written to.
 * Why the blobs are copied at all: see duplicateAssessmentCore.js.
 */

const crypto = require("node:crypto");
const core = require("./duplicateAssessmentCore");

const COPY_CONCURRENCY = 5;
const BATCH_LIMIT = 450;

/**
 * Run `fn` over `items`, `limit` at a time. On the first failure no NEW item
 * is started, and the call waits for every item already running before it
 * rejects — so whoever cleans up afterwards sees every copy that landed.
 * (Promise.all over the workers would reject while one was still mid-copy,
 * and that copy would land after the clean-up had run.)
 */
async function mapLimit(items, limit, fn) {
  let next = 0;
  let firstError = null;
  async function worker() {
    while (!firstError && next < items.length) {
      const i = next++;
      try {
        await fn(items[i], i);
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, worker));
  if (firstError) throw firstError;
}

function isNotFound(err) {
  return Boolean(err && (err.code === 404 || err.code === "404" ||
    /No such object|Not Found/i.test(String(err.message || ""))));
}

/**
 * Copy the blobs (to `destinationFor(index, srcPath)`, or the paper-copy
 * folder by default — the question bank reuses this). Returns { map: Map<oldUrl,newUrl>, written: [paths] }.
 * A source object that no longer exists keeps its old URL: there is nothing
 * to share, and nothing a trigger could delete out from under the copy. So
 * does one `ownerUid` may not have copied (core.mayCopyObject).
 */
async function copyBlobs({bucket, uid, newId, plan, newToken, destinationFor, ownerUid = uid}) {
  const dest = destinationFor || ((i, path) => core.destinationPath(uid, newId, i, path));
  const map = new Map();
  const written = [];
  try {
    await mapLimit(plan, COPY_CONCURRENCY, async ({url, path}, i) => {
      const src = bucket.file(path);
      let meta;
      try {
        [meta] = await src.getMetadata();
      } catch (err) {
        if (isNotFound(err)) return;
        throw err;
      }
      if (!core.mayCopyObject({url, path, meta, ownerUid})) {
        console.warn(JSON.stringify({evt: "imageCopy.refused", ownerUid: ownerUid || null, path}));
        return;
      }
      const target = dest(i + 1, path);
      const token = newToken();
      // `metadata` here IS the custom metadata, unlike in save(): nested one
      // level deeper, the token was lost and every copy was refused with 401.
      await src.copy(bucket.file(target), {
        ...(meta && meta.contentType ? {contentType: meta.contentType} : {}),
        ...(meta && meta.cacheControl ? {cacheControl: meta.cacheControl} : {}),
        metadata: {firebaseStorageDownloadTokens: token, copiedFrom: path},
      });
      written.push(target);
      map.set(url, core.downloadUrl(bucket.name, target, token));
    });
  } catch (err) {
    await removeBlobs(bucket, written);
    throw err;
  }
  return {map, written};
}

async function removeBlobs(bucket, paths) {
  for (const p of paths) {
    try {
      await bucket.file(p).delete({ignoreNotFound: true});
    } catch { /* best effort */ }
  }
}

/**
 * The work, with every dependency injected so it can be tested against fakes.
 * Returns { assessmentId, copiedImages }.
 */
async function duplicateAssessmentWith({db, bucket, uid, role, assessmentId, serverTimestamp, newToken}) {
  const ref = db.collection("assessments").doc(assessmentId);
  const snap = await ref.get();
  const assessment = snap.exists ? {id: snap.id, ...snap.data()} : null;
  const authz = core.authorizeCopy({assessment, uid, role});
  if (!authz.ok) return {error: authz.code};

  const qSnap = await ref.collection("questions").orderBy("order", "asc").get();
  const questions = qSnap.docs.map((d) => ({_id: d.id, ...d.data()}));

  const newRef = db.collection("assessments").doc();
  const plan = core.planBlobCopies(assessment, questions, bucket.name);
  const {map, written} = await copyBlobs({bucket, uid, newId: newRef.id, plan, newToken});

  const writtenQuestions = [];
  try {
    const copies = questions.map((q) => core.buildCopiedQuestion(q, map));
    for (let i = 0; i < copies.length; i += BATCH_LIMIT) {
      const batch = db.batch();
      for (const q of copies.slice(i, i + BATCH_LIMIT)) {
        const qRef = newRef.collection("questions").doc();
        batch.set(qRef, q);
        writtenQuestions.push(qRef);
      }
      await batch.commit();
    }
    const paper = core.buildCopiedAssessment(assessment, {uid, map});
    await newRef.set({
      ...paper,
      questionCount: copies.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    for (const qRef of writtenQuestions) {
      try {
        await qRef.delete();
      } catch { /* best effort */ }
    }
    await removeBlobs(bucket, written);
    throw err;
  }
  return {assessmentId: newRef.id, copiedImages: written.length};
}

function createDuplicateAssessment({onCall, HttpsError, getFirestore, FieldValue, getStorage, assertVerifiedAuth, getUserRole}) {
  return onCall(
    {region: "us-central1", timeoutSeconds: 120, memory: "512MiB"},
    async (request) => {
      const uid = await assertVerifiedAuth(request);
      const assessmentId = String((request.data && request.data.assessmentId) || "");
      if (!assessmentId || assessmentId.includes("/")) {
        throw new HttpsError("invalid-argument", "Missing assessmentId.");
      }
      const role = await getUserRole(uid);
      let result;
      try {
        result = await duplicateAssessmentWith({
          db: getFirestore(),
          bucket: getStorage().bucket(),
          uid,
          role,
          assessmentId,
          serverTimestamp: () => FieldValue.serverTimestamp(),
          newToken: () => crypto.randomUUID(),
        });
      } catch (err) {
        console.error(JSON.stringify({evt: "assessmentCopy.failed", assessmentId, message: String(err && err.message)}));
        throw new HttpsError("internal", "The copy could not be made. Your paper is unchanged — please try again.");
      }
      if (result.error === "not-found") throw new HttpsError("not-found", "Assessment not found.");
      if (result.error === "permission-denied") throw new HttpsError("permission-denied", "Only teachers can copy papers.");
      if (result.error) throw new HttpsError("unauthenticated", "Please sign in.");
      console.log(JSON.stringify({evt: "assessmentCopy.done", assessmentId, copyId: result.assessmentId, copiedImages: result.copiedImages}));
      return result;
    },
  );
}

module.exports = {createDuplicateAssessment, duplicateAssessmentWith, copyBlobs, removeBlobs};
