/**
 * functions/dailyQuiz/boundedReadCore.js
 *
 * Read a lot of Firestore a little at a time, keeping only what is needed.
 *
 * Building a Daily Quiz looks at every approved bank row and every published
 * past paper of the grade, but keeps about six short fields of each. Read all
 * at once, the memory it needs is the size of the whole library, so it grows
 * with every paper added until the job is killed (268 MiB of 256, 2026-12-29).
 * Read in batches it is the size of one batch, however large the library gets.
 *
 * No firebase-admin import: the plain-node test loads this under root deps.
 */

/** Bank rows read per page. */
const BANK_PAGE_SIZE = 300;

/** Past papers whose questions are held at the same time. */
const PAPERS_AT_ONCE = 8;

/**
 * Every document of `query`, one page at a time, in document-id order (the
 * order Firestore already gives a query with only equality filters).
 *
 * `visit` is called once per document and must not keep the snapshot: keep the
 * fields you need. The next page is asked for only after this one is visited.
 */
async function forEachDoc(query, visit, pageSize = BANK_PAGE_SIZE) {
  let after = null;
  for (;;) {
    const page = after ? query.startAfter(after) : query;
    const {docs} = await page.limit(pageSize).get();
    docs.forEach(visit);
    if (docs.length < pageSize) return;
    after = docs[docs.length - 1];
  }
}

/** `Promise.all(items.map(work))`, but only `size` of them in flight at once. */
async function mapInBatches(items, work, size = PAPERS_AT_ONCE) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...await Promise.all(items.slice(i, i + size).map(work)));
  }
  return out;
}

module.exports = {BANK_PAGE_SIZE, PAPERS_AT_ONCE, forEachDoc, mapInBatches};
