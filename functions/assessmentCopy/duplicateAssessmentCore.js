/**
 * "Make a copy" of an assessment paper — the pure half.
 *
 * Why a copy needs its OWN pictures. The storage-cleanup triggers
 * (storageCleanup/onQuestionChange.js) delete the blobs a question referenced
 * when that question is deleted or its image is swapped, and they only spare
 * a blob that a SIBLING question in the same paper still shows. A copy whose
 * questions pointed at the original's files would therefore lose every
 * picture the moment the original was deleted (and vice versa). So every
 * Storage object a copied paper shows is copied to a path the copy owns, and
 * the copy's fields are rewritten to the new URLs. Nothing is shared.
 *
 * What is NOT copied: images on the paper document itself — passage pictures
 * (`passages[].imageUrl`) and the school logo. No trigger ever deletes those,
 * so sharing them cannot blank either paper, and a copied passage picture
 * would be left behind when the copy was deleted (nothing cleans a parent
 * document's images). Shared, they stay referenced for as long as either
 * paper exists.
 *
 * Everything here is deterministic and free of Firebase so it runs under
 * plain `node`.
 */

const {parseStoragePathFromUrl} = require("../storageCleanup/helpers");

const TITLE_MAX = 200;
const COPY_SUFFIX = " (copy)";

/**
 * Title for the copy. A name the teacher chose gets " (copy)" so the two
 * can be told apart in the library. A GENERATED name is left as it is and
 * stays 'auto': the studio regenerates it from the paper's own fields, which
 * is what lets a copy retargeted to another term or class rename itself — the
 * commonest reason to copy a paper. The library tells them apart by the
 * `copiedFrom` field instead.
 */
function copyTitle(assessment) {
  const title = String((assessment && assessment.title) || "").trim();
  const manual = assessment && assessment.titleSource === "manual";
  if (!manual || !title) return {title, titleSource: title ? (assessment.titleSource || "auto") : "auto"};
  const room = TITLE_MAX - COPY_SUFFIX.length;
  return {title: `${title.slice(0, room)}${COPY_SUFFIX}`, titleSource: "manual"};
}

/** Every image URL a question doc shows, by field — mirrors collectQuestionImagePaths. */
function questionImageUrls(q) {
  const out = [];
  if (!q) return out;
  if (q.imageUrl) out.push(q.imageUrl);
  if (Array.isArray(q.images)) for (const img of q.images) if (img && img.url) out.push(img.url);
  if (Array.isArray(q.optionMedia)) for (const m of q.optionMedia) if (m && m.imageUrl) out.push(m.imageUrl);
  if (q.passage && typeof q.passage === "object" && q.passage.imageUrl) out.push(q.passage.imageUrl);
  return out;
}

/**
 * The Storage objects to copy, de-duplicated. Each entry is
 * { url, path } for a URL that resolves into OUR bucket. External URLs and
 * data: URIs are not Storage objects and are left untouched.
 */
function planBlobCopies(assessment, questions, bucketName) {
  const byUrl = new Map();
  const urls = [];
  for (const q of questions || []) urls.push(...questionImageUrls(q));
  for (const url of urls) {
    if (byUrl.has(url)) continue;
    const path = parseStoragePathFromUrl(url, bucketName);
    if (path) byUrl.set(url, path);
  }
  return [...byUrl.entries()].map(([url, path]) => ({url, path}));
}

// Folders storage.rules lets any teacher read, so copying from them hands over
// nothing new. The per-user ones below are readable by their owner only.
const SHARED_IMAGE_PREFIXES = ["picture-bank/", "quiz-images/", "visual-studio/",
  "lesson-images/", "lesson-files/", "lesson-presentations/", "papers/"];
const OWN_IMAGE_PREFIXES = ["assessment-images/", "user-branding/"];

/** The download token a Firebase URL carries, or "". */
function urlToken(url) {
  const m = /[?&]token=([^&#]+)/.exec(String(url || ""));
  if (!m) return "";
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return "";
  }
}

function isImageObject(path, meta) {
  const type = String((meta && meta.contentType) || "").toLowerCase();
  if (type && type !== "application/octet-stream") return type.startsWith("image/");
  return /\.(png|jpe?g|webp|gif|svg)$/i.test(String(path));
}

/**
 * May this object be copied for `ownerUid`? The copy is made with the admin SDK
 * and comes back with a public link, and the URL is whatever the question's
 * author wrote, so without this a teacher could name any file in the bucket —
 * an invoice, an admin's upload, a colleague's picture — and be handed it.
 *
 * Yes when it is a picture AND they could already open it: it is in a folder
 * they may read, or the URL carries the file's own download token (which is how
 * a bank picture, or one an admin generated, reaches a teacher's paper).
 */
function mayCopyObject({url, path, meta, ownerUid}) {
  if (!isImageObject(path, meta)) return false;
  if (SHARED_IMAGE_PREFIXES.some((p) => path.startsWith(p))) return true;
  if (ownerUid && OWN_IMAGE_PREFIXES.some((p) => path.startsWith(`${p}${ownerUid}/`))) return true;
  const token = urlToken(url);
  const custom = (meta && meta.metadata) || {};
  const tokens = String(custom.firebaseStorageDownloadTokens || "").split(",").filter(Boolean);
  return Boolean(token) && tokens.includes(token);
}

/** Destination path for the n-th copied blob. Keeps the original file name. */
function destinationPath(uid, newAssessmentId, index, srcPath) {
  const base = String(srcPath).split("/").pop() || "image";
  const safe = base.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "image";
  return `assessment-images/${uid}/copies/${newAssessmentId}/${index}-${safe}`;
}

/** Firebase download URL for an object with a known token. */
function downloadUrl(bucketName, path, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/` +
    `${encodeURIComponent(path)}?alt=media&token=${token}`;
}

function swap(url, map) {
  return url && map.has(url) ? map.get(url) : url;
}

/** A question with every image URL rewritten through `map`. Pure; returns a new object. */
function rewriteQuestion(q, map) {
  const next = {...q};
  if (next.imageUrl) next.imageUrl = swap(next.imageUrl, map);
  if (Array.isArray(next.images)) {
    next.images = next.images.map((img) => (img && img.url ? {...img, url: swap(img.url, map)} : img));
  }
  if (Array.isArray(next.optionMedia)) {
    next.optionMedia = next.optionMedia.map((m) => (m && m.imageUrl ? {...m, imageUrl: swap(m.imageUrl, map)} : m));
  }
  if (next.passage && typeof next.passage === "object" && next.passage.imageUrl) {
    next.passage = {...next.passage, imageUrl: swap(next.passage.imageUrl, map)};
  }
  return next;
}

// Fields that describe the ORIGINAL document's life, not its content.
const DROPPED_FIELDS = ["id", "createdAt", "updatedAt", "updatedBy", "copiedFrom", "copiedFromTitle"];

/**
 * The copy's paper document (without timestamps — the effectful half stamps
 * those). Content is carried over whole; identity and ownership are reset.
 */
function buildCopiedAssessment(assessment, {uid, map}) {
  const out = {...assessment};
  for (const k of DROPPED_FIELDS) delete out[k];
  const {title, titleSource} = copyTitle(assessment);
  out.title = title;
  out.titleSource = titleSource;
  out.createdBy = uid;
  if (out.libraryMeta && typeof out.libraryMeta === "object") {
    out.libraryMeta = {...out.libraryMeta, createdBy: uid};
  }
  out.copiedFrom = assessment.id;
  out.copiedFromTitle = String(assessment.title || "").slice(0, TITLE_MAX);
  return out;
}

/** A copied question doc: content kept, Firestore id dropped, images rewritten. */
function buildCopiedQuestion(q, map) {
  const next = rewriteQuestion(q, map);
  delete next._id;
  delete next.id;
  return next;
}

/**
 * Who may copy. The owner only — a copy is filed in the CALLER's library,
 * and reading someone else's paper is not something this callable should
 * grant. Teachers and above, matching the rules' create gate.
 */
function authorizeCopy({assessment, uid, role}) {
  if (!uid) return {ok: false, code: "unauthenticated"};
  if (!assessment) return {ok: false, code: "not-found"};
  if (!["teacher", "admin", "superAdmin"].includes(role)) return {ok: false, code: "permission-denied"};
  if (assessment.createdBy !== uid) return {ok: false, code: "not-found"};
  return {ok: true};
}

module.exports = {
  TITLE_MAX,
  copyTitle,
  questionImageUrls,
  planBlobCopies,
  urlToken,
  mayCopyObject,
  destinationPath,
  downloadUrl,
  rewriteQuestion,
  buildCopiedAssessment,
  buildCopiedQuestion,
  authorizeCopy,
};
