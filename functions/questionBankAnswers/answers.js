/**
 * questionBankAnswers (body): the "Answers" box and every "Change the answer"
 * button on /admin/question-review. Admins only.
 *
 *   {action: 'plan'}                       what is there to check, what it can cost at most,
 *                                          and what earlier checks found. No AI, writes nothing.
 *   {action: 'check', groups, correct}     Claude works out up to 8 questions. Writes only
 *                                          `answerCheck` on them. With `correct` (the name of
 *                                          this run) it also corrects an answer when both
 *                                          readers surely chose the same other one.
 *   {action: 'change', run, id, version, choice|written, guide, byClaude}
 *                                          a person's answer, for the question and its copies
 *   {action: 'changed'}                    the last changes, newest first
 *   {action: 'undo', run}                  takes one change back
 *   {action: 'undoAll', batch}             takes back what is left of an automatic run,
 *                                          so many at a time; `more` says there is more
 *
 * An answer changes only after an admin's press: one press for one answer, or
 * one press for a run that may correct. An answer a person chose is never
 * changed by a run. A quiz or paper holds its own copy of a question and is not changed.
 * Rules: answerCore.js.
 */

const core = require("./answerCore");
const {WAITING} = require("../questionBankTidy/tidyCore");
const {notHidden} = require("../questionBankTidy/specialPapers");
const {createHash} = require("node:crypto");
const {BadRequest, idsOf, runOf, toRow, readAll, eachOf} = require("../questionBankTidy/bankRows");

const LIMITS = Object.freeze({groupsPerCall: 8, idsPerGroup: 200, sameWords: 500, copies: 200, changedRows: 1000, changes: 500, undoAtOnce: 100, guideChars: 4000, writtenChars: 500});

const ROW_FIELDS = Object.freeze([
  "ownerId", "data", "grade", "subject", "source", "reviewStatus", "masterEligible", "version", "fingerprint",
  "answerCheck", "answerLog", "answerRun", "answerBatch", "answerChangedAt",
  "duplicateOf", "reviewNotes",
]);

const isShared = (row) => row.masterEligible === true;
const isWaiting = (row) => WAITING.includes(row.reviewStatus);
/** Another teacher's own question is theirs: a change to a copy of it leaves it alone. */
const goesWith = (row, owner) => isShared(row) || isWaiting(row) || row.reviewStatus === "merged" ||
  (row.ownerId === owner && row.reviewStatus !== "rejected");

/* ------------------------------ the plan ------------------------------ */

/** The one to show for a group: a shared one first, because teachers use it now. */
const showing = (members) => members.find((m) => isShared(m.row)) || members[0];

function finding(members) {
  const open = members.filter((m) => m.stand === "differs" || m.stand === "none");
  if (!open.length) return null;
  const shown = showing(open);
  const check = shown.row.answerCheck;
  const choice = check.answer ? core.choiceKeys(shown.question).indexOf(check.answer) : -1;
  return {
    id: shown.row.id, used: members.some((m) => isShared(m.row)), copies: members.length,
    state: shown.stand, choice: choice < 0 ? null : choice, right: Number(check.right) || 0,
    working: check.working || "", explanation: check.explanation || "", yours: check.model === "person",
  };
}

/**
 * @returns {{questions: {ids: string[], used: boolean, mostUsd: number}[], found: object[],
 *   checked: number, leftOut: object, budget: {leftUsd: number}|null}}
 *   questions: what has not been checked. leftOut: rows Claude is not asked about, by reason.
 */
async function plan({bank, documentId, getBudget}) {
  const [waiting, shared] = await Promise.all([
    readAll(bank.where("reviewStatus", "in", [...WAITING]), documentId, ROW_FIELDS),
    readAll(bank.where("masterEligible", "==", true), documentId, ROW_FIELDS),
  ]);
  const rows = notHidden([...new Map([...shared, ...waiting].map((r) => [r.id, r])).values()]);

  const leftOut = {picture: 0, unknown: 0, written: 0, broken: 0, missing: 0};
  const groups = new Map();
  for (const row of rows) {
    const question = core.parse(row.data);
    const key = core.askKey(row);
    const why = core.whyNot(question, row.source) || (key ? null : "broken");
    if (why) {
      // Decided by a person already: there is nothing left to look at.
      if (!core.isSettled(row)) leftOut[why] += 1;
      continue;
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({row, question, stand: core.standing(row, key, question)});
  }

  const out = {questions: [], found: [], checked: 0, leftOut};
  for (const members of groups.values()) {
    if (members.every((m) => m.stand === "settled")) continue;
    const decided = members.find((m) => m.stand === "settled");
    const known = decided || members.find((m) => m.stand);
    if (!known) {
      out.questions.push({
        ids: members.slice(0, LIMITS.idsPerGroup).map((m) => m.row.id), used: members.some((m) => isShared(m.row)),
        mostUsd: core.mostUsd(showing(members).question),
      });
      continue;
    }
    out.checked += 1;
    // A copy that came in later: the answer a person chose, or else Claude's, holds for it too.
    const check = decided ? core.decidedCheck(decided.question, core.askKey(decided.row)) : {...known.row.answerCheck, settled: null};
    const all = members.map((m) => {
      if (m.stand === "settled" || (m.stand && !decided)) return m;
      const row = {...m.row, answerCheck: check};
      return {...m, row, stand: core.standing(row, check.key, m.question)};
    });
    if (all.some((m) => m.stand === "missing")) leftOut.missing += 1;
    const found = finding(all);
    if (found) out.found.push(found);
  }
  // The ones teachers use now come first, then the ones with a clear other answer.
  const order = (f) => (f.used ? 0 : 2) + (f.state === "differs" ? 0 : 1);
  out.found.sort((a, b) => order(a) - order(b) || (a.id < b.id ? -1 : 1));

  const budget = await getBudget().catch(() => null);
  const left = budget && budget.enabled ? Number(budget.budgetUsd) - Number(budget.monthCostUsd) : NaN;
  return {...out, atOnce: LIMITS.groupsPerCall, budget: Number.isFinite(left) ? {leftUsd: Math.max(0, left)} : null};
}

/* ------------------------------ the check ------------------------------ */

/**
 * Work out one question. The first reader is the cheap one. Where it chooses the
 * marked answer that settles it, since it was not told which one is marked. If
 * not, the stronger reader works it out as well, also untold, and its answer counts.
 * `both`: the two surely chose the same one.
 */
async function solve({row, question, key, askClaude, now}) {
  const ask = core.buildAsk({question, grade: row.grade, subject: row.subject, pictures: core.picturesOf(question)});
  const read = async ({model}) => core.readReply(await askClaude({...ask, ...(model ? {model} : {})}), question);
  const first = await read(core.READERS.first);
  if (core.agrees(question, first)) return {both: false, answerCheck: core.checkOf({key, question, reply: first, model: "first", at: now()})};
  const second = await read(core.READERS.second);
  if (!second) throw new Error("the reply could not be read");
  return {both: core.bothSay(question, first, second), answerCheck: core.checkOf({key, question, reply: second, model: "second", at: now()})};
}

/** A name for one correction in a run: the same however often it is tried. */
const runIn = (batch, id) => `${batch.slice(0, 40)}-${createHash("sha256").update(id).digest("hex").slice(0, 20)}`;

/**
 * Claude's own correction of a question and its copies.
 * @returns {Promise<object[]>} the rows that changed; none when a person has to look
 */
async function correct({db, bank, uid, batch, row, ids, answerCheck, serverTimestamp, now}) {
  const all = [...new Set([...ids, ...(await sameQuestion(bank, row)).slice(0, LIMITS.copies).map((r) => r.id)])];
  const at = now();
  return db.runTransaction(async (tx) => {
    const rows = (await tx.getAll(...all.map((id) => bank.doc(id)), {fieldMask: [...ROW_FIELDS]})).filter((s) => s.exists).map(toRow)
      .filter((r) => core.askKey(r) === answerCheck.key);
    // Someone chose this answer, for this question or a copy of it: theirs stands.
    if (core.decidedByPerson(rows)) return [];
    const wrong = rows.filter((r) => goesWith(r, row.ownerId) && core.standing({...r, answerCheck}, answerCheck.key, core.parse(r.data)) === "differs" && core.markedOf(core.parse(r.data)) !== null);
    const next = wrong.map((r) => core.correctionOf(r, answerCheck));
    if (!wrong.length || next.includes(null)) return [];
    const run = runIn(batch, row.id);
    const writes = wrong.map((r, i) => ({r, write: core.changeWrite(r, next[i], {run, uid, byClaude: true, at, serverTimestamp, batch, check: answerCheck})}));
    if (writes.some((w) => !w.write)) return [];
    for (const {r, write} of writes) tx.update(bank.doc(r.id), write);
    return writes.map(({r, write}) => shownRow(r, write));
  });
}

/**
 * @returns {{done: number, corrected: number, findings: number, noPicture: number, failed: number,
 *   stopped: string|null, rows: object[]}} rows: every row whose answer was corrected
 */
async function check(deps) {
  const {db, bank, data, askClaude, canOpen, now} = deps;
  const batch = data.correct == null ? null : runOf(data.correct);
  const groups = Array.isArray(data.groups) ? data.groups.map((g) => idsOf(g, LIMITS.idsPerGroup, 1)) : [];
  if (!groups.length || groups.length > LIMITS.groupsPerCall) throw new BadRequest(`Send 1 to ${LIMITS.groupsPerCall} questions.`);
  const out = {done: 0, corrected: 0, findings: 0, noPicture: 0, failed: 0, stopped: null, rows: []};
  await Promise.all(groups.map(async (ids) => {
    try {
      const snaps = await db.getAll(...ids.map((id) => bank.doc(id)), {fieldMask: [...ROW_FIELDS]});
      const rows = snaps.filter((s) => s.exists).map(toRow);
      const row = rows.find(isShared) || rows[0];
      const question = row && core.parse(row.data);
      const key = row && core.askKey(row);
      // Changed since the page looked: the next look says what it is now.
      if (!key || core.whyNot(question, row.source)) return;
      const same = rows.filter((r) => core.askKey(r) === key);
      if (same.some((r) => core.standing(r, key, core.parse(r.data)))) return;
      // Before paying: a picture that does not open says nothing about the answer.
      const open = await Promise.all(core.picturesOf(question).map(({url}) => canOpen(url)));
      if (open.includes(false)) {
        out.noPicture += 1;
        return;
      }
      const {both, answerCheck} = await solve({row, question, key, askClaude, now});
      const saved = await eachOf(same, (r) => db.runTransaction(async (tx) => {
        const [snap] = await tx.getAll(bank.doc(r.id), {fieldMask: ["data"]});
        // `updatedAt` stays: nothing a teacher reads has changed.
        if (snap.exists && snap.data().data === r.data) tx.update(bank.doc(r.id), {answerCheck});
      }));
      if (saved.every((s) => s.status === "rejected")) throw saved[0].reason;
      out.done += 1;
      // If this fails, the check is kept and a person is shown the question.
      const fixed = batch && both ? await correct({...deps, batch, row, ids: same.map((r) => r.id), answerCheck}).catch((err) => {
        console.warn("[question bank answers] an answer was not corrected", err && err.message);
        return [];
      }) : [];
      if (fixed.length) out.corrected += 1;
      out.rows.push(...fixed);
      const left = same.filter((r) => !fixed.some((f) => f.id === r.id));
      if (left.some((r) => ["differs", "none"].includes(core.standing({...r, answerCheck}, key, core.parse(r.data))))) out.findings += 1;
    } catch (err) {
      out.failed += 1;
      if (err && err.code === "resource-exhausted") out.stopped = "budget";
      if (out.failed === 1) console.warn("[question bank answers] a question was not checked", err && err.message);
    }
  }));
  if (!out.stopped && out.failed === groups.length) out.stopped = "ai_down";
  return out;
}

/* ------------------------------ the change ------------------------------ */

/** What the page needs to show the row as it is now. */
const shownRow = (row, write) => ({
  id: row.id, data: write.data, version: write.version,
  settled: Boolean(write.answerCheck && write.answerCheck.settled), fixed: Boolean(write.answerCheck && write.answerCheck.fixed),
});

/** The other rows that hold the same question, whatever answer they mark and whoever has them. */
async function sameQuestion(bank, row) {
  const key = core.askKey(row);
  if (!key || !row.fingerprint) return [];
  const snap = await bank.where("fingerprint", "==", row.fingerprint).select(...ROW_FIELDS).limit(LIMITS.sameWords).get();
  return snap.docs.map(toRow).filter((r) => r.id !== row.id && core.askKey(r) === key);
}

async function change({db, bank, uid, data, run, serverTimestamp, now}) {
  const [id] = idsOf([data.id], 1, 1);
  const snap = await bank.doc(id).get();
  if (!snap.exists) throw new BadRequest("This question is no longer in the bank.");
  const row = toRow(snap);
  const question = core.parse(row.data);
  const stale = "This question has changed since the page was opened. Load it again.";
  if (!question || core.versionOf(row) !== Number(data.version)) throw new BadRequest(stale);

  const next = {};
  if (typeof data.written === "string") {
    next.written = data.written.trim().slice(0, LIMITS.writtenChars);
    if (!next.written) throw new BadRequest("Write the answer first.");
  } else {
    next.choice = Number.isInteger(data.choice) ? core.choiceKeys(question)[data.choice] : null;
    if (!next.choice) throw new BadRequest("Choose the right answer first.");
  }
  if (typeof data.guide === "string") next.guide = data.guide.slice(0, LIMITS.guideChars);
  if (!core.withAnswer(question, next)) throw new BadRequest("The answer of this kind of question cannot be changed here.");

  const copies = (await sameQuestion(bank, row)).filter((r) => goesWith(r, row.ownerId)).slice(0, LIMITS.copies);
  const ids = [id, ...copies.map((r) => r.id)];
  const at = now();
  const rows = await db.runTransaction(async (tx) => {
    const now_ = (await tx.getAll(...ids.map((x) => bank.doc(x)), {fieldMask: [...ROW_FIELDS]})).filter((s) => s.exists).map(toRow);
    const main = now_.find((r) => r.id === id);
    if (!main || core.versionOf(main) !== Number(data.version)) throw new BadRequest(stale);
    const key = core.askKey(main);
    const writes = now_.filter((r) => r === main || (key && core.askKey(r) === key))
      .map((r) => ({r, write: core.changeWrite(r, next, {run, uid, byClaude: data.byClaude, at, serverTimestamp})})).filter((w) => w.write);
    for (const {r, write} of writes) tx.update(bank.doc(r.id), write);
    return writes.map(({r, write}) => shownRow(r, write));
  });
  return {rows};
}

async function undo({db, bank, run, serverTimestamp, deleteField}) {
  const {docs} = await bank.where("answerRun", "==", run).select("answerRun").limit(LIMITS.copies + 1).get();
  const rows = docs.length ? await db.runTransaction(async (tx) => {
    const now = (await tx.getAll(...docs.map((d) => bank.doc(d.id)), {fieldMask: [...ROW_FIELDS]})).filter((s) => s.exists).map(toRow);
    const writes = now.map((r) => ({r, write: core.undoWrite(r, run, {serverTimestamp, deleteField})})).filter((w) => w.write);
    for (const {r, write} of writes) tx.update(bank.doc(r.id), write);
    return writes.map(({r, write}) => shownRow(r, write));
  }) : [];
  return {rows, changedSince: docs.length - rows.length};
}

/** What is left of an automatic run, put back. An answer somebody changed since stays. */
async function undoAll({db, bank, data, serverTimestamp, deleteField}) {
  const batch = runOf(data.batch);
  const {docs} = await bank.where("answerBatch", "==", batch).select("answerBatch").limit(LIMITS.undoAtOnce).get();
  const out = {rows: [], changedSince: 0, failed: 0, more: docs.length === LIMITS.undoAtOnce};
  const done = await eachOf(docs, ({id}) => db.runTransaction(async (tx) => {
    const [snap] = await tx.getAll(bank.doc(id), {fieldMask: [...ROW_FIELDS]});
    const row = snap.exists ? toRow(snap) : null;
    if (!row || row.answerBatch !== batch) return null;
    const write = core.undoWrite(row, row.answerRun, {serverTimestamp, deleteField});
    // Out of the run either way, or the next call would find it again.
    tx.update(bank.doc(id), write || {answerBatch: deleteField()});
    return write ? shownRow(row, write) : null;
  }));
  for (const {status, value} of done) {
    if (status === "rejected") out.failed += 1;
    else if (value) out.rows.push(value);
    else out.changedSince += 1;
  }
  return out;
}

/** The last changes, one entry for a question and its copies. */
async function changed({bank, uid}) {
  const {docs} = await bank.orderBy("answerChangedAt", "desc").select(...ROW_FIELDS).limit(LIMITS.changedRows).get();
  const runs = new Map();
  for (const row of docs.map(toRow)) {
    const log = row.answerLog || [];
    const last = log[log.length - 1];
    if (!last) continue;
    const seen = runs.get(last.run);
    if (seen) {
      seen.copies += 1;
      continue;
    }
    runs.set(last.run, {
      run: last.run, id: row.id, at: last.at, mine: last.by === uid, byClaude: last.byClaude === true, batch: last.batch || null, copies: 1,
      from: (core.parse(last.from) || {}).correctAnswer ?? null, to: (core.parse(last.to) || {}).correctAnswer ?? null,
      noneBefore: core.markedOf({...core.parse(row.data), ...{answerKnown: undefined, correctAnswer: null}, ...core.parse(last.from)}) === null,
    });
  }
  return {changes: [...runs.values()].slice(0, LIMITS.changes)};
}

/**
 * @param {{db, uid: string, data: object, askClaude: Function, canOpen: (url: string) => Promise<boolean>,
 *   getBudget: () => Promise<object>, documentId, serverTimestamp, deleteField, now: () => number}} deps
 *   everything outside is passed in, so a plain-node test drives it
 */
async function questionBankAnswers(deps) {
  const {db, data} = deps;
  const all = {...deps, bank: db.collection("questionBank")};
  const {action} = data || {};
  if (action === "plan") return plan(all);
  if (action === "check") return check(all);
  if (action === "changed") return changed(all);
  if (action === "undoAll") return undoAll(all);
  if (action !== "change" && action !== "undo") throw new BadRequest("Unknown action.");
  const run = runOf(data.run);
  return action === "change" ? change({...all, run}) : undo({...all, run});
}

const PICTURE_TYPE = /^image\/(png|jpe?g|webp|gif)\b/i;
const MOST_BYTES = 5 * 1024 * 1024;

/** Does this picture open for Claude? It reads the first byte only. The host was checked in whyNot. */
async function opens(url) {
  try {
    const res = await fetch(url, {headers: {Range: "bytes=0-0"}, redirect: "error", signal: AbortSignal.timeout(15000)});
    const size = Number((/\/(\d+)$/.exec(res.headers.get("content-range") || "") || [])[1] || res.headers.get("content-length"));
    if (res.body) res.body.cancel().catch(() => {});
    return res.ok && PICTURE_TYPE.test(res.headers.get("content-type") || "") && !(size > MOST_BYTES);
  } catch {
    return false;
  }
}

/** The callable's body. The builder (region, memory, key, cap) is in index.js. */
async function questionBankAnswersHandler(request, anthropicApiKey) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {HttpsError} = require("firebase-functions/v2/https");
  const {FieldPath, FieldValue, getFirestore} = require("firebase-admin/firestore");
  const {assertVerifiedAuth} = require("../authGuard");
  const {assertCallableRateLimit} = require("../rateLimit");
  const {callAnthropic, getAnthropicApiKey, getUserRole, isAdminRole} = require("../aiService");
  const {getBudgetStatus} = require("../aiCostTracking");
  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "questionBankAnswers", userPerMin: 60});
  if (!isAdminRole(await getUserRole(request.auth.uid))) throw new HttpsError("permission-denied", "Admins only.");
  try {
    return await questionBankAnswers({
      db: getFirestore(), uid: request.auth.uid, data: request.data, getBudget: getBudgetStatus, canOpen: opens,
      askClaude: (prompt) => callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        ...prompt, track: {uid: request.auth.uid, tool: "questionBankAnswers"},
      }),
      documentId: FieldPath.documentId(), serverTimestamp: () => FieldValue.serverTimestamp(),
      deleteField: () => FieldValue.delete(), now: () => Date.now(),
    });
  } catch (err) {
    if (err instanceof BadRequest) throw new HttpsError("invalid-argument", err.message);
    if (err instanceof HttpsError) throw err;
    console.error("[question bank answers] failed", err);
    throw new HttpsError("internal", "The answers could not be read or saved just now.");
  }
}

module.exports = {LIMITS, questionBankAnswers, questionBankAnswersHandler};
