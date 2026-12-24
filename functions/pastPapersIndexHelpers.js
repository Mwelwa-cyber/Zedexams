/**
 * Pure helpers for the past-papers index (no firebase-functions / admin
 * imports, so they're unit-testable with plain `node`). The trigger +
 * cron wiring that consumes these lives in pastPapersIndex.js.
 */

// The lightweight fields that determine the published list. A write that
// leaves all of these unchanged (e.g. a views/downloads bump or an
// assets[] edit) can't affect the index, so the trigger skips its
// rebuild.
const LIGHT_FIELDS = [
  "status",
  "title",
  "grade",
  "subject",
  "year",
  "quizId",
  "quizStatus",
  "specimen",
  "examBoard",
  "paperNumber",
  "slug",
  // Source identity. These belong in the signature as well as the entry:
  // labelling a paper is exactly the kind of write that MUST rebuild the
  // index, because it is what makes the paper visible at all.
  "source",
  "isOfficial",
  "sourceConfidence",
  "session",
  // The paper's own length. The list prints it ("60 min"), so a corrected
  // time has to reach the index without waiting for the hourly cron.
  "durationMinutes",
  "printedSpec",
  // Where the paper's free questions end, when the paper says so itself.
  "freeSet",
  // The cover picture the list's computer cards show (an admin cuts it from
  // page 1 on /admin/papers), so a new picture reaches the list at once.
  "coverTop",
];

/**
 * The cover picture's address, or null. Only a Firebase Storage download URL
 * is carried: the list puts this straight into an <img>.
 */
function coverUrlOf(coverTop) {
  const url = coverTop && typeof coverTop.url === "string" ? coverTop.url : "";
  return url.startsWith("https://firebasestorage.googleapis.com/") && url.length <= 1000 ? url : null;
}

/**
 * Mirror of PAPER_SOURCES (src/config/paperSources.js) — the id set, and the
 * subset that is official.
 *
 * Duplicated rather than imported for the same reason `deriveQuizStatus` below
 * is: that module is ESM under src/ and this one is CommonJS shipped inside
 * functions/. `pastPapersIndex.test.js` asserts both lists against the real
 * registry, so a source added there and forgotten here fails the build rather
 * than quietly dropping every paper of that source out of the public index.
 */
const KNOWN_SOURCES = ["ecz", "prisca", "school_mock", "other"];
const OFFICIAL_SOURCES = ["ecz"];

/**
 * Mirror of `derivePaperQuizStatus` in src/utils/pastPaperQuizStatus.js.
 * Duplicated rather than imported because that module is ESM under src/ and
 * this one is CommonJS shipped inside functions/ — see the "one copy of the
 * rules" note in CLAUDE.md for why a synced copy would be worse than a small
 * mirror. Kept honest by pastPapersIndex.test.js, which asserts the same
 * cases the src-side test does.
 *
 * Fail-closed both ways: an unrecognised status is ignored in favour of the
 * quizId signal, and "attached" with no id reads as pending — the index feeds
 * the archive hub's "has a quiz" badge, and a badge on a paper with no quiz
 * behind it is a dead link.
 */
function deriveQuizStatus(data) {
  const quizId = typeof data.quizId === "string" && data.quizId.trim()
    ? data.quizId.trim()
    : null;
  const stated = typeof data.quizStatus === "string"
    ? data.quizStatus.trim().toLowerCase()
    : null;
  if (stated === "attached") return quizId ? "attached" : "pending";
  if (stated === "pending") return "pending";
  return quizId ? "attached" : "pending";
}

/**
 * Whether a linked quiz can actually be opened by anyone, signed in or not —
 * the `publicAccess && isPublished` arm of the `quizzes` read rule, which is
 * what the paper quiz page's first read goes through. A missing quiz is off.
 */
function quizIsOpen(quizData) {
  if (!quizData || typeof quizData !== "object") return false;
  return quizData.isPublished === true && quizData.publicAccess === true;
}

/** A count of one or more, or null. */
function countOrNull(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A whole number of minutes in the window an attempt may run for, or null. */
function minutesOrNull(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(300, Math.max(5, Math.round(n)));
}

/**
 * Project a pastPapers doc down to the lightweight shape the hub renders.
 *
 * `quizOpen` is what the rebuild read off the linked quiz: `false` means the
 * quiz exists on paper but is switched off (unpublished or not public), so the
 * list must not promise it. Such a paper is published as PENDING, exactly as
 * if no quiz were attached, and carries `quizOff: true` so the reason is
 * visible in the index. `undefined` (not looked up) leaves the derivation as
 * it was.
 *
 * `questionCount` is the linked quiz's own count. A list that cannot tell 30
 * questions of 50 from a whole paper calls a learner's free part finished.
 */
function lightEntry(id, data, {quizOpen, questionCount} = {}) {
  const derived = deriveQuizStatus(data);
  const quizOff = derived === "attached" && quizOpen === false;
  const quizStatus = quizOff ? "pending" : derived;
  const entry = {
    id,
    title: data.title || "",
    grade: data.grade != null ? String(data.grade) : null,
    subject: data.subject || null,
    year: typeof data.year === "number" ? data.year : null,
    // A pending paper never publishes an id into the index — the hub links
    // straight off this field, so carrying the draft quiz's id here would put
    // a "Take quiz" button on a paper whose quiz has no questions yet.
    quizId: quizStatus === "attached" ? data.quizId : null,
    quizStatus,
    specimen: Boolean(data.specimen),
    examBoard: data.examBoard || "ECZ",
    // The hub badges, sorts and filters on these three, so they travel with
    // the lightweight entry. `isOfficial` is re-derived from the source rather
    // than copied: a document whose stored boolean disagrees with its own
    // source must not be able to publish a mock as an official exam.
    source: data.source || null,
    isOfficial: OFFICIAL_SOURCES.includes(data.source),
    sourceConfidence: data.sourceConfidence || null,
    session: data.session || null,
  };
  if (quizOff) entry.quizOff = true;
  const count = countOrNull(questionCount);
  if (count && quizStatus === "attached") entry.questionCount = count;
  const freeTo = countOrNull(data.freeSet && data.freeSet.toQuestion);
  if (freeTo) entry.freeSet = {toQuestion: freeTo};
  // The paper's length, for the list's "60 min". Only the two rungs that come
  // from THIS paper travel: the official length is a table the browser holds.
  const recorded = minutesOrNull(data.durationMinutes ?? data.durationMin);
  if (recorded) entry.durationMinutes = recorded;
  const printed = minutesOrNull(data.printedSpec && data.printedSpec.durationMinutes);
  if (printed) entry.printedSpec = {durationMinutes: printed};
  // paperNumber is optional — omit when absent rather than writing null
  // noise (the hub treats missing the same as null).
  if (data.paperNumber != null) entry.paperNumber = data.paperNumber;
  // slug (SEO/shareable identity, derived on write by the normalizer) — carry
  // it to the archive when present; older docs without one simply omit it.
  if (data.slug) entry.slug = data.slug;
  const coverUrl = coverUrlOf(data.coverTop);
  if (coverUrl) entry.coverUrl = coverUrl;
  return entry;
}

/**
 * paperId → what the list needs from its attached quiz: `quizOpen`, and
 * `questionCount` (null when the quiz does not state one). Papers with no quiz
 * are absent. Takes the Firestore handle so it tests against a fake; a failed
 * read throws.
 */
async function readQuizFacts(db, paperDocs) {
  const wanted = [];
  for (const d of paperDocs) {
    const data = d.data();
    if (deriveQuizStatus(data) !== "attached") continue;
    wanted.push({paperId: d.id, quizId: String(data.quizId).trim()});
  }
  const facts = new Map();
  const CHUNK = 100;
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const slice = wanted.slice(i, i + CHUNK);
    const snaps = await db.getAll(
        ...slice.map((w) => db.collection("quizzes").doc(w.quizId)));
    snaps.forEach((s, k) => {
      const quiz = s.exists ? s.data() : null;
      facts.set(slice[k].paperId, {
        quizOpen: quizIsOpen(quiz),
        questionCount: countOrNull(quiz && quiz.questionCount),
      });
    });
  }
  return facts;
}

/**
 * A stable signature of just the index-relevant fields. Two docs with
 * the same signature produce the same index entry, so the trigger can
 * skip a rebuild when before/after signatures match.
 */
function lightSignature(data) {
  if (!data) return "∅";
  return LIGHT_FIELDS.map((k) => JSON.stringify(data[k] ?? null)).join("|");
}

module.exports = {
  LIGHT_FIELDS,
  KNOWN_SOURCES,
  OFFICIAL_SOURCES,
  coverUrlOf,
  deriveQuizStatus,
  quizIsOpen,
  readQuizFacts,
  lightEntry,
  lightSignature,
};
