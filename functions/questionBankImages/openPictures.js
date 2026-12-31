/**
 * openBankPictures (body): opens the picture copies that were saved without
 * their key.
 *
 * A Firebase picture link works because the file carries the same download
 * token as the link. From 6 to 30 December 2026 copyBlobs lost that token, so
 * the copies made for the question bank, and for "Make a copy" of a paper, are
 * in Storage but every link to them answers 401 ("Image unavailable").
 *
 *   {action: 'look'}  counts. Writes nothing.
 *   {action: 'open'}  puts the token from the link on the file it names
 *
 * And for the picture or passage several questions share (sharedParts.js):
 *   {action: 'lookShared'}        counts. Writes nothing.
 *   {action: 'bringShared', run}  adds it to the questions that lost it
 *   {action: 'undoShared', run}   takes that back
 *
 * No question or paper changes: only the file's own label does. A file is
 * touched only inside the folder the server made for that row or paper, and
 * only when it has no token at all, so a link somebody wrote by hand cannot
 * open another picture. Running it again does nothing.
 */

const {parseStoragePathFromUrl} = require("../storageCleanup/helpers");
const {BANK_IMAGE_PREFIX, questionImageUrls} = require("./bankImageOwnershipCore");
const {urlToken} = require("../assessmentCopy/duplicateAssessmentCore");
const {remember} = require("../questionBankTidy/bankRows");
const {eachAtOnce, countShared, bringShared, undoShared} = require("./sharedParts");

const LIMITS = Object.freeze({page: 500, atOnce: 60});
const TYPES = {png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif"};

const isNotFound = (err) => Boolean(err) && (err.code === 404 || err.statusCode === 404);

function readJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The pictures a question shows from `folder`: [{path, token}], each file once. */
function picturesIn(folder, question, bucketName) {
  const found = new Map();
  for (const url of questionImageUrls(question)) {
    const path = parseStoragePathFromUrl(url, bucketName);
    const token = urlToken(url);
    if (path && token && path.startsWith(folder)) found.set(path, {path, token});
  }
  return [...found.values()];
}

/** Every file in a folder and its label, by path. One call reads 1,000, where asking for each took minutes. */
async function filesIn(bucket, prefix) {
  const files = new Map();
  let query = {prefix, autoPaginate: false, maxResults: 1000};
  while (query) {
    const [page, next] = await bucket.getFiles(query);
    for (const file of page) files.set(file.name, file.metadata || {});
    query = next;
  }
  return files;
}

/** Every document a query finds, a page at a time. */
async function* pagesOf(query, orderField) {
  let after = null;
  for (;;) {
    let q = query.orderBy(orderField);
    if (after) q = q.startAfter(after);
    const {docs} = await q.limit(LIMITS.page).get();
    yield docs;
    if (docs.length < LIMITS.page) return;
    after = docs[docs.length - 1];
  }
}

/** 'open' | 'refused' | 'gone' for one file. `fix` puts the token on a refused one. */
async function settle(bucket, files, {path, token}, fix) {
  const file = bucket.file(path);
  let meta = files.get(path);
  if (!meta) {
    // Not in the list: it can be a file of a copied paper, or one saved a moment ago.
    try {
      [meta] = await file.getMetadata();
    } catch (err) {
      if (isNotFound(err)) return "gone";
      throw err;
    }
  }
  if (meta.metadata && meta.metadata.firebaseStorageDownloadTokens) return "open";
  if (fix) {
    const type = TYPES[path.split(".").pop().toLowerCase()];
    await file.setMetadata({
      ...(!/^image\//.test(meta.contentType || "") && type ? {contentType: type} : {}),
      metadata: {firebaseStorageDownloadTokens: token},
    });
  }
  return "refused";
}

/**
 * @param {{db, bucket, data: object, documentId}} deps  passed in, so a plain-node test drives it
 * @returns {{bank: object, papers: object}} each {questions, pictures, gone, failed}:
 *   questions that have a refused picture, refused pictures (opened now, after
 *   'open'), pictures whose file is no longer there, and those that failed
 */
async function openBankPictures({db, bucket, data, documentId, uid, serverTimestamp, deleteField, increment}) {
  const {action, run} = data || {};
  if (action === "lookShared") return countShared({db, documentId});
  if (action === "bringShared" || action === "undoShared") {
    if (typeof run !== "string" || !/^[\w-]{8,64}$/.test(run)) throw new RangeError("This press has no name.");
    if (action === "undoShared") return undoShared({db, run, serverTimestamp, deleteField});
    const out = await bringShared({db, documentId, run, serverTimestamp});
    const done = out.pictures + out.words + out.alone;
    if (done) await remember({db, field: "shared", run, uid, done: out.pictures + out.words, serverTimestamp, increment});
    return out;
  }
  if (action !== "look" && action !== "open") throw new RangeError("Unknown action.");
  const fix = action === "open";
  const tally = () => ({questions: 0, pictures: 0, gone: 0, failed: 0});
  const out = {bank: tally(), papers: tally()};

  const files = await filesIn(bucket, BANK_IMAGE_PREFIX);

  const settleAll = async (count, items) => {
    await eachAtOnce(items, async (pictures) => {
      let refused = 0;
      for (const picture of pictures) {
        try {
          const state = await settle(bucket, files, picture, fix);
          if (state === "refused") refused += 1;
          if (state === "gone") count.gone += 1;
        } catch (err) {
          count.failed += 1;
          if (count.failed === 1) console.warn("[bank pictures] a file was not settled", err && err.message);
        }
      }
      count.pictures += refused;
      if (refused) count.questions += 1;
    });
  };

  for await (const docs of pagesOf(db.collection("questionBank").select("data"), documentId)) {
    await settleAll(out.bank, docs.map((d) => picturesIn(`${BANK_IMAGE_PREFIX}${d.id}/`, readJson(d.data().data), bucket.name)));
  }
  // Only a paper made with "Make a copy" has this field.
  for await (const papers of pagesOf(db.collection("assessments").where("copiedFrom", ">", "").select("copiedFrom", "createdBy"), "copiedFrom")) {
    await eachAtOnce(papers, async (paper) => {
      const folder = `assessment-images/${paper.data().createdBy}/copies/${paper.id}/`;
      const {docs} = await db.collection("assessments").doc(paper.id).collection("questions").get();
      await settleAll(out.papers, docs.map((d) => picturesIn(folder, d.data(), bucket.name)));
    });
  }
  return out;
}

/** The callable's body. The builder (region, memory, cap) is in index.js. */
async function openBankPicturesHandler(request) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {HttpsError} = require("firebase-functions/v2/https");
  const {FieldPath, FieldValue, getFirestore} = require("firebase-admin/firestore");
  const {getStorage} = require("firebase-admin/storage");
  const {assertVerifiedAuth} = require("../authGuard");
  const {assertCallableRateLimit} = require("../rateLimit");
  const {getUserRole, isAdminRole} = require("../aiService");
  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "openBankPictures", userPerMin: 20});
  if (!isAdminRole(await getUserRole(request.auth.uid))) throw new HttpsError("permission-denied", "Admins only.");
  try {
    return await openBankPictures({
      db: getFirestore(), bucket: getStorage().bucket(), data: request.data, documentId: FieldPath.documentId(),
      serverTimestamp: () => FieldValue.serverTimestamp(), deleteField: () => FieldValue.delete(),
      uid: request.auth.uid, increment: (n) => FieldValue.increment(n),
    });
  } catch (err) {
    if (err instanceof RangeError) throw new HttpsError("invalid-argument", err.message);
    console.error("[bank pictures] failed", err);
    throw new HttpsError("internal", "The pictures could not be checked just now.");
  }
}

module.exports = {LIMITS, openBankPictures, openBankPicturesHandler};
