/**
 * The published notes of each grade, as one small document.
 *
 * Learner Home and the subject page need the TITLE, subject, topic and term of
 * every published note in the grade: which topics have a note, what to start
 * next. The Notes hub needs a little more: its reading times, its quiz and the
 * words to search it by. The web SDK cannot ask for part of a document, so these
 * pages used to download every note in full to get them. For Grade 7 that is well over a
 * megabyte of note text (the test prints both sizes), on pages that
 * show none of it.
 *
 *   notesIndex/{grade}: {
 *     notes:     [{ id, title, subject, topic, term, grade, noteFormat,
 *                   hasContent, slideCount, reader, and for a reader note
 *                   minutes, reviseMinutes, quizIds, pictures, seedKey, words }],
 *     count:     <number>,
 *     builtFrom: <when the notes were read>,
 *     updatedAt: serverTimestamp,
 *   }
 *
 * Signed-in read, no client writes. Kept fresh two ways, like pastPapersIndex:
 *   - notesIndexOnWrite: rebuilds a grade when a write changes its list.
 *   - rebuildNotesIndexCron: hourly. The first build after deploy, and the
 *     repair if a trigger is ever dropped.
 *
 * The pages do not depend on it: with no list, or one the hourly run has
 * stopped refreshing, they read the full notes as before
 * (src/utils/notesList.js; the hub also does so for a list with no `reader`).
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {gradesToRebuild, listsByGrade} = require("./notesIndexHelpers");

const COLLECTION = "lessons";
const INDEX = "notesIndex";
const MAX_PUBLISHED = 2000;

const docsOf = (snap) => snap.docs.map((d) => ({id: d.id, data: d.data()}));

/**
 * Write one grade's list, unless a newer reading is already there. An import
 * publishes a whole grade at once, so many rebuilds of one list run together,
 * and the slowest of them must not put an older list back.
 */
async function writeList(db, grade, notes, builtFrom) {
  const ref = db.collection(INDEX).doc(grade);
  return db.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    const last = current.exists ? current.data().builtFrom : null;
    if (last && last.toMillis() > builtFrom.toMillis()) return false;
    tx.set(ref, {
      notes,
      count: notes.length,
      builtFrom,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

async function rebuildGrade(db, grade) {
  const snap = await db.collection(COLLECTION)
    .where("isPublished", "==", true)
    .where("grade", "==", grade)
    .limit(MAX_PUBLISHED)
    .get();
  await writeList(db, grade, listsByGrade(docsOf(snap)).get(grade) || [], snap.readTime);
}

async function rebuildAll(db) {
  const snap = await db.collection(COLLECTION)
    .where("isPublished", "==", true)
    .limit(MAX_PUBLISHED)
    .get();
  const lists = listsByGrade(docsOf(snap));
  // A grade whose last note was taken down still has a list to empty.
  const existing = await db.collection(INDEX).listDocuments();
  for (const ref of existing) if (!lists.has(ref.id)) lists.set(ref.id, []);
  for (const [grade, notes] of lists) await writeList(db, grade, notes, snap.readTime);
  return lists.size;
}

/** `lessons/{lessonId}` written: rebuild the lists the write changes. */
async function onLessonWritten(event) {
  try {
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    const db = getFirestore();
    for (const grade of gradesToRebuild(before, after)) await rebuildGrade(db, grade);
  } catch (err) {
    console.warn("[notesIndex] onWrite rebuild failed", (err && err.message) || err);
  }
}

async function runNotesIndexCron() {
  try {
    const n = await rebuildAll(getFirestore());
    console.log(`[notesIndex] cron rebuilt ${n} grade lists`);
  } catch (err) {
    console.error("[notesIndex] cron rebuild failed", (err && err.message) || err);
  }
}

module.exports = {
  rebuildGrade,
  rebuildAll,
  onLessonWritten,
  runNotesIndexCron,
};
