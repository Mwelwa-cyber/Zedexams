/**
 * What the question bank boxes share (tidy.js, topics.js, answers.js): checking what
 * the page sent, reading rows, saving a group together, and undoing one press.
 * No Firebase here: the callers pass it in, so plain-node tests drive both.
 */

const {TIDY_FIELDS, undoUpdate} = require("./tidyCore");

const LIMITS = Object.freeze({idsPerCall: 1500, idsPerGroup: 200, undoPerCall: 400, page: 1000, atOnce: 20});

class BadRequest extends Error {}

const idsOf = (list, max, min = 2) => {
  const ids = Array.isArray(list) ? [...new Set(list)] : [];
  if (ids.length < min || ids.length > max || ids.some((id) => typeof id !== "string" || !/^[^/]{1,128}$/.test(id))) {
    throw new BadRequest("Send the ids of the questions that go together.");
  }
  return ids;
};

const runOf = (run) => {
  if (typeof run !== "string" || !/^[\w-]{8,64}$/.test(run)) throw new BadRequest("This clean-up has no name.");
  return run;
};

const toRow = (snap) => ({...snap.data(), id: snap.id});

async function readAll(query, documentId, fields = TIDY_FIELDS) {
  const rows = [];
  let after = null;
  for (;;) {
    let q = query.select(...fields).orderBy(documentId);
    if (after) q = q.startAfter(after);
    const snap = await q.limit(LIMITS.page).get();
    rows.push(...snap.docs.map(toRow));
    if (snap.docs.length < LIMITS.page) return rows;
    after = snap.docs[snap.docs.length - 1].id;
  }
}

/** Work one group out and write it, together or not at all. Returns how many rows `counts` is true for. */
function settleGroup({db, bank, ids, writesFor, counts}) {
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...ids.map((id) => bank.doc(id)), {fieldMask: [...TIDY_FIELDS]});
    const writes = writesFor(snaps.filter((s) => s.exists).map(toRow)) || [];
    for (const {id, update} of writes) tx.update(bank.doc(id), update);
    return writes.filter((w) => counts(w.update)).length;
  });
}

async function eachOf(items, work) {
  const results = [];
  for (let i = 0; i < items.length; i += LIMITS.atOnce) {
    results.push(...await Promise.allSettled(items.slice(i, i + LIMITS.atOnce).map(work)));
  }
  return results;
}

/**
 * The last press, remembered beside the checker's own state (agentControl/qix),
 * so Undo is still there tomorrow. `field` is 'tidy', 'topics' or 'shared'.
 */
async function remember({db, field, run, uid, done, serverTimestamp, increment}) {
  const ref = db.doc("agentControl/qix");
  const last = ((await ref.get()).data() || {})[field] || {};
  await ref.set({[field]: {
    run, by: uid, at: serverTimestamp(), count: last.run === run ? increment(done) : done,
  }}, {merge: true});
}

/** Puts back what one press did, a part at a time. The page calls again until `done`. */
async function undo({db, bank, field, run, serverTimestamp, deleteField}) {
  const snap = await bank.where("tidy.run", "==", run).select("tidy").limit(LIMITS.undoPerCall).get();
  const results = await eachOf(snap.docs, ({id}) => db.runTransaction(async (tx) => {
    const [now] = await tx.getAll(bank.doc(id), {fieldMask: [...TIDY_FIELDS]});
    const back = now.exists && undoUpdate(toRow(now), run, {serverTimestamp, deleteField});
    // Dealt with since: it stays as it is, and only the mark goes.
    if (now.exists) tx.update(bank.doc(id), back || {tidy: deleteField()});
    return back ? 1 : 0;
  }));
  if (results.some((r) => r.status === "rejected")) throw new Error("some questions could not be put back");
  const done = snap.docs.length < LIMITS.undoPerCall;
  if (done) await db.doc("agentControl/qix").set({[field]: deleteField()}, {merge: true});
  return {back: results.reduce((n, r) => n + r.value, 0), done};
}

module.exports = {LIMITS, BadRequest, idsOf, runOf, toRow, readAll, eachOf, settleGroup, remember, undo};
