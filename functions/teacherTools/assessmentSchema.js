/**
 * Assessment schema validator — same style as worksheetSchema.js. A formal,
 * graded test: sections of marked questions plus a marking scheme / answer
 * key. Heavier than a worksheet (marks, marking guide per question).
 */

const {normalizeBloom} = require("./bloomTaxonomy");
const {ACTIVITIES} = require("./assessmentBands");

const ACTIVITY_IDS = new Set(ACTIVITIES.map((a) => a.id));

/**
 * Keep a question's ACTIVITY identity when it is one the registry knows;
 * otherwise fall back to the render type, which is what a plain question's
 * activity genuinely is. Never throws and never drops the question — an
 * unrecognised label must not make a paper unopenable.
 */
/** The four blueprint difficulty tiers; anything else becomes null. */
const DIFFICULTY_TIER_SET = new Set([
  "recall", "understanding", "analysis", "challenge",
]);

function normalizeTier(value) {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (DIFFICULTY_TIER_SET.has(raw)) return raw;
  // The studio's own easy/medium/hard vocabulary, folded onto the tiers so a
  // hand-tagged question and a generated one compare.
  if (raw === "easy") return "recall";
  if (raw === "medium") return "understanding";
  if (raw === "hard") return "analysis";
  return null;
}

function normalizeActivityType(value, renderType) {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (ACTIVITY_IDS.has(raw)) return raw;
  return String(renderType || "") || null;
}

// v1.4 → v1.5: each question carries two OPTIONAL tags — `topic` (the
// curriculum topic it assesses) and `bloomLevel` (its cognitive demand). They
// let a multi-topic paper be verified for topic mixing + Bloom variety and
// let the deterministic quality checker re-order clustered papers. Both
// default to null so pre-1.5 payloads and clients are unaffected.
// v1.5 → v1.6: first-class fill_blanks questions (statements[] + wordBank[]).
// Pre-1.6 payloads (no fill_blanks questions) validate unchanged. Malformed
// fill_blanks (no valid statements / no blanks) degrades to short_answer so
// a stale cached client never sees an unknown type.
const SCHEMA_VERSION = "1.6";

const ALLOWED_TYPES = new Set([
  "multiple_choice",
  "short_answer",
  "structured",
  "calculation",
  "true_false",
  "essay",
  "matching",
  "fill_blanks",
]);

// Visual question support (v1.4). A question may carry a structured `visual`
// describing a figure the studio generates and renders. The legacy string
// `diagram` is still honoured (treated as a stem_figure) so older payloads
// and cached generations are unaffected.
const {isAllowedShape, clampShapeParams} = require("./assessmentShapes");

const VISUAL_KINDS = new Set([
  "stem_figure",      // one illustrative drawing above the question
  "labelled_figure",  // a figure whose parts are named (labels[])
  "option_images",    // an MCQ whose options A-D are each a drawing
  "shape",            // an EXACT library figure (maths shape/graph) on the stem
  "shape_options",    // an MCQ whose options A-D are each a library shape
]);
const VISUAL_MODES = new Set(["labeled", "identify"]);

// Validate one library-shape spec ({libraryKey, params}) against the allowlist.
function normalizeShape(raw) {
  if (!raw || typeof raw !== "object" || !isAllowedShape(raw.libraryKey)) {
    return null;
  }
  return {libraryKey: raw.libraryKey, params: clampShapeParams(raw.params)};
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}
/**
 * A bounded list of trimmed strings. Used for the per-item marking points and
 * distractor rationales — capped so a runaway model response cannot bloat a
 * saved paper, and silently empty rather than throwing when absent.
 */
function strList(value, maxItems, maxLen) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const entry of value) {
    const clean = String(entry == null ? "" : entry).trim().slice(0, maxLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function str(v, max) {
  return isNonEmptyString(v) ? String(v).trim().slice(0, max) : "";
}
function isPositiveNumber(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}
function isNonNegativeNumber(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

// ── Fill-in-blanks helpers (v1.6) ─────────────────────────────────────────
// Mirrors fillBlanks.js on the client (src/utils/fillBlanks.js). Kept as an
// inline CJS copy here because functions/ is CJS and src/ is ESM — they can't
// share a module at runtime. The BLANK_RE is intentionally identical.

// Any run of 2+ underscores counts as one blank.
function countBlanks(text) {
  const m = String(text || "").match(/_{2,}/g);
  return m ? m.length : 0;
}

// Normalise one AI-emitted statement into the canonical { text, answers }
// shape the studio (and fillBlanks.js) expects. The AI emits either
// { text, answer: string } (one answer, one blank) or { text, answers: [] }.
// Answers are aligned to blanks left-to-right; extra slots are trimmed and
// missing slots are left as empty strings (the teacher fills them in).
function normalizeFillStatement(raw) {
  const text = str(raw && raw.text, 2000);
  const blanks = countBlanks(text);
  const rawAnswers = Array.isArray(raw && raw.answers) ? raw.answers :
    ((raw && raw.answer != null) ? [String(raw.answer)] : []);
  const answers = [];
  for (let i = 0; i < blanks; i++) {
    answers.push(str(rawAnswers[i], 200));
  }
  return {text, answers};
}

const OPTION_LETTERS = "ABCDEFGH".split("");

// Strip a letter prefix the model baked into an MCQ option ("A. digestive
// system" at index 0). The studio renderers add their own A/B/C/D label, so a
// stored prefix printed twice ("A. A. digestive system"). Only strips when the
// leading letter matches the slot and is followed by a delimiter, so genuine
// options like "Arteries" or "A car is faster" are never touched.
function stripOptionLabel(value, index) {
  const expected = OPTION_LETTERS[index];
  if (!expected || typeof value !== "string") return value;
  const m = value.match(/^\s*([A-Za-z])\s*[.):\-–—]\s+/);
  if (m && m[1].toUpperCase() === expected) return value.slice(m[0].length).trim();
  return value;
}

// Strip a leading "SECTION A:" / "PART 1 —" label from a section title. The
// renderers always print "Section <letter> — <title>", so a baked-in label
// produced "Section A — SECTION A: Multiple choice". A real title such as
// "Sections of a plant" is left alone (no label delimiter).
function stripSectionLabel(title) {
  const t = String(title || "").trim();
  if (!t) return "";
  const labelled = t.match(
      /^(?:section|part)\b\s*(?:[a-z]|[ivx]{1,4}|\d{1,3})?\s*[:.)\-–—]+\s*(.*)$/i,
  );
  if (labelled) return labelled[1].trim();
  if (/^(?:section|part)\b\s*(?:[a-z]|[ivx]{1,4}|\d{1,3})?\s*$/i.test(t)) return "";
  return t;
}

// Some generations stuffed a whole name/date/marks header into the cover
// instructions — before the instruction ("NAME: ___ DATE: ___ TOTAL MARKS: ___
// INSTRUCTIONS: Answer ALL questions.") or after it ("INSTRUCTIONS: Answer all
// the questions. NAME: ___ DATE: ___ TOTAL MARKS: ___", seen on a Reception
// paper in 2026-12). Either way they printed twice, because the paper already
// draws those fields, and a leading "Instructions:" label printed inside a box
// that is already headed INSTRUCTIONS. So: drop every field label that is
// followed only by a blank (underscores, dots or nothing), then drop a leading
// "Instructions:" label. Prose is never touched — "Write your name at the top"
// has no colon-and-blank, so it stays.
const FIELD_LABEL =
  "(?:(?:pupil|learner|candidate)'?s?\\s+)?(?:name|date|class|grade|school|total\\s+marks|marks|score|stream)";
// A label, its colon, and a BLANK: a run of underscores/dots (optionally
// "/ 20" after it), or nothing at all before the next label or the end.
const FIELD_BLANK_RE = new RegExp(
    `\\b${FIELD_LABEL}\\s*:\\s*(?:[_.…]{2,}(?:\\s*\\/\\s*\\d+)?|(?=\\s*${FIELD_LABEL}\\s*:)|$)`,
    "gi",
);

function cleanCoverInstructions(text) {
  let t = String(text || "").trim();
  if (!t) return "";
  t = t.replace(FIELD_BLANK_RE, " ");
  // Leading "Instructions:" label — the box is already headed INSTRUCTIONS.
  t = t.replace(/^\s*instructions?\s*[:\-–—]\s*/i, "");
  // And one that is left mid-text once the fields before it are gone.
  t = t.replace(/^\s*instructions?\s*[:\-–—]\s*/i, "");
  return t.split("\n").map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
      .filter(Boolean).join("\n");
}

// Normalise a question's visual spec. Prefers the structured `visual`, falls
// back to the legacy `diagram` string (a bare stem figure). Always degrades
// gracefully — a malformed visual becomes null rather than throwing. Returns
// one of:
//   { kind: "stem_figure", prompt }
//   { kind: "labelled_figure", prompt, labels[], mode }
//   { kind: "option_images", prompt, options: [{prompt}] }
//   null
function normalizeVisual(q) {
  const raw = q && typeof q.visual === "object" && q.visual ? q.visual : null;
  const legacy = str(q && q.diagram, 500);
  if (!raw) {
    return legacy ? {kind: "stem_figure", prompt: legacy} : null;
  }
  const kind = VISUAL_KINDS.has(raw.kind) ? raw.kind : null;
  const prompt = str(raw.prompt, 500) || legacy;

  if (kind === "shape") {
    // Exact library figure on the stem. Falls back to a drawn stem figure when
    // the libraryKey isn't on the allowlist but a prompt was given.
    const shape = normalizeShape(raw);
    if (shape) return {kind: "shape", ...shape};
    return prompt ? {kind: "stem_figure", prompt} : null;
  }

  if (kind === "shape_options") {
    const options = Array.isArray(raw.options) ?
      raw.options.map(normalizeShape).filter(Boolean).slice(0, 6) : [];
    if (options.length >= 2) return {kind: "shape_options", options};
    return prompt ? {kind: "stem_figure", prompt} : null;
  }

  if (kind === "option_images") {
    const options = Array.isArray(raw.options) ?
      raw.options
          .map((o) => (o && typeof o === "object" ?
            str(o.prompt, 400) : str(o, 400)))
          .filter(Boolean)
          .slice(0, 6) : [];
    // Need at least two pictured options to be a picture-MCQ; otherwise fall
    // back to a stem figure if there's a usable prompt.
    if (options.length < 2) {
      return prompt ? {kind: "stem_figure", prompt} : null;
    }
    return {
      kind: "option_images",
      prompt,
      options: options.map((p) => ({prompt: p})),
    };
  }

  if (!prompt) return null;

  if (kind === "labelled_figure") {
    const labels = Array.isArray(raw.labels) ?
      raw.labels.filter(isNonEmptyString)
          .map((v) => str(v, 80)).slice(0, 8) : [];
    const mode = VISUAL_MODES.has(raw.mode) ? raw.mode : "labeled";
    return {kind: "labelled_figure", prompt, labels, mode};
  }

  // stem_figure, or an unknown kind that still carries a drawable prompt.
  return {kind: "stem_figure", prompt};
}

// Normalise a short-answer question's SUB-PARTS — the "(a) … (b) … (c) …"
// structure under one instruction stem. Each part carries its own sentence,
// marks and model answer. Returns [] when absent/garbage so old payloads are
// unaffected. The (a)(b)(c) label is positional (the studio derives it), so any
// label the model emits is ignored.
function normalizeParts(raw) {
  if (!Array.isArray(raw)) return [];
  const parts = raw
      .filter((p) => p && typeof p === "object")
      .map((p) => {
        const fmt = ["inline", "lines", "none"].includes(p.answerFormat) ?
          p.answerFormat : "inline";
        const marks = isPositiveNumber(Number(p.marks)) ?
          Math.min(99, Math.round(Number(p.marks))) : 1;
        return {
          text: str(p.text || p.prompt, 2000),
          answer: str(p.answer || p.correctAnswer, 1000),
          marks,
          answerFormat: fmt,
        };
      })
      .filter((p) => p.text)
      .slice(0, 12);
  return parts;
}

function validateAssessment(input) {
  const errors = [];
  if (!input || typeof input !== "object") {
    return {ok: false, errors: ["Top-level payload must be an object."]};
  }

  const h = input.header || {};
  const header = {
    title: str(h.title, 200),
    grade: str(h.grade, 20),
    subject: str(h.subject, 60),
    topic: str(h.topic, 200),
    subtopic: str(h.subtopic, 200),
    term: Number.isInteger(Number(h.term)) ? Number(h.term) : null,
    durationMinutes: isPositiveNumber(Number(h.durationMinutes)) ?
      Math.round(Number(h.durationMinutes)) : 40,
    totalMarks: isNonNegativeNumber(Number(h.totalMarks)) ?
      Math.round(Number(h.totalMarks)) : 0,
    instructions: cleanCoverInstructions(str(h.instructions, 1000)) ||
      "Answer ALL questions. Write clearly and show your working.",
  };
  if (!header.title) errors.push("header.title is required");
  if (!header.grade) errors.push("header.grade is required");
  if (!header.subject) errors.push("header.subject is required");
  if (!header.topic) errors.push("header.topic is required");

  let globalQNum = 1;
  let marksFromQuestions = 0;
  const sections = Array.isArray(input.sections) ?
    input.sections
        .filter((s) => s && typeof s === "object")
        .map((s, sIdx) => {
          const questions = Array.isArray(s.questions) ?
            s.questions
                .filter((q) => q && typeof q === "object")
                .map((q) => {
                  let type = ALLOWED_TYPES.has(q.type) ?
                    q.type : "short_answer";

                  // ── Fill-in-blanks normalization (v1.6) ─────────────────
                  // Runs BEFORE marks so the blank count can seed the default.
                  // Malformed fill_blanks (no valid statements / no blanks)
                  // degrades to short_answer — same pattern as matching.
                  let fillBlanksData = null;
                  if (type === "fill_blanks") {
                    const rawStmts = Array.isArray(q.statements) ? q.statements : [];
                    const statements = rawStmts
                        .filter((s) => s && typeof s === "object")
                        .map(normalizeFillStatement)
                        .filter((s) => s.text && countBlanks(s.text) >= 1)
                        .slice(0, 40);
                    const wordBank = Array.isArray(q.wordBank) ?
                      q.wordBank.filter(isNonEmptyString)
                          .map((w) => str(w, 120)).slice(0, 40) : [];
                    if (statements.length >= 1) {
                      fillBlanksData = {statements, wordBank};
                    } else {
                      // No valid statements — the answer prose still survives
                      // as the marking key for degraded consumers.
                      type = "short_answer";
                    }
                  }
                  const totalBlanks = fillBlanksData ?
                    fillBlanksData.statements.reduce(
                        (n, s) => n + countBlanks(s.text), 0) : 0;

                  // Sub-parts: "(a)…(b)…(c)…" under one instruction stem. When
                  // present the question's marks are the SUM of its parts (the
                  // stem owns none), so the paper total stays honest.
                  const parts = normalizeParts(q.parts);
                  const marks = parts.length ?
                    parts.reduce((s, p) => s + (Number(p.marks) || 0), 0) :
                    // fill_blanks: default marks to total blank count (1 mark
                    // per blank) when the AI didn't supply an explicit value.
                    (isPositiveNumber(q.marks) ? Math.round(q.marks) :
                      (totalBlanks > 0 ? totalBlanks : 1));
                  marksFromQuestions += marks;
                  const number = isPositiveNumber(q.number) ?
                    Math.round(q.number) : globalQNum;
                  globalQNum = Math.max(globalQNum + 1, number + 1);
                  const options = Array.isArray(q.options) ?
                    q.options.filter(isNonEmptyString)
                        .map((o, i) => stripOptionLabel(o, i)) : null;
                  // Match-the-columns (v1.3): left/right string columns +
                  // pairs[i] = index into right that pairs with left[i].
                  // A malformed matching question degrades to short_answer
                  // (the model answer still carries the pairs in prose).
                  let matching = null;
                  if (type === "matching") {
                    const left = Array.isArray(q.left) ?
                      q.left.filter(isNonEmptyString)
                          .slice(0, 6).map((v) => str(v, 200)) : [];
                    const right = Array.isArray(q.right) ?
                      q.right.filter(isNonEmptyString)
                          .slice(0, 8).map((v) => str(v, 200)) : [];
                    const pairs = Array.isArray(q.pairs) ?
                      q.pairs.map((p) => Number(p)) : [];
                    const valid = left.length >= 2 && right.length >= 2 &&
                      pairs.length === left.length &&
                      pairs.every((p) => Number.isInteger(p) &&
                        p >= 0 && p < right.length);
                    if (valid) {
                      matching = {left, right, pairs};
                    } else {
                      type = "short_answer";
                    }
                  }
                  return {
                    number,
                    type,
                    prompt: str(q.prompt, 2000) || "(missing question)",
                    options: (type === "multiple_choice" ||
                      type === "true_false") ?
                      (options && options.length >= 2 ? options : null) :
                      null,
                    matching,
                    // Fill-in-blanks structured data (v1.6). Non-null only for
                    // fill_blanks questions; null for all others so pre-1.6
                    // payloads and stale clients are completely unaffected.
                    statements: fillBlanksData ? fillBlanksData.statements : null,
                    wordBank: fillBlanksData ? fillBlanksData.wordBank : null,
                    marks,
                    // Optional brief of a figure the teacher should attach
                    // (v1.1). Coerces to null for absent/garbage values so
                    // old payloads and clients are unaffected. Kept alongside
                    // `visual` for backward compatibility.
                    diagram: str(q.diagram, 500) || null,
                    // Structured figure spec (v1.4): stem_figure /
                    // labelled_figure / option_images, or null. The studio
                    // generates the actual image(s) from this.
                    visual: normalizeVisual(q),
                    answer: str(q.answer, 2000),
                    markingGuide: str(q.markingGuide, 2000),
                    // Cognitive/coverage tags (v1.5). Optional metadata used to
                    // verify topic mixing + Bloom variety and to drive the
                    // interleave re-order; null when the model omits them.
                    topic: str(q.topic, 120) || null,
                    bloomLevel: normalizeBloom(q.bloomLevel),
                    // The ACTIVITY the item is (v1.7) — "tracing",
                    // "picture_matching" — as distinct from `type`, the render
                    // structure that carries it. Kept because a tracing task
                    // stored only as `structured` is indistinguishable from a
                    // generic multi-part question forever: the picker cannot show
                    // what it was, analytics cannot count it, and the migration
                    // that adds real tracing layouts has nothing to migrate.
                    // Unknown values fall back to the render type rather than
                    // failing the paper.
                    activityType: normalizeActivityType(q.activityType, type),
                    // The rest of the blueprint slot the item filled (v1.7).
                    // Returned per item so the paper arrives ALREADY tagged and
                    // the checkers verify against a stated intent instead of
                    // reporting that nothing was tagged.
                    difficulty: normalizeTier(q.difficulty),
                    // Quoted from the verified curriculum module by the
                    // blueprint, never invented — an empty string when the
                    // syllabus has no outcome for the topic.
                    learningOutcome: str(q.learningOutcome, 300) || null,
                    // Why each wrong option is wrong. This is what makes an MCQ
                    // teachable rather than merely markable, and it is the raw
                    // material of the per-topic misconception store.
                    distractorRationale: strList(q.distractorRationale, 8, 240),
                    // The separate things that earn the marks, so a marking
                    // scheme can be checked against the marks awarded.
                    markingPoints: strList(q.markingPoints, 12, 240),
                    // [] for single-answer questions; populated for "(a)(b)(c)".
                    parts,
                    // Early years (2026-12): an item the child answers aloud or
                    // by doing, ticked by the teacher, and the words the teacher
                    // says to set it. Absent rather than false/"" so a payload
                    // from any other level is byte-identical to before.
                    ...(q.oral === true ? {oral: true} : {}),
                    ...(str(q.teacherScript, 300) ? {teacherScript: str(q.teacherScript, 300)} : {}),
                  };
                }) :
            [];
          return {
            title: stripSectionLabel(str(s.title, 200)) || `Section ${sIdx + 1}`,
            instructions: str(s.instructions, 600),
            // Optional original reading passage (v1.2). Coerces to null
            // unless a non-empty text is present, so old payloads and
            // clients are unaffected.
            passage: s.passage && typeof s.passage === "object" &&
              isNonEmptyString(s.passage.text) ?
              {
                title: str(s.passage.title, 200),
                text: str(s.passage.text, 6000),
              } : null,
            questions,
          };
        }) :
    [];

  if (sections.length === 0 ||
      sections.every((s) => s.questions.length === 0)) {
    errors.push("The assessment has no questions.");
  }

  if (header.totalMarks === 0 || header.totalMarks !== marksFromQuestions) {
    header.totalMarks = marksFromQuestions;
  }

  const value = {
    schemaVersion: SCHEMA_VERSION,
    header,
    sections,
    markingScheme: {
      notes: str((input.markingScheme || {}).notes, 3000),
      totalMarks: marksFromQuestions,
    },
  };

  return errors.length === 0 ?
    {ok: true, value} :
    {ok: false, errors, value};
}

module.exports = {cleanCoverInstructions, SCHEMA_VERSION, validateAssessment};
