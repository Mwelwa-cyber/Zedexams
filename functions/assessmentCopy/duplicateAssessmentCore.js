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

/** Every image URL on the paper doc that belongs to the paper (not the school logo). */
function assessmentImageUrls(a) {
  const out = [];
  if (a && Array.isArray(a.passages)) {
    for (const p of a.passages) if (p && p.imageUrl) out.push(p.imageUrl);
  }
  return out;
}

/**
 * The Storage objects to copy, de-duplicated. Each entry is
 * { url, path } for a URL that resolves into OUR bucket. External URLs and
 * data: URIs are not Storage objects and are left untouched.
 */
function planBlobCopies(assessment, questions, bucketName) {
  const byUrl = new Map();
  const urls = [...assessmentImageUrls(assessment)];
  for (const q of questions || []) urls.push(...questionImageUrls(q));
  for (const url of urls) {
    if (byUrl.has(url)) continue;
    const path = parseStoragePathFromUrl(url, bucketName);
    if (path) byUrl.set(url, path);
  }
  return [...byUrl.entries()].map(([url, path]) => ({url, path}));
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
  if (Array.isArray(out.passages)) {
    out.passages = out.passages.map((p) => (p && p.imageUrl ? {...p, imageUrl: swap(p.imageUrl, map)} : p));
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
  assessmentImageUrls,
  planBlobCopies,
  destinationPath,
  downloadUrl,
  rewriteQuestion,
  buildCopiedAssessment,
  buildCopiedQuestion,
  authorizeCopy,
};
