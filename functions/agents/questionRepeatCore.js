/**
 * Pure rules for a question that arrives in the bank a second time.
 *
 * Every publish of a quiz and every save of a paper sends all of its questions
 * to the bank. The apps no longer send one that has not changed
 * (notInBankYet in src/utils/questionBankService.js), but an older phone app
 * still does, and an edited question is always sent. So each arrival is one of:
 *   repeat  the bank already holds this question: the new row is put away
 *   edit    the same quiz question, changed: its row in the bank is updated,
 *           and the new row is put away. Without this a corrected answer was
 *           filed as a "possible duplicate" while the wrong one stayed shared.
 *           An answer corrected in the bank stays corrected.
 *   new     anything else
 * Nothing is deleted. A row that is put away is `merged` and names the one kept.
 *
 * No Firebase, so it tests under plain node.
 */

const {parseStoragePathFromUrl} = require("../storageCleanup/helpers");
const {isBankOwnedPath, questionImageUrls} = require("../questionBankImages/bankImageOwnershipCore");
const {knowsShared, questionIdentity, words} = require("./questionSweepCore");

/** The fields of an earlier row these rules read. */
const REPEAT_FIELDS = Object.freeze([
  "ownerId", "sourceRef", "data", "type", "topic", "subtopic", "topicGrade", "reviewStatus", "masterEligible", "autoReview",
  "fingerprint", "captureKey", "version", "createdAt", "source", "answerCheck", "answerLog",
]);

/** Rows that are gone from use. A new question is never put away into one. */
const GONE = new Set(["merged", "rejected"]);

/**
 * The uploaded file a picture address stands for, or the address itself when it
 * cannot be told. The bank copies each picture into its own folder as
 * "{n}-{file}", and an upload's file name starts with the time in milliseconds,
 * so the same name is the same upload.
 */
function pictureKey(url) {
  const path = parseStoragePathFromUrl(url, null);
  if (!path) return String(url);
  let name = path.split("/").pop();
  if (isBankOwnedPath(path)) name = name.replace(/^\d+-/, "");
  name = name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
  return /\d{12,}/.test(name) ? `img:${name}` : `path:${path}`;
}

/** What makes a question itself, comparing pictures by the file they came from. */
function repeatIdentity(question) {
  const names = new Map(questionImageUrls(question).map((url) => [url, pictureKey(url)]));
  return questionIdentity(question, names);
}

const hasPictures = (question) => questionImageUrls(question).length > 0;

/**
 * An older app does not send the picture or passage a question shares with its
 * neighbours. The same question of the same paper already in the bank has it.
 */
function withSharedOf(question, earlier) {
  return question && earlier && !("passage" in question) && "passage" in earlier ? {...question, passage: earlier.passage} : question;
}

/**
 * The bank's answer was corrected (questionBankAnswers), but the quiz still
 * marks the old one and sends it again when anything else on it changes. The
 * question as sent, with the corrected answer kept. Null when it is not that.
 */
function withCorrection(of, question) {
  if (!Array.isArray(of.answerLog) || !of.answerLog.length || !of.question) return null;
  const sent = withSharedOf(question, of.question);
  const identity = repeatIdentity(sent);
  const right = identity && repeatIdentity(of.question);
  if (!right || identity === right) return null;
  for (const {from} of of.answerLog) {
    let old;
    try {
      old = JSON.parse(from);
    } catch {
      continue;
    }
    const {correctAnswer: _c, answerKnown: _k, answer: _a, ...asked} = of.question;
    if (repeatIdentity({...asked, ...old}) !== identity) continue;
    const {answerKnown: _known, ...rest} = sent;
    const places = Array.isArray(rest.options) && rest.options.length ? rest.options.map((_o, i) => i) : [of.question.correctAnswer];
    const correctAnswer = places.find((i) => repeatIdentity({...rest, correctAnswer: i}) === right);
    if (correctAnswer === undefined) return null;
    const sameGuide = words(rest.explanation) === words(old.explanation);
    return {...rest, correctAnswer, ...(sameGuide ? {explanation: of.question.explanation ?? ""} : {})};
  }
  return null;
}

const createdMs = (row) => {
  const at = row && row.createdAt;
  return at && typeof at.toMillis === "function" ? at.toMillis() : 0;
};

/** Earliest first; the id settles two saved in the same moment. */
const byAge = (a, b) => createdMs(a) - createdMs(b) || (a.id < b.id ? -1 : 1);

/**
 * What to do with an arriving row.
 * @param {object} row     the new row, with `id` and its parsed `question`
 * @param {object[]} rows  earlier rows with the same words or the same sourceRef
 * @returns {{action: 'new'|'repeat'|'edit', of?: object}}
 */
function decideRepeat(row, rows) {
  const identity = repeatIdentity(row.question);
  if (!identity) return {action: "new"};
  const live = (rows || []).filter((r) => r && r.id !== row.id && !GONE.has(r.reviewStatus) &&
    // Two copies still waiting to be read: only the earlier one is kept.
    (r.reviewStatus !== "pending_review" || byAge(r, row) < 0)).sort(byAge);
  const mine = (r) => r.ownerId === row.ownerId;

  const earlier = row.sourceRef ? live.find((r) => mine(r) && r.sourceRef === row.sourceRef) : null;
  if (earlier) {
    const sent = withCorrection(earlier, row.question) || withSharedOf(row.question, earlier.question);
    const same = repeatIdentity(earlier.question) === repeatIdentity(sent) &&
      words(earlier.question && earlier.question.explanation) === words(sent.explanation);
    return {action: same ? "repeat" : "edit", of: earlier};
  }
  if (!knowsShared(row.question, row.source)) return {action: "new"};
  const copies = live.filter((r) => (mine(r) || r.masterEligible === true) && knowsShared(r.question, r.source) &&
    repeatIdentity(r.question) === identity);
  const of = copies.find((r) => r.masterEligible === true) || copies[0];
  return of ? {action: "repeat", of} : {action: "new"};
}

/** The fields the arriving row gets when it is put away. */
function putAwayUpdate(of, row, {serverTimestamp, deleteField}) {
  const at = serverTimestamp();
  return {
    reviewStatus: "merged", masterEligible: false, duplicateOf: of.id,
    reviewedBy: "qix", reviewedAt: at, updatedAt: at,
    autoReview: {outcome: "merge", reason: null, at},
    // The key lives on the row that is kept. Left here too, a question edited
    // and then changed back would be found on this row and never sent.
    ...(of.ownerId === row.ownerId ? {captureKey: deleteField()} : {}),
  };
}

/** What a repeat teaches the kept row: its topic and where it came from. Null when nothing. */
function learnedFromRepeat(of, row) {
  const mine = of.ownerId === row.ownerId;
  const sameSource = mine && Boolean(row.sourceRef) && of.sourceRef === row.sourceRef;
  const out = {};
  if (row.topic && row.topic !== of.topic && (!of.topic || sameSource)) {
    out.topic = row.topic;
    out.subtopic = row.subtopic || "";
    // The grade belongs to the topic it was given for.
    if (of.topicGrade) out.topicGrade = {old: "", new: ""};
  }
  if (mine && row.captureKey && row.captureKey !== of.captureKey) out.captureKey = row.captureKey;
  if (mine && row.sourceRef && !of.sourceRef) out.sourceRef = row.sourceRef;
  // The same question, now known to share nothing with its neighbours.
  if (sameSource && of.question && row.question && !("passage" in of.question) && "passage" in row.question) {
    out.data = JSON.stringify({...of.question, passage: row.question.passage});
  }
  return Object.keys(out).length ? out : null;
}

// Copied as they are: the new version's own words, choices and search fields.
const CONTENT_FIELDS = ["data", "type", "marks", "preview", "hasDiagram", "keywords", "fingerprint", "captureKey", "simhashTokens"];

/** Put away by a person, not by the checker: an edit must not bring it back. */
function keptBack(of) {
  return of.reviewStatus === "archived" || (of.reviewStatus === "private_saved" && !of.autoReview);
}

/**
 * The kept row's update when its question was edited in the quiz or paper. The
 * new words have not been checked, so it goes through review again.
 */
function editUpdate(of, row, {serverTimestamp, deleteField}) {
  const content = Object.fromEntries(CONTENT_FIELDS.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));
  const corrected = withCorrection(of, row.question);
  const question = corrected || withSharedOf(row.question, of.question);
  const version = (Number(of.version) || 1) + 1;
  if (question !== row.question) {
    content.data = JSON.stringify(question);
    if (hasPictures(question)) content.hasDiagram = true;
  }
  return {
    ...content,
    ...(row.topic ? {topic: row.topic, subtopic: row.subtopic || ""} : {}),
    ...(row.topic && row.topic !== of.topic && of.topicGrade ? {topicGrade: {old: "", new: ""}} : {}),
    ...(row.difficulty ? {difficulty: row.difficulty} : {}),
    version,
    ...(corrected && of.answerCheck ? {answerCheck: {...of.answerCheck, ...(of.answerCheck.fixed ? {fixed: version} : {settled: version})}} : {}),
    updatedAt: serverTimestamp(),
    ...(keptBack(of) ? {} : {
      reviewStatus: "pending_review", masterEligible: false, duplicateOf: null, similarity: null,
      aiReview: deleteField(), autoReview: deleteField(), embedding: deleteField(),
    }),
  };
}

module.exports = {
  REPEAT_FIELDS, pictureKey, repeatIdentity, hasPictures, decideRepeat, putAwayUpdate, learnedFromRepeat, editUpdate,
};
