/**
 * Fetch question/passage diagram bytes for embedding into an export, with:
 *   - deduplication (one fetch per distinct URL, however many questions use it)
 *   - bounded concurrency (never open more than N sockets at once — a
 *     diagram-heavy paper must not exhaust memory/sockets: Phase 6)
 *   - a per-image timeout + size cap (a slow/huge asset degrades to a
 *     placeholder rather than hanging or OOM-ing the whole export)
 *   - admin reads for our own bucket (no token/CORS dependence); every other
 *     address goes through safeImageFetch's allow-list.
 *
 * Returns { url -> { buffer } } for the assets that loaded; a URL absent from
 * the map renders as the visible "[Figure could not be loaded]" placeholder.
 */

const {fetchTrustedImage} = require("../safeImageFetch");

const MAX_CONCURRENCY = 4;
const PER_IMAGE_TIMEOUT_MS = 8000;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB hard cap per image

/** Parse a firebasestorage download URL into { bucket, path }, or null. */
function parseFirebaseStorageUrl(url) {
  try {
    const u = new URL(url);
    if (!/firebasestorage\.googleapis\.com$/.test(u.hostname) &&
        !/\.firebasestorage\.app$/.test(u.hostname)) {
      // storage.googleapis.com/{bucket}/{path} form
      if (u.hostname === "storage.googleapis.com") {
        const parts = u.pathname.replace(/^\//, "").split("/");
        const bucket = parts.shift();
        const path = decodeURIComponent(parts.join("/"));
        return bucket && path ? {bucket, path} : null;
      }
      return null;
    }
    // /v0/b/{bucket}/o/{encodedPath}
    const m = u.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)$/);
    if (!m) return null;
    return {bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2])};
  } catch {
    return null;
  }
}

/** Our own bucket, under any name it is addressed by. */
const OWN_BUCKETS = ["examsprepzambia.firebasestorage.app", "examsprepzambia.appspot.com"];

function isOwnBucket(name, storage) {
  if (OWN_BUCKETS.includes(name)) return true;
  try { return storage.bucket().name === name; } catch { return false; }
}

/** Read one image → Buffer, or null on any failure (never throws). */
async function fetchOne(url, storage) {
  try {
    const gs = parseFirebaseStorageUrl(url);
    if (gs && storage && isOwnBucket(gs.bucket, storage)) {
      const file = storage.bucket(gs.bucket).file(gs.path);
      // Size first: download() holds the whole object before returning.
      const [meta] = await file.getMetadata();
      if (Number(meta && meta.size) > MAX_IMAGE_BYTES) return null;
      const [buf] = await file.download();
      if (buf && buf.length && buf.length <= MAX_IMAGE_BYTES) return buf;
      return null;
    }
    // Anything else goes through the one guarded fetcher: https on a Storage
    // host only, no redirects, a time limit and a cap on the bytes read. The
    // address comes from the teacher's own question, so it is never fetched raw.
    const got = await fetchTrustedImage(url, {timeoutMs: PER_IMAGE_TIMEOUT_MS, maxBytes: MAX_IMAGE_BYTES});
    return got ? got.buffer : null;
  } catch {
    return null;
  }
}

/**
 * Fetch all distinct image URLs with bounded concurrency.
 * @param {string[]} urls
 * @param {object} storage firebase-admin Storage, i.e. getStorage() (optional; used for bucket reads)
 * @returns {Promise<Object<string,{buffer:Buffer}>>}
 */
async function fetchImages(urls, storage) {
  const distinct = [...new Set((urls || []).filter(Boolean))];
  const out = {};
  let cursor = 0;
  async function worker() {
    while (cursor < distinct.length) {
      const idx = cursor;
      cursor += 1;
      const url = distinct[idx];
      const buf = await fetchOne(url, storage);
      if (buf) out[url] = {buffer: buf};
    }
  }
  const workers = Array.from({length: Math.min(MAX_CONCURRENCY, distinct.length)}, () => worker());
  await Promise.all(workers);
  return out;
}

module.exports = {fetchImages, parseFirebaseStorageUrl, MAX_CONCURRENCY, MAX_IMAGE_BYTES};
