/**
 * SBA task schema validator.
 *
 * One ECZ-compliant School Based Assessment task: header (subject / grade /
 * task type / Bloom levels / marks), administration instructions, an optional
 * stimulus (passage, data table, diagram description, experiment method…),
 * sub-task questions with model answers + per-step mark allocation, and a
 * marking scheme whose shape follows the task's marking style (answer key,
 * oral observation sheet, method marks, experiment/project rubric, competence
 * or criteria rubric).
 *
 * Permissive by design — like rubricSchema, it normalises a best-effort AI
 * payload rather than rejecting it, so a teacher always gets something to edit.
 */

const {isAllowedSbaDiagram, clampDiagramParams} = require("./sbaDiagrams");

const SCHEMA_VERSION = "1.0";

const ALLOWED_MARKING_STYLES = new Set([
  "answer_key", "oral_observation", "method_marks",
  "experiment_rubric", "project_rubric", "competence_rubric", "criteria_rubric",
]);

// Two vocabularies, one field: the primary (Grades 5–7) tasks use the original
// Bloom names; the secondary (Forms 2–3) tasks use the REVISED taxonomy the
// ECSEOL schemes are written in. A level from either is kept.
const ALLOWED_BLOOM = new Set([
  "Knowledge", "Comprehension", "Application", "Analysis", "Synthesis", "Evaluation",
  "Remembering", "Understanding", "Applying", "Analysing", "Evaluating", "Creating",
]);

function str(v) { return typeof v === "string" ? v.trim() : ""; }
function isNonEmptyString(v) { return typeof v === "string" && v.trim().length > 0; }
function nonNegInt(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
}

function normalizeMarkAllocation(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m === "object")
    .map((m) => ({
      description: str(m.description),
      marks: nonNegInt(m.marks),
    }))
    .filter((m) => m.description);
}

// A question may carry a deterministic library figure ({libraryKey, params})
// drawn from the shared diagram catalog — a maths shape, a science apparatus,
// a graph the learner reads off, etc. Anything off the allowlist is dropped.
function normalizeDiagram(raw) {
  if (!raw || typeof raw !== "object" || !isAllowedSbaDiagram(raw.libraryKey)) {
    return null;
  }
  return {libraryKey: raw.libraryKey, params: clampDiagramParams(raw.params)};
}

const PART_LETTERS = "abcdefghij";
const ANSWER_SPACES = new Set(["lines", "working", "drawing", "none"]);

/**
 * A `{headers, rows}` table, every cell a string. Firestore cannot hold an
 * array of arrays, so each row is stored as `{cells: [...]}`.
 */
function normalizeTable(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.rows)) return null;
  const cell = (v) => (v === null || v === undefined ? "" : String(v).trim().slice(0, 300));
  const cells = (row) => (Array.isArray(row) ? row :
    Array.isArray(row?.cells) ? row.cells : []).map(cell).slice(0, 7);
  const headers = (Array.isArray(raw.headers) ? raw.headers : []).map(cell).slice(0, 7);
  const rows = raw.rows.map(cells).filter((r) => r.length).slice(0, 24);
  const width = Math.max(headers.length, ...rows.map((r) => r.length), 0);
  if (width < 2 || rows.length === 0) return null;
  return {headers, rows: rows.map((r) => ({cells: r}))};
}

function normalizeParts(raw) {
  if (!Array.isArray(raw)) return [];
  const parts = raw.filter((p) => p && typeof p === "object").map((p) => {
    const out = {
      prompt: str(p.prompt).replace(/^\(?[a-j]\)\s+/i, ""),
      marks: nonNegInt(p.marks),
      answer: str(p.answer),
      markAllocation: normalizeMarkAllocation(p.markAllocation),
    };
    if (ANSWER_SPACES.has(p.answerSpace)) out.answerSpace = p.answerSpace;
    const table = normalizeTable(p.table);
    if (table) out.table = table;
    return out;
  }).filter((p) => p.prompt).slice(0, PART_LETTERS.length);
  return parts;
}

/**
 * One part is not a part: its words are the end of the question. "Mwape had
 * K20." with a single part "What change did he get?" is one question.
 */
function foldSinglePart(q) {
  const given = normalizeParts(q.parts);
  if (given.length !== 1) return {...q, parts: given};
  const [only] = given;
  return {
    ...q,
    parts: [],
    prompt: [str(q.prompt), only.prompt].filter(Boolean).join(" "),
    marks: only.marks || q.marks,
    answer: only.answer || q.answer,
    markAllocation: only.markAllocation.length ? only.markAllocation : q.markAllocation,
    answerSpace: only.answerSpace || q.answerSpace,
    table: q.table || only.table,
  };
}

const tableAsText = (table) => [
  `| ${(table.headers.length ? table.headers : table.rows[0].cells.map(() => "")).join(" | ")} |`,
  ...table.rows.map((r) => `| ${r.cells.map((c) => c || "______").join(" | ")} |`),
].join("\n");

/**
 * The question again as plain text. Phones that have not been updated read only
 * `prompt` and `answer`, and must still show the parts and the table.
 */
function asPlainText(q) {
  const lines = [q.stem];
  if (q.table) lines.push(tableAsText(q.table));
  q.parts.forEach((p, i) => {
    lines.push(`(${PART_LETTERS[i]}) ${p.prompt}${p.marks ? ` [${p.marks}]` : ""}`);
    if (p.table) lines.push(tableAsText(p.table));
  });
  return lines.filter(Boolean).join("\n");
}

function normalizeQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q) => q && typeof q === "object")
    .map(foldSinglePart)
    .map((q, i) => {
      const out = {
        number: nonNegInt(q.number) || i + 1,
        prompt: str(q.prompt),
        marks: nonNegInt(q.marks),
        answer: str(q.answer),
        markAllocation: normalizeMarkAllocation(q.markAllocation),
      };
      const diagram = normalizeDiagram(q.diagram);
      if (diagram) out.diagram = diagram;
      const section = str(q.section);
      if (section) out.section = section;
      if (ANSWER_SPACES.has(q.answerSpace)) out.answerSpace = q.answerSpace;
      const table = normalizeTable(q.table);
      const {parts} = q;
      if (table || parts.length) {
        out.stem = out.prompt;
        if (table) out.table = table;
        if (parts.length) {
          out.parts = parts;
          // The parts are what is printed and marked; a stem total that
          // disagrees with them is the mistake.
          if (parts.every((p) => p.marks)) out.marks = parts.reduce((s, p) => s + p.marks, 0);
          if (parts.some((p) => p.answer)) {
            out.answer = parts.map((p, k) => `(${PART_LETTERS[k]}) ${p.answer}`).join("\n");
          }
        }
        out.prompt = asPlainText({stem: out.stem, table, parts});
      }
      return out;
    })
    .filter((q) => q.prompt);
}

function normalizeCriteria(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === "object")
    .map((c) => ({
      name: str(c.name),
      maxMarks: nonNegInt(c.maxMarks),
      descriptor: str(c.descriptor),
    }))
    .filter((c) => c.name);
}

/**
 * Which half of a task with both questions and a rubric carries its marks.
 * An experiment's follow-up questions are scored by the ECZ rubric, not on top
 * of it, so when the rubric is the half that adds up the questions lose theirs.
 */
function settleMarks(task, asked) {
  const {questions, markingScheme, header} = task;
  const fromQuestions = questions.reduce((s, q) => s + q.marks, 0);
  const fromCriteria = markingScheme.criteria.reduce((s, c) => s + c.maxMarks, 0);
  if (!questions.length || !fromCriteria || fromQuestions === asked || fromCriteria !== asked) return task;
  for (const q of questions) {
    q.marks = 0;
    q.markAllocation = q.markAllocation.map((m) => ({...m, marks: 0}));
    for (const p of q.parts || []) {
      p.marks = 0;
      p.markAllocation = p.markAllocation.map((m) => ({...m, marks: 0}));
    }
    if (q.parts || q.table) q.prompt = asPlainText({stem: q.stem, table: q.table, parts: q.parts || []});
  }
  header.totalMarks = asked;
  return task;
}

function validateSbaTask(input) {
  const errors = [];
  if (!input || typeof input !== "object") {
    return {ok: false, errors: ["Top-level payload must be an object."]};
  }

  // ── header ───────────────────────────────────────────────────
  const h = input.header || {};
  const bloomLevels = Array.isArray(h.bloomLevels) ?
    h.bloomLevels.map(str).filter((b) => ALLOWED_BLOOM.has(b)) : [];
  const outcomeRefs = Array.isArray(h.outcomeRefs) ?
    h.outcomeRefs.map(str).filter(Boolean).slice(0, 12) : [];

  // Secondary tasks name the Element of Construct they assess and the key
  // competences they exercise; primary tasks leave both empty.
  const keyCompetences = Array.isArray(h.keyCompetences) ?
    h.keyCompetences.map(str).filter(Boolean).slice(0, 6) : [];

  const header = {
    title: str(h.title),
    schoolName: str(h.schoolName),
    subject: str(h.subject),
    grade: str(h.grade),
    taskType: str(h.taskType),
    component: str(h.component),
    skill: str(h.skill),
    term: str(h.term),
    duration: str(h.duration),
    totalMarks: nonNegInt(h.totalMarks),
    bloomLevels,
    outcomeRefs,
    eoc: str(h.eoc),
    keyCompetences,
  };
  if (!header.title) errors.push("header.title is required");
  if (!header.taskType) errors.push("header.taskType is required");

  // ── marking scheme ───────────────────────────────────────────
  const ms = input.markingScheme || {};
  const style = ALLOWED_MARKING_STYLES.has(ms.style) ? ms.style : "answer_key";
  const markingScheme = {
    style,
    notes: str(ms.notes),
    criteria: normalizeCriteria(ms.criteria),
  };

  const questions = normalizeQuestions(input.questions);

  // A task is only useful if it can be administered and marked: it needs
  // either gradeable questions or a marking rubric (oral/practical tasks have
  // no written questions — the observation/criteria rows ARE the task).
  if (questions.length === 0 && markingScheme.criteria.length === 0) {
    errors.push("Task needs either questions or marking criteria.");
  }

  // ── total marks: trust the components over a possibly-stale header ─
  const questionMarks = questions.reduce((s, q) => s + q.marks, 0);
  const criteriaMarks = markingScheme.criteria.reduce((s, c) => s + c.maxMarks, 0);
  const computed = questionMarks || criteriaMarks;
  // New-curriculum rubric tasks: the rubric's raw total may legitimately differ
  // from the task's computed marks (weighting formula: raw ÷ rubric total ×
  // task marks). `header.rubricTotal` records that raw total so the computed
  // marks stay the headline figure instead of being overwritten by it.
  const rubricTotal = nonNegInt(h.rubricTotal);
  const keepsWeighting = questions.length === 0 && rubricTotal > 0 &&
    rubricTotal === criteriaMarks && header.totalMarks > 0;
  if (computed > 0 && header.totalMarks !== computed && !keepsWeighting) {
    header.totalMarks = computed;
  }
  if (keepsWeighting && rubricTotal !== header.totalMarks) header.rubricTotal = rubricTotal;

  const value = {
    schemaVersion: SCHEMA_VERSION,
    header,
    // `instructions` is LEARNER-facing — printed on the task paper.
    instructions: str(input.instructions),
    // `administration` is TEACHER-facing — how to set up / run the task. It is
    // NOT printed on the learner's paper; it lives in the marking scheme.
    administration: str(input.administration),
    stimulus: str(input.stimulus),
    questions,
    markingScheme,
  };

  const stimulusDiagram = normalizeDiagram(input.stimulusDiagram);
  if (stimulusDiagram) value.stimulusDiagram = stimulusDiagram;

  return errors.length === 0 ?
    {ok: true, value} :
    {ok: false, errors, value};
}

module.exports = {SCHEMA_VERSION, validateSbaTask, settleMarks, ALLOWED_MARKING_STYLES};
