/**
 * Pure rules for Qix's waiting-list sweep (questionSweep.js): what happens to a
 * bank question that is already waiting on /admin/question-review.
 *
 * Nothing here deletes a question. A question ends in one of three places:
 *   approve  the shared bank
 *   merge    put away, linked to the same question already in the shared bank
 *   aside    kept for its owner only, never shared, with the reason written on
 *            it; an admin can still approve it
 * Whatever cannot be decided stays on the list for a person.
 *
 * No Firebase, so it tests under plain node.
 */

const {isAnswerMissing} = require("./questionReviewCore");

/** Below this the checker doubts the marked answer or the facts. Same number as src/features/adminQuestionBank/lib/reviewQueueCore.js. */
const ANSWER_FLOOR = 70;
/** How sure the second opinion must be before it settles a doubt. */
const SECOND_OPINION_FLOOR = 80;

const LIMITS = Object.freeze({
  rowsPerRun: 150,
  aiPerRun: 20,
  // About one US dollar a day at most. The site's whole AI ceiling can be as
  // low as AI_BUDGET_FLOOR_USD (25 dollars a month), and teachers share it.
  aiPerDay: 120,
  // Past this share of the month's ceiling only the free steps run.
  budgetShare: 0.5,
  // A question the checker could not read this many times waits for a person.
  attempts: 3,
  // This many failures in a row means the AI is down, not the question.
  failuresInARow: 3,
  runMs: 400 * 1000,
});

const REASONS = Object.freeze({
  unreadable: "The question could not be read.",
  no_answer: "Nobody has chosen its answer.",
  tick_page: "It is answered on the printed page, so it only works inside its own past paper.",
  no_picture: "Its picture is no longer there.",
  rejected: "The checker found a problem with the question.",
  doubt: "The checker doubts the answer, and a second check could not confirm it.",
});

/* ------------------------------ comparing ------------------------------ */

/** Their questions stand alone: these never have a picture or passage above a group. */
const STANDS_ALONE = new Set(["homework_studio", "exam_paper_studio"]);

/**
 * Is it known what this question shares with its neighbours in its paper?
 * Until 30 December 2026 the bank lost a picture or passage that several
 * questions share, so two different questions could read exactly alike. A
 * question where it is not known is never taken for a copy of another.
 * See src/utils/bankSharedPart.js.
 */
function knowsShared(question, source) {
  return Boolean(question) && typeof question === "object" && ("passage" in question || STANDS_ALONE.has(source));
}

function holdsSomething(value) {
  if (value == null || value === "" || value === false) return false;
  if (Array.isArray(value)) return value.some(holdsSomething);
  if (typeof value === "object") return Object.values(value).some(holdsSomething);
  return true;
}

/** JSON with sorted keys, and every picture address swapped for its contents' hash. */
function stable(value, hashes) {
  return JSON.stringify(value, (_k, v) => {
    if (typeof v === "string") return hashes.get(v) || v;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]));
    }
    return v;
  });
}

function asDoc(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value.trim().startsWith("{")) return null;
  try {
    const doc = JSON.parse(value);
    return doc && doc.type === "doc" ? doc : null;
  } catch {
    return null;
  }
}

/** The words of a document that holds only plain paragraphs, else null. */
function docWords(node) {
  if (!node || typeof node !== "object") return null;
  if (node.type === "text") return node.marks && node.marks.length ? null : String(node.text || "");
  if (node.type === "hardBreak") return " ";
  if (node.type !== "doc" && node.type !== "paragraph") return null;
  const parts = (node.content || []).map(docWords);
  return parts.includes(null) ? null : `${parts.join("")} `;
}

const ENTITIES = {nbsp: " ", amp: "&", lt: "<", gt: ">"};

/**
 * The words of a stored field, the same however they were stored. Anything with
 * maths or formatting keeps its stored form, so 1/4 and 3/4 never read alike.
 * Capitals count: some questions are about them.
 */
function words(value, hashes = new Map()) {
  if (value == null) return "";
  const doc = asDoc(value);
  let text;
  if (doc) {
    text = docWords(doc);
    if (text === null) return `raw:${stable(doc, hashes)}`;
  } else {
    text = String(value);
    const bare = text.replace(/<\/?p>|<br\s*\/?>/gi, " ");
    if (/<\/?[a-z][^>]*>/i.test(bare)) return `raw:${text}`;
    text = bare === text ? text : bare.replace(/&(nbsp|amp|lt|gt);/g, (_m, name) => ENTITIES[name]);
  }
  return text.replace(/\s+/g, " ").trim();
}

const WORD_TYPES = new Set(["mcq", "tf", "short_answer"]);
const EXTRAS = [
  "imageUrl", "imageDiagram", "images", "diagramText", "diagramLabels", "tableData", "subParts",
  "passage", "passageJSON", "sharedInstruction", "sharedInstructionJSON", "statements", "wordBank",
];

/**
 * Everything that makes a question itself: words, choices in any order, the
 * marked answer, and what its pictures contain (`hashes`: address to hash).
 * Null when there is nothing to compare.
 */
function questionIdentity(q, hashes = new Map()) {
  if (!q || typeof q !== "object" || isAnswerMissing(q)) return null;
  const type = q.type || "mcq";
  if (!WORD_TYPES.has(type)) {
    const {explanation: _e, marks: _m, difficulty: _d, topic: _t, passage, ...rest} = q;
    return stable(holdsSomething(passage) ? {...rest, passage} : rest, hashes);
  }
  const stem = words(q.text, hashes);
  if (!stem) return null;
  const media = Array.isArray(q.optionMedia) ? q.optionMedia : [];
  const options = (Array.isArray(q.options) ? q.options : [])
    .map((o, i) => stable([words(o, hashes), holdsSomething(media[i]) ? {url: media[i].imageUrl, diagram: media[i].diagram} : null], hashes));
  const answer = type === "short_answer" ? words(String(q.correctAnswer ?? "")) : options[Number(q.correctAnswer)];
  if (type !== "short_answer" && !answer) return null;
  const extras = Object.fromEntries(EXTRAS.filter((f) => holdsSomething(q[f])).map((f) => [f, q[f]]));
  return stable([type, stem, [...options].sort(), answer, extras], hashes);
}

/* ------------------------------ deciding ------------------------------ */

/** What can be said of a question before looking at its pictures: a REASONS key, or null. */
function problemWith(question) {
  if (!question || typeof question !== "object" || !holdsSomething(question.text)) return "unreadable";
  if (isAnswerMissing(question)) return "no_answer";
  if (holdsSomething(question.tickPage)) return "tick_page";
  return null;
}

/** 'approve' | 'doubt' | 'rejected' | null (it was never properly checked). */
function verdictOf(review) {
  const {recommendation, scores} = review || {};
  if (recommendation === "reject") return "rejected";
  if (recommendation !== "approve" && recommendation !== "needs_admin") return null;
  if (!scores || typeof scores !== "object") return null; // the check failed to run
  return Number(scores.answerCorrectness) >= ANSWER_FLOOR && Number(scores.accuracy) >= ANSWER_FLOOR ? "approve" : "doubt";
}

/** Only a question with choices can be answered blind and compared. */
function canAskAgain(question) {
  return ["mcq", "tf"].includes((question && question.type) || "mcq") &&
    Array.isArray(question.options) && question.options.length > 1;
}

/** Did somebody who was not shown the marked answer choose it, and surely? */
function secondOpinionAgrees(question, opinion) {
  return Boolean(opinion) && opinion.oneRightAnswer === true && Number.isInteger(opinion.choice) &&
    opinion.choice === Number(question.correctAnswer) && Number(opinion.confidence) >= SECOND_OPINION_FLOOR;
}

/** Tries already spent on this version of the question. An edit starts again. */
function attemptsOn(row) {
  const auto = (row && row.autoReview) || {};
  return auto.version === (row.version || 1) ? Number(auto.attempts) || 0 : 0;
}

/** Has a person decided the answer of this version of the question? (functions/questionBankAnswers/) */
function answerSettled(row) {
  return Boolean(row && row.answerCheck) && row.answerCheck.settled === (row.version || 1);
}

/* ------------------------------ writing ------------------------------ */

/** The fields a settled question gets. `original` is the shared question a copy is linked to. */
function outcomeUpdate(outcome, {reason = null, original = null, serverTimestamp}) {
  const at = serverTimestamp();
  const base = {
    reviewedBy: "qix", reviewedAt: at, updatedAt: at,
    autoReview: {outcome, reason: reason ? REASONS[reason] || reason : null, at},
  };
  switch (outcome) {
    case "approve":
      return {...base, reviewStatus: "approved", masterEligible: true, duplicateOf: null, similarity: null};
    case "merge":
      if (!original) throw new Error("a merged question needs its original");
      return {...base, reviewStatus: "merged", masterEligible: false, duplicateOf: original};
    case "aside":
      return {...base, reviewStatus: "private_saved", masterEligible: false};
    default:
      throw new Error(`unknown outcome ${outcome}`);
  }
}

/** Zambia is two hours ahead of UTC all year. */
function lusakaDay(nowMs) {
  return new Date(nowMs + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Paid checks this run may make, and why there are none. */
function aiAllowance({usedToday, budget, limits = LIMITS}) {
  if (budget && budget.enabled && (budget.overBudget || Number(budget.ratio) >= limits.budgetShare)) {
    return {calls: 0, held: "budget"};
  }
  const calls = Math.max(0, Math.min(limits.aiPerRun, limits.aiPerDay - (Number(usedToday) || 0)));
  return {calls, held: calls ? null : "day"};
}

module.exports = {
  ANSWER_FLOOR, SECOND_OPINION_FLOOR, LIMITS, REASONS,
  words, knowsShared, questionIdentity, problemWith, verdictOf, canAskAgain, secondOpinionAgrees,
  attemptsOn, answerSettled, outcomeUpdate, lusakaDay, aiAllowance,
};
