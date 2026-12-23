/**
 * Question-bank rows own their pictures — the pure half.
 *
 * THE BUG THIS FIXES. A question saved to the bank kept the image URL of the
 * paper question it came from. The storage-cleanup triggers
 * (storageCleanup/onQuestionChange.js) delete a deleted or edited question's
 * blobs, sparing only those a SIBLING in the same paper still shows — they
 * never look at the bank. So deleting the source question deleted the bank
 * row's picture, for a Master Bank row in every teacher's search. The author
 * deleting their account did the same (onUserDeleted sweeps
 * assessment-images/{uid}/). And a bank question inserted into a second paper
 * carried the same URL, so deleting it THERE took the picture from the bank
 * and from the first paper too.
 *
 * THE RULE. Every picture a bank row shows lives under
 * `question-bank-images/{bankId}/`, copied there by a trigger when the row is
 * written. Nothing deletes that prefix on the request path: the paper and quiz
 * cleanup triggers skip it (isBankOwnedPath), it is not user-keyed, and a
 * deleted bank row leaves its files behind for the orphan audit — because a
 * paper question inserted from the bank still shows them.
 *
 * Pure: no Firebase, runs under plain node.
 */

const {parseStoragePathFromUrl} = require("../storageCleanup/helpers");

const BANK_IMAGE_PREFIX = "question-bank-images/";

function isBankOwnedPath(path) {
  return typeof path === "string" && path.startsWith(BANK_IMAGE_PREFIX);
}

function parseData(json) {
  if (typeof json !== "string" || !json) return null;
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Where a paper or quiz question stores pictures of its OWN: uploads, and the
 * figure crops and tick pages cut from a past paper. Everything else a question
 * shows is borrowed — a bank question's picture (question-bank-images/), a
 * Picture Bank tile (picture-bank/), a saved visual (visual-studio/) — and
 * other papers show it too.
 */
const QUESTION_OWNED_PATH = /^(?:(?:assessment-images|quiz-images)\/[^/]+\/|papers\/[^/]+\/[^/]+\/(?:figures|tick-pages)\/)./;

/**
 * The paths a paper/quiz question's cleanup trigger may consider deleting.
 * An allowlist, so a new shared folder is safe by default. The trigger then
 * checks who owns each one (storageCleanup/questionImageOwnership.js).
 */
function deletablePaths(paths) {
  return (paths || []).filter((p) => typeof p === "string" && QUESTION_OWNED_PATH.test(p));
}

/** Every image URL a stored question object shows (same fields as the cleanup collector). */
function questionImageUrls(q) {
  const out = [];
  if (!q || typeof q !== "object") return out;
  if (q.imageUrl) out.push(q.imageUrl);
  if (Array.isArray(q.images)) for (const img of q.images) if (img && img.url) out.push(img.url);
  if (Array.isArray(q.optionMedia)) for (const m of q.optionMedia) if (m && m.imageUrl) out.push(m.imageUrl);
  if (q.passage && typeof q.passage === "object" && q.passage.imageUrl) out.push(q.passage.imageUrl);
  return out;
}

/**
 * The pictures a bank row still needs to take ownership of: URLs into OUR
 * bucket whose path is not already bank-owned, each once. Whether the row's
 * owner may have each one copied is decided at the copy (mayCopyObject).
 */
function planBankImageCopies(row, bucketName) {
  const q = parseData(row && row.data);
  const seen = new Map();
  for (const url of questionImageUrls(q)) {
    if (seen.has(url)) continue;
    const path = parseStoragePathFromUrl(url, bucketName);
    if (path && !isBankOwnedPath(path)) seen.set(url, path);
  }
  return [...seen.entries()].map(([url, path]) => ({url, path}));
}

/**
 * Where an attempt copies a picture. The ATTEMPT id is in the path because
 * Firestore may deliver one write to the trigger more than once: two runs
 * writing the same path would each believe it owned the file, and the run
 * that lost the race would delete the picture the winner had just pointed
 * the row at.
 */
function destinationPath(bankId, attemptId, index, srcPath) {
  const base = String(srcPath).split("/").pop() || "image";
  const safe = base.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "image";
  return `${BANK_IMAGE_PREFIX}${bankId}/${attemptId}/${index}-${safe}`;
}

/** Is this path inside THIS row's own folder? */
function isOwnedByRow(path, bankId) {
  return Boolean(bankId) && typeof path === "string" && path.startsWith(`${BANK_IMAGE_PREFIX}${bankId}/`);
}

function swap(url, map) {
  return url && map.has(url) ? map.get(url) : url;
}

/**
 * The row's `data` with each mapped URL swapped for its bank-owned copy.
 * Returns the ORIGINAL string when nothing it holds is in the map, so a
 * caller can tell "nothing to write" by identity.
 */
function rewriteBankData(json, map) {
  const q = parseData(json);
  if (!q || !map || map.size === 0) return json;
  let changed = false;
  const take = (u) => {
    const n = swap(u, map);
    if (n !== u) changed = true;
    return n;
  };
  if (q.imageUrl) q.imageUrl = take(q.imageUrl);
  if (Array.isArray(q.images)) q.images = q.images.map((img) => (img && img.url ? {...img, url: take(img.url)} : img));
  if (Array.isArray(q.optionMedia)) {
    q.optionMedia = q.optionMedia.map((m) => (m && m.imageUrl ? {...m, imageUrl: take(m.imageUrl)} : m));
  }
  if (q.passage && typeof q.passage === "object" && q.passage.imageUrl) {
    q.passage = {...q.passage, imageUrl: take(q.passage.imageUrl)};
  }
  return changed ? JSON.stringify(q) : json;
}

const OWNERSHIP_FIELDS = new Set(["data", "imagesOwnedAt", "updatedAt"]);
const STORAGE_URL = /https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^"\s]+|https:\/\/storage\.googleapis\.com\/[^"\s]+|gs:\/\/[^"\s]+/g;

function stableJson(v) {
  return JSON.stringify(v, (k, val) => {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return Object.keys(val).sort().reduce((o, key) => {
        o[key] = val[key];
        return o;
      }, {});
    }
    return val;
  });
}

/**
 * Was this write ONLY the ownership trigger moving pictures? The review agent
 * (Qix) re-reviews any write to a still-pending row, so without this a bank
 * question with a picture would be reviewed — and billed — twice.
 *
 * The `imagesOwnedAt` stamp alone proves nothing: an owner may write any key
 * on their own row, so a teacher could stamp an edit of their own and slip a
 * new picture past review. So it is the CHANGE that must match what the
 * trigger does, position by position: every picture that changed went from a
 * path the row did not own to a path inside `question-bank-images/{bankId}/`
 * — a folder only the server can write — and nothing outside
 * {data, imagesOwnedAt, updatedAt} and those URLs changed at all. Anything it
 * cannot prove returns false: a second review costs money, a skipped one
 * would leave a real edit unchecked.
 */
function isImageOwnershipRewrite(before, after, bankId) {
  if (!before || !after || !bankId) return false;
  const stamp = (d) => stableJson(d.imagesOwnedAt === undefined ? null : d.imagesOwnedAt);
  if (after.imagesOwnedAt == null || stamp(before) === stamp(after)) return false;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    if (OWNERSHIP_FIELDS.has(k)) continue;
    if (stableJson(before[k]) !== stableJson(after[k])) return false;
  }
  const strip = (s) => String(s || "").replace(STORAGE_URL, "<img>");
  if (strip(before.data) !== strip(after.data)) return false;
  const was = questionImageUrls(parseData(before.data));
  const now = questionImageUrls(parseData(after.data));
  if (was.length !== now.length) return false;
  let moved = 0;
  for (let i = 0; i < was.length; i++) {
    if (was[i] === now[i]) continue;
    const from = parseStoragePathFromUrl(was[i], null);
    const to = parseStoragePathFromUrl(now[i], null);
    if (!from || isBankOwnedPath(from) || !isOwnedByRow(to, bankId)) return false;
    moved++;
  }
  return moved > 0;
}

module.exports = {
  BANK_IMAGE_PREFIX,
  isBankOwnedPath,
  deletablePaths,
  questionImageUrls,
  planBankImageCopies,
  destinationPath,
  rewriteBankData,
  isImageOwnershipRewrite,
  isOwnedByRow,
};
