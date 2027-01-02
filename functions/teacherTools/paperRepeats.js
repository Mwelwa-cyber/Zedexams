/**
 * paperRepeats — no question asked twice in one paper.
 *
 * A long paper is written in parts, side by side, and some of its questions come
 * from the question bank, so nobody who writes a question has seen all the
 * others. The wording differs ("When Mutinta switches on a radio, electrical
 * energy is converted into …" / "A radio converts electrical energy into …"),
 * so comparing the wording finds nothing. What a question ASKS is its rarer
 * words together with its answer, and those are what is compared here.
 *
 * Pure: no Firebase and no model call.
 */

"use strict";

const {
  sanitizeSlot, extractSingleQuestion, QUESTION_TOOL_SCHEMA,
} = require("./regenerateQuestionCore");

/** Two questions that share this much of the shorter one ask the same thing… */
const SAME_SHARE = 0.72;
/** …or this much, where the answer is the very same one. */
const SAME_ANSWER_SHARE = 0.55;
/** No more than this many are written again; any others are only pointed out. */
const MAX_REWRITES = 6;
/** Kinds that one plain question object can hold. */
const REWRITABLE = new Set([
  "multiple_choice", "true_false", "short_answer", "calculation", "essay",
]);

// Words that say how to answer, not what is asked.
const PLAIN_WORDS = new Set((
  "a an the and or of to in on for from by with at as is are was were be been it its this that " +
  "these those which what who whom whose where when why how do does did can could will would should " +
  "may might must has have had he she his her they them their you your we our i not no into out up down " +
  "name state list mention give write define identify describe explain outline choose select complete " +
  "study diagram picture shown below above following statement correct correctly best most likely least " +
  "true false one two three some any all each every many much take takes place happen happens called call " +
  "pupil pupils learner learners teacher student students mr mrs miss use uses used using method " +
  "main mainly reason because after before during then than also only more other another such would " +
  "say says said want wants wanted see saw sees notice noticed observe observes make makes made"
).split(" "));

function plainText(value) {
  return String(value == null ? "" : value)
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
      .replace(/\s+/g, " ").trim();
}

/** "filings" / "filing", "converted" / "converts", "separating" / "separate". */
function wordRoot(word) {
  if (/\d/.test(word) || word.length < 5) return word.replace(/([^s])s$/, "$1");
  return word.replace(/(?:ations?|ences?|ents?|ings?|ies|ied|ed|es|s|e|y)$/, "")
      .replace(/([bdfglmnprt])\1$/, "$1");
}

function wordsOf(text) {
  const words = plainText(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/);
  return new Set(words.filter((w) => w && !PLAIN_WORDS.has(w)).map(wordRoot));
}

const numbersOf = (text) => (plainText(text).match(/\d+(?:\.\d+)?/g) || []).sort().join(" ");

/** The answer in words: a bare "B" is looked up among the choices. */
function answerText(question) {
  const answer = plainText(question.answer);
  const letter = /^\(?([A-F])\)?\.?$/i.exec(answer);
  const options = Array.isArray(question.options) ? question.options : [];
  return letter ? plainText(options[letter[1].toUpperCase().charCodeAt(0) - 65]) : answer;
}

const figureOf = (question) => (question.visual && question.visual.libraryKey ?
  JSON.stringify([question.visual.libraryKey, question.visual.params || {}]) : "");

const shared = (a, b) => [...a].filter((w) => b.has(w)).length;

/** Every question of the sections, with where it stands. */
function placesOf(sections) {
  const places = [];
  (Array.isArray(sections) ? sections : []).forEach((section, sectionIndex) => {
    (Array.isArray(section && section.questions) ? section.questions : [])
        .forEach((question, index) => {
          if (question && typeof question === "object") {
            places.push({sectionIndex, index, question, passage: Boolean(section.passage)});
          }
        });
  });
  return places;
}

/** What each question asks, as words, without the names of people in it. */
function readAll(places) {
  const read = places.map(({question}) => {
    const prompt = plainText(question.prompt);
    return {
      prompt: wordsOf(prompt),
      answer: wordsOf(answerText(question)),
      numbers: numbersOf(`${prompt} ${answerText(question)}`),
      figure: figureOf(question),
      wording: prompt.toLowerCase(),
    };
  });
  // A word that runs through the paper ("energy") says nothing about one question.
  const count = new Map();
  for (const r of read) {
    for (const w of new Set([...r.prompt, ...r.answer])) count.set(w, (count.get(w) || 0) + 1);
  }
  const common = Math.max(4, Math.ceil(read.length * 0.12));
  return read.map((r) => {
    const rare = (words) => new Set([...words].filter((w) => count.get(w) <= common));
    return {...r, all: new Set([...r.prompt, ...r.answer]),
      rare: rare(new Set([...r.prompt, ...r.answer]))};
  });
}

function asksTheSame(a, b) {
  // The same words with other numbers, or about another figure, is another sum.
  if (a.numbers !== b.numbers || a.figure !== b.figure) return false;
  // "Choose the word that is spelt correctly" may come ten times: the answer
  // has to be the same one too.
  const small = Math.min(a.answer.size, b.answer.size);
  const answers = shared(a.answer, b.answer);
  if (small === 0 ? a.answer.size !== b.answer.size : answers < small * 0.5) return false;
  if (a.wording && a.wording === b.wording) return true;
  const words = shared(a.all, b.all);
  const share = words / Math.max(1, Math.min(a.all.size, b.all.size));
  // True or false says nothing about the question, so its words have to agree.
  if (small === 0) return words >= 3 && share >= 0.9;
  // Two of the rarer words have to be there, or only the topic is the same.
  if (shared(a.rare, b.rare) < 2) return false;
  const sameAnswer = answers === small && a.answer.size === b.answer.size;
  return (words >= 4 && share >= SAME_SHARE) ||
    (sameAnswer && words >= 5 && share >= SAME_ANSWER_SHARE);
}

/**
 * Pairs of places (in paper order) that ask the same thing.
 *
 * @returns {Array<{first: number, again: number}>} indexes into placesOf()
 */
function findRepeats(sections) {
  const places = placesOf(sections);
  const read = readAll(places);
  const pairs = [];
  const taken = new Set();
  for (let j = 1; j < places.length; j++) {
    for (let i = 0; i < j; i++) {
      if (taken.has(i) || !asksTheSame(read[i], read[j])) continue;
      pairs.push({first: i, again: j});
      taken.add(j);
      break;
    }
  }
  return pairs;
}

/**
 * Which questions to write again: the later of each pair, or the earlier when
 * the later one came from the bank. A question read with a passage stays.
 *
 * @param {Set<object>} keep questions that are not ours to rewrite
 */
function repeatsToRewrite(sections, keep = new Set()) {
  const places = placesOf(sections);
  const open = (i) => {
    const {question, passage} = places[i];
    if (keep.has(question) || passage) return null;
    const slot = sanitizeSlot({...question, renderType: question.type});
    return slot && REWRITABLE.has(slot.renderType) ? slot : null;
  };
  const chosen = new Map();
  for (const {first, again} of findRepeats(sections)) {
    const at = open(again) ? again : first;
    const slot = open(at);
    if (slot && !chosen.has(at) && chosen.size < MAX_REWRITES) {
      chosen.set(at, {place: places[at], slot});
    }
  }
  return [...chosen.values()];
}

/** The instruction for writing those questions again, in one reply. */
function rewriteDirective(sections, targets, {choices = ""} = {}) {
  const going = new Set(targets.map((t) => t.place.question));
  const staying = placesOf(sections).map((p) => p.question).filter((q) => !going.has(q));
  return [
    `Write ${targets.length} replacement question${targets.length === 1 ? "" : "s"} for ` +
      "this paper. Each one below asks the same thing as another question in the paper.",
    ...targets.map(({place, slot}, i) => [
      `\nREPLACEMENT ${i + 1} — set "replaces" to ${i + 1}:`,
      `- Worth exactly ${slot.marks} mark${slot.marks === 1 ? "" : "s"}; structure: ${slot.renderType}.`,
      slot.topic ? `- Topic: ${slot.topic}.` : "",
      slot.learningOutcome ? `- Syllabus outcome: ${slot.learningOutcome}.` : "",
      `- Thinking level: ${slot.bloomLevel}; difficulty: ${slot.difficulty}.`,
      `- The question it replaces: ${plainText(place.question.prompt).slice(0, 300)}`,
    ].filter(Boolean).join("\n")),
    "\nAsk about a DIFFERENT fact or skill of the same topic, not the same one in " +
      "other words. Use words only: no picture, and no mention of one. For multiple " +
      "choice give as many options as the other questions have, one of them correct, " +
      "and a reason for each wrong one in \"distractorRationale\".",
    choices,
    "\nALREADY IN THE PAPER — none of these may be asked again:",
    ...staying.map((q) => `- ${plainText(q.prompt).slice(0, 140)} (${answerText(q).slice(0, 60)})`),
  ].filter(Boolean).join("\n");
}

const {diagram: _diagram, left: _left, right: _right, pairs: _pairs, ...PLAIN_FIELDS} =
  QUESTION_TOOL_SCHEMA.properties;

const REWRITE_TOOL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["questions"],
  properties: {
    questions: {
      type: "array",
      maxItems: MAX_REWRITES,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["replaces", ...QUESTION_TOOL_SCHEMA.required],
        properties: {
          replaces: {type: "integer", description: "The number of the replacement."},
          ...PLAIN_FIELDS,
        },
      },
    },
  },
};

/**
 * The sections with each usable replacement in the place of its question. One
 * that is unusable, or asks what the paper already asks, is left out, and the
 * question that was there stays: the paper never gets shorter.
 */
function putRewrites(sections, targets, written, validateAssessment) {
  let out = sections;
  let replaced = 0;
  const questions = Array.isArray(written && written.questions) ? written.questions : [];
  targets.forEach(({place, slot}, i) => {
    const {replaces, ...raw} = questions.find((q) => q && Number(q.replaces) === i + 1) || {};
    if (!replaces) return;
    const {ok, question} = extractSingleQuestion(validateAssessment, raw, slot);
    if (!ok || question.type !== slot.renderType || !question.answer) return;
    if (slot.renderType === "multiple_choice") {
      const was = Array.isArray(place.question.options) ? place.question.options.length : 0;
      const options = (question.options || []).map((o) => plainText(o).toLowerCase());
      if (options.length < Math.max(2, was) ||
        !options.includes(answerText(question).toLowerCase())) return;
    }
    const tried = out.map((section, s) => (s !== place.sectionIndex ? section : {
      ...section,
      questions: section.questions.map((q, n) => (n === place.index ? question : q)),
    }));
    if (findRepeats(tried).length >= findRepeats(out).length) return;
    out = tried;
    replaced += 1;
  });
  return {sections: out, replaced};
}

module.exports = {
  MAX_REWRITES,
  REWRITE_TOOL_SCHEMA,
  findRepeats,
  repeatsToRewrite,
  rewriteDirective,
  putRewrites,
};
