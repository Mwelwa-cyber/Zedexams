/**
 * Master Bank sourcing — Firestore read layer for Smart Paper Generation.
 *
 * Pulls high-quality approved questions from the Central Question Bank
 * (questionBank where masterEligible === true) that match the paper's
 * grade/subject/topic, maps them into the target schema, and balances the
 * selection. The pure mapping/selection logic lives in masterBankSourcingCore.js.
 *
 * Best-effort by design: every failure path returns an empty selection so the
 * generator degrades gracefully to plain AI generation (and behaves exactly as
 * before when the Master Bank is empty).
 */

const {getFirestore} = require("firebase-admin/firestore");
const {
  normalizeGrade, normalizeSubject, editorQuestionToQuiz, editorQuestionToAssessment,
  withNotationMarkup, bankTopicMatches, bankRowIsWordsOnly, hasEnoughChoices,
  selectBankQuestions,
} = require("./masterBankSourcingCore");

// Bound the scan. We filter grade/subject/topic in memory (the stored values
// drift in format vs the generator's canonical inputs, and an in-memory match
// is robust to that without a new composite index). 400 is plenty for the
// current bank size; revisit with an indexed query as it grows.
const MASTER_SCAN_LIMIT = 400;

function parseQuestion(dataStr) {
  try {
    return JSON.parse(dataStr || "null") || null;
  } catch {
    return null;
  }
}

/**
 * Scan the Master Bank and return rows matching grade/subject/topic, each
 * mapped through `mapFn` (editor → target schema). Shared by the quiz +
 * assessment sourcing entry points. Returns `{candidates, scanned}`; candidates
 * carry the dedupe/balance metadata plus the mapped question under `item`.
 */
/**
 * The node-HTML → contract-markup converter, loaded once and cached.
 *
 * A dynamic import at the CJS/ESM boundary, per the repo's rule — never a
 * top-level require of the shared package. Resolves to a pass-through if the
 * contract cannot be loaded, so a bank scan degrades to its old behaviour
 * rather than failing.
 */
let notationMarkupPromise = null;
function loadNotationMarkup() {
  if (!notationMarkupPromise) {
    notationMarkupPromise = import("../shared/assessment/mathsNotationCore.js")
        .then((m) => m.nodeHtmlToNotationMarkup)
        .catch((err) => {
          console.error("[masterBankSourcing] notation contract failed to load", err);
          return (v) => v;
        });
  }
  return notationMarkupPromise;
}

async function scanMasterBank({grade, subject, topic, mapFn}) {
  const toMarkup = await loadNotationMarkup();
  const wantGrade = normalizeGrade(grade);
  const wantSubject = normalizeSubject(subject);

  let snap;
  try {
    snap = await getFirestore()
      .collection("questionBank")
      .where("masterEligible", "==", true)
      .limit(MASTER_SCAN_LIMIT)
      .get();
  } catch (err) {
    console.warn("[masterBankSourcing] query failed", err && err.message);
    return {candidates: [], scanned: 0};
  }

  const candidates = [];
  snap.forEach((doc) => {
    const row = doc.data() || {};
    // Match grade + subject by normalised value; topic by substring when given.
    if (wantGrade && normalizeGrade(row.grade) !== wantGrade) return;
    if (wantSubject && normalizeSubject(row.subject) !== wantSubject) return;
    if (!bankTopicMatches(row.topic, topic)) return;
    // The mapper carries words only, so a question that leans on a picture, a
    // table or a passage would be printed without it.
    const editorQ = parseQuestion(row.data);
    if (!bankRowIsWordsOnly(row, editorQ)) return;
    // Maths nodes become contract markup BEFORE the mapper strips tags —
    // otherwise a stacked fraction is deleted rather than flattened.
    const item = mapFn(withNotationMarkup(editorQ, toMarkup));
    if (!item) return;
    candidates.push({
      fingerprint: row.fingerprint || doc.id,
      difficulty: row.difficulty,
      quality: (row.aiReview && row.aiReview.qualityScore) || 0,
      usage: row.usageCount || 0,
      marks: Number(item.marks) || 0,
      topic: String(row.topic || "").trim(),
      item,
    });
  });

  return {candidates, scanned: snap.size};
}

/**
 * Source up to `count` quiz-shaped questions from the Master Bank.
 *
 * @param {{grade:string, subject:string, topic?:string, count:number}} params
 * @returns {Promise<{questions:object[], fromBank:number, scanned:number}>}
 */
async function sourceQuizFromBank({grade, subject, topic, count} = {}) {
  const target = Math.max(0, Math.floor(Number(count) || 0));
  if (!target) return {questions: [], fromBank: 0, scanned: 0};

  const {candidates, scanned} = await scanMasterBank({
    grade, subject, topic, mapFn: editorQuestionToQuiz,
  });
  const selected = selectBankQuestions(candidates, {count: target});
  return {
    questions: selected.map((c) => c.item),
    fromBank: selected.length,
    scanned,
  };
}

/**
 * Source assessment-shaped questions from the Master Bank up to a marks budget,
 * restricted to `allowedTypes` (assessment namespace).
 *
 * @param {{grade:string, subject:string, topic?:string, marksBudget:number, allowedTypes?:string[], answerChoiceCount?:number}} params
 * @returns {Promise<{questions:object[], fromBank:number, marks:number, scanned:number}>}
 */
async function sourceAssessmentFromBank({grade, subject, topic, marksBudget, allowedTypes, answerChoiceCount} = {}) {
  const budget = Math.max(0, Math.round(Number(marksBudget) || 0));
  if (!budget) return {questions: [], fromBank: 0, marks: 0, scanned: 0};

  const allow = Array.isArray(allowedTypes) && allowedTypes.length ?
    new Set(allowedTypes) : null;

  const {candidates, scanned} = await scanMasterBank({
    grade, subject, topic, mapFn: editorQuestionToAssessment,
  });
  const usable = candidates.filter((c) =>
    (!allow || allow.has(c.item.type)) && hasEnoughChoices(c.item, answerChoiceCount));
  const selected = selectBankQuestions(usable, {marksBudget: budget});
  return {
    questions: selected.map((c) => c.item),
    fromBank: selected.length,
    // Parallel to `questions`, so the plan can give each one a slot on its own
    // topic (assignSourcedToSlots).
    topics: selected.map((c) => c.topic),
    marks: selected.reduce((sum, c) => sum + (Number(c.marks) || 0), 0),
    scanned,
  };
}

module.exports = {
  sourceQuizFromBank,
  sourceAssessmentFromBank,
  MASTER_SCAN_LIMIT,
};
