/**
 * functions/dailyQuiz/pastPaperPoolCore.js
 *
 * Past-paper questions as a second source for the Daily Quiz, pure.
 *
 * ── Why the daily quiz reads past papers at all ──────────────────────
 *
 * The Daily Quiz draws five questions a day from the approved question bank
 * (`questionBank`, `masterEligible == true`). When that bank is thin the day
 * comes back as an unranked practice set, and the runway alert tells the
 * content team weeks ahead. Meanwhile every published past paper already holds
 * fifty-odd questions an admin has checked, keyed and published — the largest
 * approved pool the product has. This module lets the daily pick draw from
 * both, so a grade with a thin bank but a full archive still gets a ranked
 * quiz.
 *
 * ── What it may take, and what it may not ────────────────────────────
 *
 * The daily runner draws a stem and lettered options and nothing else: no
 * passage, no map, no picture, no table, no "use the diagram above". A
 * question that leans on any of those would reach a learner without the thing
 * it asks about, so `dailyEligibility` admits only a self-contained,
 * single-answer multiple-choice question with a key that marks. Everything
 * else stays where it belongs, on its paper.
 *
 * The question's words are NEVER touched. The stem and the options travel as
 * stored — the same field the paper quiz renders (`textJSON` before `text`) —
 * because a past-paper question is the paper's wording, and the paper is the
 * point.
 *
 * Only a paper's FREE SET is drawn from. The daily quiz is free for every
 * learner; drawing from the paid part of a paper would hand a free learner
 * five paid questions a day. `DEFAULT_FREE_TO_QUESTION` mirrors
 * `src/services/entitlements/freeSet.js` (a Cloud Function cannot import
 * `src/`), and `test:daily-quiz-past-papers` reads both files so the two
 * cannot drift.
 *
 * ── Ids ──────────────────────────────────────────────────────────────
 *
 * A daily quiz stores question ids. A bank row is its own id; a past-paper
 * question is `pp~{quizId}~{questionId}`, which no bank id can collide with
 * (Firestore auto-ids are alphanumeric) and which carries everything needed to
 * read the question back. The freshness rule, the voiding sweep, the console's
 * swap and the attempt rows all treat an id as an opaque string, so they need
 * no change.
 *
 * No firebase-admin import: the plain-node test loads this under root deps.
 */

const PAST_PAPER_ID_PREFIX = "pp";
const ID_SEPARATOR = "~";

/** Mirror of src/services/entitlements/freeSet.js#DEFAULT_FREE_TO_QUESTION. */
const DEFAULT_FREE_TO_QUESTION = 30;

/** Fields whose content means "this question leans on something it does not carry". */
const STIMULUS_TEXT_FIELDS = Object.freeze([
  "passage",
  "sharedInstruction",
  "diagramText",
]);
const STIMULUS_DOC_FIELDS = Object.freeze(["passageJSON", "sharedInstructionJSON"]);

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

/** `pp~{quizId}~{questionId}`. */
function pastPaperQuestionId(quizId, questionId) {
  return [PAST_PAPER_ID_PREFIX, String(quizId), String(questionId)].join(ID_SEPARATOR);
}

/** The inverse, or null for a bank id (or anything malformed). */
function parsePastPaperQuestionId(id) {
  const parts = String(id ?? "").split(ID_SEPARATOR);
  if (parts.length !== 3 || parts[0] !== PAST_PAPER_ID_PREFIX) return null;
  const [, quizId, questionId] = parts;
  if (!quizId || !questionId) return null;
  return {quizId, questionId};
}

function isPastPaperQuestionId(id) {
  return parsePastPaperQuestionId(id) !== null;
}

/** "7", "Grade 7", "grade-7", 7 → "7". Anything without a number → "". */
function gradeKey(value) {
  const m = String(value ?? "").match(/\d+/);
  return m ? String(Number(m[0])) : "";
}

/** True for a non-empty string, or for a rich-text doc that holds any text. */
function hasContent(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return false;
    // A stringified empty Tiptap doc, or HTML that is only empty paragraphs.
    if (trimmed.startsWith("{")) {
      try {
        return hasContent(JSON.parse(trimmed));
      } catch {
        return true;
      }
    }
    if (/<img\b/i.test(trimmed)) return true;
    // Only asks "is there any text?"; the result is never rendered. Strip tags
    // until nothing changes so a nested "<<b>p>" can't leave a tag behind.
    let text = trimmed;
    let previous;
    do {
      previous = text;
      text = text.replace(/<[^>]*>/g, "");
    } while (text !== previous);
    return text.replace(/&nbsp;/g, " ").trim().length > 0;
  }
  if (typeof value === "object") {
    if (typeof value.text === "string" && value.text.trim()) return true;
    if (value.type === "image" || value.type === "math" || value.type === "inlineMath") return true;
    if (Array.isArray(value.content)) return value.content.some(hasContent);
    return false;
  }
  return Boolean(value);
}

/** Any table at all. Conservative: an unknown shape with keys counts as one. */
function hasTable(t) {
  if (!t) return false;
  if (Array.isArray(t)) return t.length > 0;
  if (typeof t !== "object") return hasContent(t);
  // The schema's shape: {headers: [...], rows: [{cells: [...]}]}. An empty
  // grid the editor left behind is not a table.
  if (Array.isArray(t.headers) || Array.isArray(t.rows)) {
    const heads = Array.isArray(t.headers) ? t.headers : [];
    const rows = Array.isArray(t.rows) ? t.rows : [];
    return heads.some(hasContent) ||
      rows.some((r) => Array.isArray(r?.cells) ? r.cells.some(hasContent) : Boolean(r));
  }
  return Object.keys(t).length > 0;
}

/** The stem as the paper quiz renders it: `textJSON` first, then `text`. */
function stemOf(question) {
  if (question?.textJSON && hasContent(question.textJSON)) return question.textJSON;
  return question?.text ?? "";
}

/**
 * Rich text as the wire carries it: a string as stored, a live Tiptap doc
 * stringified (the client's renderer parses that back), anything else empty.
 * Never `String(obj)`, which is "[object Object]".
 */
function wireText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return String(value);
}

/** A stored MCQ key as an option index, or null when it is not one. */
function keyIndex(correctAnswer, optionCount) {
  if (typeof correctAnswer !== "number" && typeof correctAnswer !== "string") return null;
  if (typeof correctAnswer === "string" && !correctAnswer.trim()) return null;
  const n = Number(correctAnswer);
  if (!Number.isInteger(n) || n < 0 || n >= optionCount) return null;
  return n;
}

/**
 * Rich text as plain words, for matching only — the result is never rendered.
 * Reads a string (HTML or a stringified Tiptap doc) or a live Tiptap doc.
 */
function plainText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("{")) {
      try {
        return plainText(JSON.parse(trimmed));
      } catch {
        // Not JSON after all; read it as text below.
      }
    }
    let text = trimmed;
    let previous;
    do {
      previous = text;
      text = text.replace(/<[^>]*>/g, " ");
    } while (text !== previous);
    return text.replace(/&nbsp;/g, " ");
  }
  if (typeof value === "object") {
    const own = typeof value.text === "string" ? value.text : "";
    const kids = Array.isArray(value.content) ? value.content.map(plainText).join(" ") : "";
    return `${own} ${kids}`;
  }
  return "";
}

/**
 * Words in a stem that point at something drawn: "Identify the stitch shown in
 * Figure 5", "Study the diagram", "the table below". A question worded like
 * that is only answerable with its picture, and the daily runner draws none —
 * so it is refused even when the question itself carries no picture, because
 * the picture may have lived on a shared section of its paper (the bank keeps
 * no passage) or never been attached at all.
 *
 * Deliberately broad. A false match only keeps one question off the daily
 * quiz; a missed one shows a child a question about a picture that is not
 * there. "the table" alone is NOT a match ("set the table" is Home Economics).
 */
const FIGURE_REFERENCE_PATTERNS = Object.freeze([
  // "Figure 5", "Fig. 2", "fig 3", "Figure (4)"
  /\bfig(?:ure)?\.?\s*\(?\s*\d+/i,
  // "the diagram", "this picture", "the following graphs", "the map"
  /\b(?:the|this|these|following|given)\s+(?:diagrams?|pictures?|figures?|illustrations?|drawings?|photographs?|photos?|sketch(?:es)?|graphs?|charts?|maps?)\b/i,
  // "the diagram below", "table above", "pictures shown"
  /\b(?:diagrams?|pictures?|figures?|illustrations?|drawings?|photographs?|photos?|images?|sketch(?:es)?|graphs?|charts?|maps?|tables?)\s+(?:below|above|provided|shown|given)\b/i,
  // "shown below", "drawn above", "illustrated here"
  /\b(?:shown|drawn|illustrated|pictured)\s+(?:below|above|here|opposite)\b/i,
]);

/** Does this question's stem point at a figure, diagram, picture or map? */
function refersToFigure(question) {
  const text = plainText(stemOf(question)).replace(/\s+/g, " ");
  return FIGURE_REFERENCE_PATTERNS.some((re) => re.test(text));
}

/** A table typed INSIDE the stem: HTML, a Tiptap doc, or a stringified one. */
function hasInlineTable(question) {
  return [question?.text, question?.textJSON].some((value) => {
    const stored = wireText(value);
    return /<table\b/i.test(stored) || /"type"\s*:\s*"table"/.test(stored);
  });
}

/** Any option that is a picture rather than words. Empty slots are not. */
function hasOptionMedia(optionMedia) {
  if (!optionMedia || typeof optionMedia !== "object") return false;
  return Object.values(optionMedia).some((m) => {
    if (!m) return false;
    if (typeof m !== "object") return true;
    return ["imageUrl", "url", "src", "diagram", "imageDiagram", "libraryKey"].some((k) => Boolean(m[k]));
  });
}

/**
 * Why the daily runner could not draw this question, or null when it can.
 *
 * The runner draws a stem and lettered options and nothing else, so anything
 * the question leans on beyond those — a passage, a tick page, a picture, a
 * table, a shared instruction, or words that point at a figure — refuses it.
 * Shared by past-paper questions and approved bank rows: both reach the same
 * runner.
 */
function undrawableReason(question) {
  const q = question && typeof question === "object" ? question : {};
  if (q.passageId) return "passage";
  // A bank question holds the map or passage it shared (src/utils/bankSharedPart.js).
  if (q.passage && typeof q.passage === "object" && q.passage.type !== "doc") return "passage";
  if (q.tickPage) return "tick_page";
  if (q.imageUrl || q.imageDiagram || (Array.isArray(q.images) && q.images.length)) return "image";
  if (hasOptionMedia(q.optionMedia)) return "option_media";
  if (hasTable(q.tableData) || hasInlineTable(q)) return "table";
  if (Array.isArray(q.subParts) && q.subParts.length) return "sub_parts";
  for (const f of STIMULUS_TEXT_FIELDS) {
    if (hasContent(q[f])) return "stimulus";
  }
  for (const f of STIMULUS_DOC_FIELDS) {
    if (hasContent(q[f])) return "stimulus";
  }
  // An inline picture inside the stem itself.
  if (typeof q.text === "string" && /<img\b/i.test(q.text)) return "image";
  if (q.textJSON && JSON.stringify(q.textJSON).includes("\"image\"")) return "image";
  if (refersToFigure(q)) return "figure_reference";
  return null;
}

/** Question types a learner answers by tapping one option, as the bank spells them. */
const TAPPABLE_TYPES = new Set([
  "mcq", "multiple_choice", "tf", "true_false", "truefalse", "true-false",
]);

/** Why a learner could not answer this by tapping an option, or null when they can. */
function unanswerableReason(q) {
  const options = Array.isArray(q.options) ? q.options : [];
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) return "option_count";
  if (!options.every(hasContent)) return "blank_option";
  if (keyIndex(q.correctAnswer, options.length) === null) return "no_key";
  return null;
}

/**
 * May this past-paper question be served in the daily runner?
 *
 * Returns `{ok: true}` or `{ok: false, reason}`. The reason is for the
 * console and the tests; a learner never sees it.
 */
function dailyEligibility(question) {
  const q = question && typeof question === "object" ? question : null;
  if (!q) return {ok: false, reason: "not_a_question"};
  if (String(q.type || "mcq") !== "mcq") return {ok: false, reason: "not_mcq"};
  if (q.requiresReview === true) return {ok: false, reason: "needs_review"};
  if (!hasContent(stemOf(q))) return {ok: false, reason: "no_stem"};

  const reason = unanswerableReason(q) || undrawableReason(q);
  return reason ? {ok: false, reason} : {ok: true};
}

/**
 * May this approved BANK row be served in the daily runner?
 *
 * The bank also approves short-answer, fill-in and other written questions.
 * The runner only offers lettered options to tap, so a row must be a multiple
 * choice or true/false question whose options and key it can use; anything
 * else reaches a learner as a question with nothing to press. `row` is the Firestore doc (its `hasDiagram` is the
 * capture-time flag), `question` the parsed JSON `data`. A row whose data will
 * not parse is refused: the loaders would drop it later anyway.
 */
function bankRowEligibility(row, question) {
  if (!question || typeof question !== "object") return {ok: false, reason: "unreadable"};
  if (!TAPPABLE_TYPES.has(String(question.type || "mcq"))) return {ok: false, reason: "not_mcq"};
  if (!hasContent(stemOf(question))) return {ok: false, reason: "no_stem"};
  if (row && row.hasDiagram === true) return {ok: false, reason: "image"};
  if (Array.isArray(question.diagramLabels) && question.diagramLabels.length) {
    return {ok: false, reason: "image"};
  }
  const reason = undrawableReason(question) || unanswerableReason(question);
  return reason ? {ok: false, reason} : {ok: true};
}

/** How many of a paper's questions are free. Mirrors paperQuizFns' read. */
function freeSetLimit(paper) {
  const declared = Number(paper?.freeSet?.toQuestion);
  return Number.isFinite(declared) && declared > 0 ? Math.floor(declared) : DEFAULT_FREE_TO_QUESTION;
}

/**
 * Published papers for one grade, from `pastPapersIndex/published.papers`.
 * A paper with no attached quiz has nothing to draw from.
 */
function papersForGrade(indexPapers, grade) {
  const want = gradeKey(grade);
  if (!want) return [];
  return (Array.isArray(indexPapers) ? indexPapers : [])
      .filter((p) => p && p.id && p.quizId && gradeKey(p.grade) === want)
      .filter((p) => !p.quizStatus || p.quizStatus === "attached");
}

/** A short, honest label for where a question came from: "2019 paper". */
function sourceLabel(paper) {
  const year = Number(paper?.year);
  const bits = [];
  if (Number.isInteger(year) && year > 1900) bits.push(String(year));
  if (paper?.specimen) bits.push("specimen");
  bits.push("past paper");
  return bits.join(" ");
}

/**
 * Turn one paper's questions into pool rows.
 *
 * `questions` arrive in paper order (`order asc`); the free set is the first
 * N of them, counted the same way the paper quiz bounds practice.
 */
function poolRowsForPaper({paper, quizId, questions, normalizeSubject}) {
  const limit = freeSetLimit(paper);
  const subject = normalizeSubject ? normalizeSubject(paper?.subject) : String(paper?.subject || "");
  if (!subject) return [];
  const rows = [];
  (Array.isArray(questions) ? questions : []).slice(0, limit).forEach((q) => {
    if (!q || !q.id) return;
    if (!dailyEligibility(q).ok) return;
    rows.push({
      id: pastPaperQuestionId(quizId, q.id),
      subject,
      difficulty: q.difficulty || "",
      topic: String(q.topic || "").trim(),
      grade: gradeKey(paper?.grade),
      source: "past_paper",
    });
  });
  return rows;
}

/**
 * A past-paper question in the shape `parseBankRow` produces for a bank row,
 * so the loaders downstream treat both sources alike: `raw` carries the
 * metadata, `question` the content and the key.
 *
 * `mayShowProse` is the explanation gate's predicate, passed in so this
 * module stays CommonJS and import-free: an approved `why` is the
 * explanation; otherwise the question's own legacy `explanation` (shown on the
 * paper quiz's results too) is.
 */
function toBankShape({question, paper, mayShowProse}) {
  const q = question || {};
  const options = Array.isArray(q.options) ? q.options : [];
  const approvedWhy = typeof mayShowProse === "function" && mayShowProse(q) && hasContent(q.why)
    ? q.why
    : "";
  const explanation = approvedWhy ||
    (hasContent(q.explanationJSON) ? q.explanationJSON : (q.explanation || ""));
  return {
    raw: {
      subject: paper?.subject || "",
      difficulty: q.difficulty || "",
      topic: q.topic || "",
      source: sourceLabel(paper),
    },
    question: {
      type: "mcq",
      text: wireText(stemOf(q)),
      options,
      correctAnswer: keyIndex(q.correctAnswer, options.length),
      explanation: wireText(explanation),
      marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
    },
  };
}

module.exports = {
  PAST_PAPER_ID_PREFIX,
  DEFAULT_FREE_TO_QUESTION,
  pastPaperQuestionId,
  parsePastPaperQuestionId,
  isPastPaperQuestionId,
  gradeKey,
  hasContent,
  stemOf,
  wireText,
  keyIndex,
  plainText,
  refersToFigure,
  undrawableReason,
  dailyEligibility,
  bankRowEligibility,
  freeSetLimit,
  papersForGrade,
  sourceLabel,
  poolRowsForPaper,
  toBankShape,
};
