/**
 * Topic quizzes — the pure half of the index builder.
 *
 * A topic quiz is ten questions on one topic ("Grade 7 Science: Plants")
 * drawn from several years of past papers. The questions are the papers'
 * own, read straight from `quizzes/{quizId}/questions/{qid}` and shown
 * exactly as printed. Nothing here copies, rewrites or re-keys a question:
 * the index only records WHERE each tagged question lives.
 *
 * ── Where a question's topic comes from ──────────────────────────────────
 *
 * The question's own `topic` field, the one the Quiz Editor already sets
 * (per question, or with the bulk Topic/Subtopic tool). The past-paper
 * importer leaves it blank, so an untagged paper contributes nothing until
 * an admin tags it. Topic names are grouped case- and space-insensitively,
 * so "Plants", "plants " and "PLANTS" are one topic, shown with the
 * spelling used most often.
 *
 * ── What gets written ────────────────────────────────────────────────────
 *
 *   topicQuizIndex/catalog            the list the /topics hub renders
 *   topicQuizIndex/{grade}_{subject}  every topic's question references
 *
 * Both are rebuilt wholesale by topicQuizIndex.js (admin SDK) and are
 * public-read, no client writes — the same pattern as pastPapersIndex.
 *
 * ── Which questions qualify ──────────────────────────────────────────────
 *
 * Multiple choice with a key, not flagged for review, and able to stand on
 * its own. A question that leans on a passage, a shared instruction, a
 * scanned tick page or sub-parts is left out, because a topic quiz pulls it
 * away from the page that gives it meaning. Pictures and tables stay in:
 * the paper-quiz runner draws them.
 *
 * Only quizzes that are both published and publicAccess are indexed, so
 * every reference in the index is one the rules let any visitor read.
 *
 * Plain CommonJS with no Firebase import, so the test can run it with
 * plain node.
 */

"use strict";

const {
  gradeKey,
  hasContent,
  stemOf,
  keyIndex,
  freeSetLimit,
  sourceLabel,
} = require("../dailyQuiz/pastPaperPoolCore");

const CATALOG_DOC_ID = "catalog";
/** A topic needs this many usable questions before it is offered. */
const MIN_TOPIC_QUESTIONS = 5;
/** The quiz length the learner page asks for. */
const TOPIC_QUIZ_LENGTH = 10;
/**
 * Refs kept per topic. A topic doc stays far below Firestore's 1 MB limit
 * even at this cap (about 80 bytes a ref).
 */
const MAX_REFS_PER_TOPIC = 400;

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;
const CONTEXT_TEXT_FIELDS = Object.freeze(["passage", "sharedInstruction", "diagramText"]);
const CONTEXT_DOC_FIELDS = Object.freeze(["passageJSON", "sharedInstructionJSON"]);

/** "Plants ", "plants" → "plants". Empty for a blank topic. */
function topicKey(label) {
  return String(label ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[^a-z0-9 &'()-]/g, "")
      .trim()
      .replace(/ /g, "-")
      .slice(0, 80);
}

/** The label as an admin typed it, tidied of stray spaces. */
function topicLabel(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
}

/** "Integrated Science" → "integrated-science". */
function subjectSlug(subject) {
  return String(subject ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
}

function indexDocId(grade, subject) {
  const g = gradeKey(grade);
  const s = subjectSlug(subject);
  return g && s ? `${g}_${s}` : "";
}

/** Can this question be served on its own in a topic quiz? */
function topicEligibility(question) {
  const q = question && typeof question === "object" ? question : null;
  if (!q) return {ok: false, reason: "not_a_question"};
  if (!topicKey(q.topic)) return {ok: false, reason: "no_topic"};
  if (String(q.type || "mcq") !== "mcq") return {ok: false, reason: "not_mcq"};
  if (q.requiresReview === true) return {ok: false, reason: "needs_review"};
  if (!hasContent(stemOf(q))) return {ok: false, reason: "no_stem"};
  const options = Array.isArray(q.options) ? q.options : [];
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
    return {ok: false, reason: "option_count"};
  }
  if (keyIndex(q.correctAnswer, options.length) === null) return {ok: false, reason: "no_key"};
  if (q.passageId) return {ok: false, reason: "passage"};
  if (q.tickPage) return {ok: false, reason: "tick_page"};
  if (Array.isArray(q.subParts) && q.subParts.length) return {ok: false, reason: "sub_parts"};
  for (const f of CONTEXT_TEXT_FIELDS) {
    if (hasContent(q[f])) return {ok: false, reason: "context"};
  }
  for (const f of CONTEXT_DOC_FIELDS) {
    if (hasContent(q[f])) return {ok: false, reason: "context"};
  }
  return {ok: true};
}

/**
 * Turn the published papers and their questions into the index docs.
 *
 * @param {Array<{paper: object, quiz: object, questions: object[]}>} entries
 *   `questions` in paper order (by `order`), each `{id, ...data}`.
 * @param {(s: string) => string} normalizeSubject
 * @returns {{catalog: object, docs: Map<string, object>, skipped: object}}
 */
function buildTopicIndex(entries, normalizeSubject = (s) => String(s || "").trim()) {
  // docId → { grade, subject, topics: Map<key, {labels: Map, refs: []}> }
  const groups = new Map();
  const skipped = {};

  for (const entry of Array.isArray(entries) ? entries : []) {
    const paper = entry?.paper;
    const quiz = entry?.quiz;
    if (!paper || !quiz || !paper.quizId) continue;
    if (paper.status && paper.status !== "published") continue;
    if (quiz.isPublished !== true || quiz.publicAccess !== true) continue;
    const subject = normalizeSubject(paper.subject);
    if (quiz.subject && normalizeSubject(quiz.subject) !== subject) continue;
    const grade = gradeKey(paper.grade);
    const docId = indexDocId(grade, subject);
    if (!docId) continue;

    const limit = freeSetLimit(paper);
    const source = sourceLabel(paper);
    const year = Number(paper.year) || 0;
    const questions = Array.isArray(entry.questions) ? entry.questions : [];

    questions.forEach((q, i) => {
      if (!q || !q.id) return;
      const verdict = topicEligibility(q);
      if (!verdict.ok) {
        skipped[verdict.reason] = (skipped[verdict.reason] || 0) + 1;
        return;
      }
      if (!groups.has(docId)) groups.set(docId, {grade, subject, topics: new Map()});
      const group = groups.get(docId);
      const key = topicKey(q.topic);
      if (!group.topics.has(key)) group.topics.set(key, {labels: new Map(), refs: []});
      const topic = group.topics.get(key);
      const label = topicLabel(q.topic);
      topic.labels.set(label, (topic.labels.get(label) || 0) + 1);
      topic.refs.push({
        quizId: String(paper.quizId),
        id: String(q.id),
        n: i + 1,
        free: i + 1 <= limit,
        year,
        source,
      });
    });
  }

  const docs = new Map();
  const catalogGrades = new Map();
  for (const [docId, group] of groups) {
    const topics = [];
    for (const [key, t] of group.topics) {
      if (t.refs.length < MIN_TOPIC_QUESTIONS) continue;
      // The spelling used most often wins. A tie goes to the capitalised
      // spelling, then alphabetical, so the label does not flicker between
      // rebuilds.
      const capital = (l) => (/^[A-Z]/.test(l) ? 0 : 1);
      const label = [...t.labels.entries()]
          .sort((a, b) => b[1] - a[1] || capital(a[0]) - capital(b[0]) || a[0].localeCompare(b[0]))[0][0];
      const refs = t.refs
          .slice()
          .sort((a, b) => b.year - a.year || a.quizId.localeCompare(b.quizId) || a.n - b.n)
          .slice(0, MAX_REFS_PER_TOPIC);
      topics.push({
        key,
        label,
        count: refs.length,
        freeCount: refs.filter((r) => r.free).length,
        papers: new Set(refs.map((r) => r.quizId)).size,
        refs,
      });
    }
    if (!topics.length) continue;
    topics.sort((a, b) => a.label.localeCompare(b.label));
    docs.set(docId, {grade: group.grade, subject: group.subject, slug: subjectSlug(group.subject), topics});

    if (!catalogGrades.has(group.grade)) catalogGrades.set(group.grade, []);
    catalogGrades.get(group.grade).push({
      subject: group.subject,
      slug: subjectSlug(group.subject),
      topics: topics.map(({key, label, count, freeCount, papers}) => ({key, label, count, freeCount, papers})),
    });
  }

  const grades = [...catalogGrades.entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]))
      .map(([grade, subjects]) => ({
        grade,
        subjects: subjects.sort((a, b) => a.subject.localeCompare(b.subject)),
      }));

  return {catalog: {grades}, docs, skipped};
}

module.exports = {
  CATALOG_DOC_ID,
  MIN_TOPIC_QUESTIONS,
  TOPIC_QUIZ_LENGTH,
  MAX_REFS_PER_TOPIC,
  topicKey,
  topicLabel,
  subjectSlug,
  indexDocId,
  topicEligibility,
  buildTopicIndex,
};
