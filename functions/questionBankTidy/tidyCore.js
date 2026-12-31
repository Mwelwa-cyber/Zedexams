/**
 * Pure rules for clearing the copies already waiting on /admin/question-review
 * ("Exact copies" on that page). New ones are stopped where they are saved
 * (agents/questionRepeatCore.js).
 *
 *   copies    the same question more than once: words, choices, marked answer
 *             and pictures. One is kept, the others are put away.
 *   answers   the same question with different answers marked. A person says
 *             which is right; nothing here guesses.
 *
 * Only a WAITING question is ever put away as a copy. A question that is
 * already shared is always the one kept, so nothing a teacher or the Daily Quiz
 * uses goes. A quiz or paper holds its own copy of each question, so putting a
 * bank row away changes neither. Nothing is deleted: a row put away is `merged`,
 * names the one kept, and carries what it was before (`tidy.was`) for Undo.
 *
 * No Firebase, so it tests under plain node.
 */

const {repeatIdentity} = require("../agents/questionRepeatCore");
const {knowsShared} = require("../agents/questionSweepCore");
const {questionImageUrls} = require("../questionBankImages/bankImageOwnershipCore");
const {refersToFigure} = require("../dailyQuiz/pastPaperPoolCore");

const WAITING = Object.freeze(["needs_admin", "duplicate"]);

/** What is read of each row. Never the embedding: 1536 numbers nothing here uses. */
const TIDY_FIELDS = Object.freeze([
  "ownerId", "data", "topic", "subtopic", "topicGrade", "grade", "subject", "source", "reviewStatus", "masterEligible",
  "duplicateOf", "similarity", "usageCount", "aiReview.scores", "autoReview", "reviewNotes", "reviewedBy", "reviewedAt",
  "createdAt", "tidy",
]);

/** The fields a clean-up may change, kept in `tidy.was` so Undo can put them back. */
const CHANGED_FIELDS = Object.freeze([
  "reviewStatus", "masterEligible", "duplicateOf", "similarity", "topic", "subtopic", "topicGrade", "reviewNotes", "reviewedBy", "reviewedAt",
]);

/** On another teacher's row that lost to the answer a person chose. */
const ANOTHER_CHOSEN = "Another answer to this question was chosen.";

const isWaiting = (row) => WAITING.includes(row.reviewStatus);
const isShared = (row) => row.masterEligible === true;
const topicOf = (row) => String(row.topic || "").trim();

const LETTER = /^\s*(?:<[^<>]*>\s*)*\(?[A-H]\)?\.?\s*(?:<[^<>]*>\s*)*$/i;

/**
 * Does it ask about a picture it does not hold? "Study the diagram", or choices
 * that are only letters, with nothing drawn. Two such questions can read the
 * same, even with different answers, and be about two different pictures.
 */
function lacksItsPicture(question) {
  const {passage, optionMedia, options, imageDiagram, diagramLabels, diagramText, tableData, images, tickPage} = question;
  const drawn = [questionImageUrls(question), passage, imageDiagram, images, diagramLabels, diagramText, tableData, tickPage,
    (Array.isArray(optionMedia) ? optionMedia : []).filter(Boolean)].some((v) => v && (!Array.isArray(v) || v.length));
  if (drawn || /<(img|table)\b|"type"\s*:\s*"(image|table)/i.test(JSON.stringify([question.text, question.textJSON, options]).replace(/\\"/g, "\""))) return false;
  const onlyLetters = Array.isArray(options) && options.length > 2 && options.every((o) => LETTER.test(String(o == null ? "" : o)));
  return onlyLetters || refersToFigure(question);
}

/** Can this question be held against another one? Not while something of it may be lost. */
const isWhole = (question, source) => knowsShared(question, source) && !lacksItsPicture(question);

/**
 * What makes a stored question itself, or null. "....." and "…" are one blank
 * to fill in, however many dots were typed. Null too when nobody knows whether
 * it lost a picture or passage, its own or a shared one: it cannot be called a copy then.
 */
function identityOf({data, source}) {
  if (typeof data !== "string") return null;
  try {
    const question = JSON.parse(data.replace(/(?:\.{3,}|…)+/g, "…"));
    return isWhole(question, source) ? repeatIdentity(question) : null;
  } catch {
    return null;
  }
}

/** Waiting rows left out of the comparing because a picture or passage may be lost. */
function countUnknown(rows) {
  return rows.filter((row) => {
    if (!isWaiting(row)) return false;
    try {
      return !isWhole(JSON.parse(row.data), row.source);
    } catch {
      return false;
    }
  }).length;
}

/** The same without the marked answer: [type, words, choices, extras]. Null for other kinds. */
function askedOf(identity) {
  const parts = identity ? JSON.parse(identity) : null;
  return Array.isArray(parts) ? JSON.stringify([parts[0], parts[1], parts[2], parts[4]]) : null;
}

const createdMs = (row) => {
  const at = row.createdAt;
  return at && typeof at.toMillis === "function" ? at.toMillis() : 0;
};

/** The copy worth keeping: shared, then filed under a topic, used, checked, and the oldest. */
function bestCopy(rows) {
  const worth = (r) => [
    isShared(r) ? 1 : 0, topicOf(r) ? 1 : 0, Number(r.usageCount) || 0,
    r.aiReview && r.aiReview.scores ? 1 : 0, r.reviewStatus === "duplicate" ? 0 : 1, -createdMs(r),
  ];
  return rows.map((r) => ({r, w: worth(r)})).sort((a, b) => {
    const i = a.w.findIndex((v, n) => v !== b.w[n]);
    return i < 0 ? (a.r.id < b.r.id ? -1 : 1) : b.w[i] - a.w[i];
  })[0].r;
}

function groupBy(rows, keyOf) {
  const out = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (key) out.set(key, [...(out.get(key) || []), row]);
  }
  return out;
}

/**
 * What a clean-up would do with these rows.
 * @returns {{copies: {keep: object, putAway: object[]}[], answers: {keep: object, rows: object[]}[][]}}
 *   copies: biggest group first. answers: per question, one entry for each answer marked.
 */
function planTidy(rows) {
  const usable = rows.filter((r) => isWaiting(r) || isShared(r))
    .map((row) => ({row, identity: identityOf(row)})).filter((x) => x.identity);
  const same = groupBy(usable, (x) => x.identity);

  const copies = [];
  for (const members of same.values()) {
    const all = members.map((x) => x.row);
    // Never point one teacher's question at another teacher's private one.
    const sets = all.some(isShared) ? [all] : [...groupBy(all, (r) => r.ownerId || "-").values()];
    for (const set of sets) {
      const keep = bestCopy(set);
      const putAway = set.filter((r) => r !== keep && isWaiting(r));
      if (putAway.length) copies.push({keep, putAway});
    }
  }
  copies.sort((a, b) => b.putAway.length - a.putAway.length || (a.keep.id < b.keep.id ? -1 : 1));

  const answers = [...groupBy([...same], ([identity]) => askedOf(identity)).values()]
    .filter((versions) => versions.length > 1)
    .map((versions) => versions.map(([, members]) => {
      const all = members.map((x) => x.row);
      return {keep: bestCopy(all), rows: all};
    }));
  return {copies, answers};
}

/** `change` plus the mark that lets Undo put this row back. Null when nothing changes. */
function marked(row, change, {run, uid, serverTimestamp}) {
  if (!Object.keys(change).length) return null;
  const at = serverTimestamp();
  const was = Object.fromEntries(CHANGED_FIELDS.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));
  const reviewed = change.reviewStatus ? {reviewedBy: uid, reviewedAt: at} : {};
  return {...change, ...reviewed, updatedAt: at, tidy: {run, at, was, to: change.reviewStatus || row.reviewStatus || null}};
}

const intoKept = (keep) => ({reviewStatus: "merged", masterEligible: false, duplicateOf: keep.id});

/** The kept row takes a topic from a copy when it has none of its own. */
function topicFrom(keep, others) {
  const filed = topicOf(keep) ? null : others.find(topicOf);
  return filed ? {topic: filed.topic, subtopic: filed.subtopic || "", ...(filed.topicGrade ? {topicGrade: filed.topicGrade} : {})} : {};
}

/** Every write for one group of copies: [{id, update}]. */
function copyWrites({keep, putAway}, stamp) {
  const gone = new Set(putAway.map((r) => r.id));
  const change = topicFrom(keep, putAway);
  // It was waiting as a copy of one that is now put away: it is a question of its own.
  if (keep.reviewStatus === "duplicate" && gone.has(keep.duplicateOf)) {
    Object.assign(change, {reviewStatus: "needs_admin", duplicateOf: null, similarity: null});
  }
  return [
    {id: keep.id, update: marked(keep, change, stamp)},
    ...putAway.map((r) => ({id: r.id, update: marked(r, intoKept(keep), stamp)})),
  ].filter((w) => w.update);
}

/**
 * Every write once a person has said which answer is right. Null when `rightId`
 * is not one of these answers any more. The right one is shared; the others are
 * put away, except another teacher's own question, which stays theirs, unshared.
 */
function answerWrites(rows, rightId, stamp) {
  const question = planTidy(rows).answers.find((versions) => versions.some((v) => v.rows.some((r) => r.id === rightId)));
  if (!question) return null;
  const right = question.find((v) => v.rows.some((r) => r.id === rightId));
  const {keep} = right;
  // A second shared copy with the same, right answer does no harm. It stays.
  const others = question.flatMap((v) => v.rows)
    .filter((r) => r !== keep && !(isShared(r) && right.rows.includes(r)));
  const change = {
    ...(isShared(keep) ? {} : {reviewStatus: "approved", masterEligible: true, duplicateOf: null, similarity: null}),
    ...topicFrom(keep, others),
  };
  return [
    {id: keep.id, update: marked(keep, change, stamp)},
    ...others.map((r) => ({id: r.id, update: marked(r, isShared(r) && r.ownerId !== keep.ownerId ?
      {reviewStatus: "private_saved", masterEligible: false, reviewNotes: ANOTHER_CHOSEN} :
      intoKept(keep), stamp)})),
  ].filter((w) => w.update);
}

/** What puts a row back, or null when somebody has dealt with it since. */
function undoUpdate(row, run, {serverTimestamp, deleteField}) {
  const mark = row.tidy;
  if (!mark || mark.run !== run || (row.reviewStatus || null) !== mark.to) return null;
  const was = mark.was || {};
  return {
    ...Object.fromEntries(CHANGED_FIELDS.map((f) => [f, f in was ? was[f] : deleteField()])),
    updatedAt: serverTimestamp(), tidy: deleteField(),
  };
}

module.exports = {
  WAITING, TIDY_FIELDS, ANOTHER_CHOSEN, lacksItsPicture, identityOf, askedOf, countUnknown, planTidy, marked, copyWrites, answerWrites, undoUpdate,
};
