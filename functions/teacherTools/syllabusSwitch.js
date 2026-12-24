/**
 * What activateSyllabusVersion and rollbackSyllabusVersion must both take with
 * them when the active-version pointer moves. Pure apart from the injected `db`.
 */

const COPY_BATCH = 400;

const millis = (at) => (at && typeof at.toMillis === "function" ? at.toMillis() : 0);

/**
 * Copy the corrections an admin made on Syllabus topics to the syllabus about
 * to come into use. They correct the built-in syllabus rows, which are the same
 * whichever version is active, so leaving them behind brought every deleted row
 * and mistake back. Run it BEFORE the pointer moves.
 *
 * The newer record wins, and nothing is ever deleted: a version left before
 * this existed may hold corrections the present one never had.
 */
async function carryOverrides(db, from, to) {
  if (!from || !to || from === to) return 0;
  const col = (version) => db.collection("cbcKnowledgeBase").doc(version).collection("syllabusOverrides");
  const [source, target] = await Promise.all([col(from).get(), col(to).get()]);
  const already = new Map(target.docs.map((d) => [d.id, millis((d.data() || {}).updatedAt)]));
  const wanted = source.docs.filter((d) =>
    !already.has(d.id) || millis((d.data() || {}).updatedAt) > already.get(d.id));
  for (let i = 0; i < wanted.length; i += COPY_BATCH) {
    const batch = db.batch();
    for (const d of wanted.slice(i, i + COPY_BATCH)) batch.set(col(to).doc(d.id), d.data());
    await batch.commit();
  }
  return wanted.length;
}

/**
 * Whether the AI tools read the Teaching books belongs to the syllabus in use,
 * so it is kept beside `previousVersion` and swapped back with it. A pointer
 * written before it was kept says nothing: books were always on by then.
 */
function booksAfterActivate(meta = {}) {
  return {usePrivateCurriculum: false, previousUsePrivateCurriculum: (meta || {}).usePrivateCurriculum !== false};
}
function booksAfterRollback(meta = {}) {
  const m = meta || {};
  return {
    usePrivateCurriculum: m.previousUsePrivateCurriculum !== false,
    previousUsePrivateCurriculum: m.usePrivateCurriculum !== false,
  };
}

module.exports = {carryOverrides, booksAfterActivate, booksAfterRollback};
