"use strict";

/**
 * topicSuggestCore — pure helpers for AI-suggested question topics.
 *
 * The AI only SUGGESTS. The Quiz Editor shows each suggestion unticked, an
 * admin ticks the ones that are right, and only a ticked topic is written to
 * the question (and saved with the quiz as usual). Nothing here writes
 * anything: the callable reads the topics already in use, asks the model,
 * and returns suggestions.
 *
 * Suggestions prefer a topic that is already in use for the same grade and
 * subject (the topic quiz index plus the topics already in this quiz), so a
 * suggestion joins an existing topic quiz instead of starting a near-copy of
 * one ("Plants" vs "Plant life").
 *
 * Pure (no I/O, no firebase deps) so it unit-tests under plain `node`.
 */

const {UNTRUSTED_DATA_NOTICE, fenceUntrusted} = require("../promptInjectionGuard");
const {topicKey, topicLabel} = require("./topicQuizIndexCore");

const MAX_SUGGEST_QUESTIONS = 30;
const MAX_KNOWN_TOPICS = 80;
const MAX_QUESTION_CHARS = 1200;
const MAX_OPTION_CHARS = 200;
const MAX_TOPIC_WORDS = 6;
// The notes-only mode lists the topics of every note in the paper's grade and
// the grades below it, so its list can be longer than an index's.
const MAX_NOTE_TOPICS = 200;
// Primary is grades 4 to 7: a Grade 7 paper tests Grade 4, 5 and 6 work too.
const LOWEST_NOTE_GRADE = 4;

function oneLine(value, max) {
  return String(value ?? "")
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
}

/** Keep only well-formed questions, capped, with ids unique. */
function cleanQuestionsInput(list) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== "object") continue;
    const id = oneLine(item.id, 80);
    const text = oneLine(item.text, MAX_QUESTION_CHARS);
    if (!id || !text || seen.has(id)) continue;
    seen.add(id);
    const options = (Array.isArray(item.options) ? item.options : [])
        .slice(0, 6)
        .map((opt) => oneLine(opt, MAX_OPTION_CHARS))
        .filter(Boolean);
    out.push({id, text, options});
    if (out.length >= MAX_SUGGEST_QUESTIONS) break;
  }
  return out;
}

/**
 * Merge topic labels from several sources, first spelling of a key wins.
 * Order matters: pass the topic quiz index first so its spelling is kept.
 */
function mergeKnownTopics(...lists) {
  const byKey = new Map();
  for (const list of lists) {
    for (const raw of Array.isArray(list) ? list : []) {
      const label = topicLabel(oneLine(raw, 80));
      const key = topicKey(label);
      if (!key || byKey.has(key)) continue;
      byKey.set(key, label);
      if (byKey.size >= MAX_KNOWN_TOPICS) return [...byKey.values()];
    }
  }
  return [...byKey.values()];
}

/** Topic labels from a topicQuizIndex/{grade}_{subject} doc. */
function topicsFromIndexDoc(data) {
  const topics = data && Array.isArray(data.topics) ? data.topics : [];
  return topics.map((t) => (t && typeof t.label === "string" ? t.label : "")).filter(Boolean);
}

/*
 * Topics from the NOTES (2026-12, the subject tagging page).
 *
 * Mahenga's rule: the quiz topics are the notes' topics. A note's title is its
 * topic with the section number taken off ("4.2 Pollination and
 * Fertilisation" → "Pollination and Fertilisation"), and study-skills notes
 * ("How to Study & Exam Tips") are not a topic. This is the SAME rule as
 * src/shared/utils/notesTopics.js (Take a quiz, Study a topic), so a tag
 * written from a note topic lands on the key those screens read.
 *
 * A Grade 7 paper also tests Grade 4, 5 and 6 work, so the list holds the
 * notes of the paper's grade and every lower primary grade that has notes.
 * Nothing needs changing when Grade 5 or 6 notes are published: they join
 * the list on the next run.
 */
const NOT_A_TOPIC = [/how to study/i, /exam tips/i, /exam skills/i];

/** "4.2 Pollination" → "Pollination". */
function noteTopicLabel(title) {
  return String(title ?? "")
      .trim()
      .replace(/^\d+(?:\.\d+)*\s+/, "")
      .replace(/\s+/g, " ")
      .slice(0, 80);
}

/** "4.2 Pollination" → "4.2"; no number → "". */
function noteSection(title) {
  const m = String(title ?? "").trim().match(/^(\d+(?:\.\d+)*)\s+/);
  return m ? m[1] : "";
}

/** Is this title a topic (not a study-skills page, not untitled)? */
function isTopicNoteTitle(title) {
  const label = noteTopicLabel(title);
  if (!label || !topicKey(label)) return false;
  return !NOT_A_TOPIC.some((re) => re.test(label));
}

/**
 * The grades whose notes count for a paper of `grade`, highest first:
 * "7" → ["7", "6", "5", "4"]. A grade that is not a primary number (an ECE
 * code, a Form) is its own list.
 */
function noteGradesFor(grade) {
  const n = Number(String(grade ?? "").trim());
  if (!Number.isInteger(n) || n < LOWEST_NOTE_GRADE || n > 7) {
    const g = String(grade ?? "").trim();
    return g ? [g] : [];
  }
  const out = [];
  for (let g = n; g >= LOWEST_NOTE_GRADE; g -= 1) out.push(String(g));
  return out;
}

function compareSections(a, b) {
  if (!a && b) return 1;
  if (a && !b) return -1;
  const pa = String(a || "").split(".").map(Number);
  const pb = String(b || "").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (d) return d;
  }
  return 0;
}

/**
 * The topic list from notes: `notes` is [{grade, title}]. One entry per
 * topic name (first grade in `grades` order wins), grouped by grade in that
 * order and by section number inside a grade.
 *
 * @returns {Array<{label: string, key: string, grade: string, section: string}>}
 */
function topicsFromNotes(notes, grades) {
  const order = (Array.isArray(grades) ? grades : []).map(String);
  const rank = (g) => {
    const i = order.indexOf(String(g));
    return i === -1 ? order.length : i;
  };
  const rows = (Array.isArray(notes) ? notes : [])
      .filter((n) => n && isTopicNoteTitle(n.title))
      .map((n) => ({
        label: noteTopicLabel(n.title),
        key: topicKey(noteTopicLabel(n.title)),
        grade: String(n.grade ?? ""),
        section: noteSection(n.title),
      }))
      .sort((a, b) => rank(a.grade) - rank(b.grade) ||
        compareSections(a.section, b.section) ||
        a.label.localeCompare(b.label));
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    out.push(row);
    if (out.length >= MAX_NOTE_TOPICS) break;
  }
  return out;
}

function buildSuggestMessages({subject, grade, knownTopics, questions, noteTopics = null}) {
  if (Array.isArray(noteTopics)) return buildNotesOnlyMessages({subject, grade, noteTopics, questions});
  const subj = oneLine(subject, 60) || "the subject";
  const grd = oneLine(grade, 20) || "the grade";
  const systemPrompt = [
    `You tag school exam questions with their syllabus topic for ${subj}, grade ${grd}, Zambian curriculum.`,
    "For each question give ONE short topic: the syllabus topic a teacher would file it under,",
    `${MAX_TOPIC_WORDS} words at most, in Title Case, with no numbering or grade.`,
    "When one of the KNOWN TOPICS fits, copy it exactly, letter for letter.",
    "Only when none fits, write a new topic in the same style.",
    "Never change, answer or comment on a question. Never add fields.",
    "Reply with JSON only, in this shape:",
    "{\"suggestions\":[{\"id\":\"<question id>\",\"topic\":\"<topic>\"}]}",
    "with one entry for every question id you were given.",
    UNTRUSTED_DATA_NOTICE,
  ].join(" ");

  const known = (knownTopics || []).length ?
    (knownTopics || []).map((t) => `- ${t}`).join("\n") :
    "(none yet)";
  const block = questions.map((q) => {
    const opts = q.options.length ?
      "\n" + q.options.map((o, i) => `  ${String.fromCharCode(65 + i)}. ${o}`).join("\n") :
      "";
    return `[id: ${q.id}]\n${q.text}${opts}`;
  }).join("\n\n");

  const userText = [
    "KNOWN TOPICS:",
    known,
    "",
    "QUESTIONS:",
    fenceUntrusted(block),
  ].join("\n");

  return {systemPrompt, messages: [{role: "user", content: userText}]};
}

/** The question block both prompts share. */
function questionBlock(questions) {
  return questions.map((q) => {
    const opts = q.options.length ?
      "\n" + q.options.map((o, i) => `  ${String.fromCharCode(65 + i)}. ${o}`).join("\n") :
      "";
    return `[id: ${q.id}]\n${q.text}${opts}`;
  }).join("\n\n");
}

/**
 * Notes-only prompt: the model may ONLY copy a topic from the notes' list, or
 * answer "none". A question on work the notes do not cover yet (Grade 4 to 6
 * work, before those notes exist) is left untagged rather than forced into
 * the nearest Grade 7 topic.
 */
function buildNotesOnlyMessages({subject, grade, noteTopics, questions}) {
  const subj = oneLine(subject, 60) || "the subject";
  const grd = oneLine(grade, 20) || "the grade";
  const systemPrompt = [
    `You file school exam questions under the topic of a note, for ${subj}, grade ${grd} past papers, Zambian curriculum.`,
    "Each note topic is a lesson a learner can read. For each question pick the ONE note topic that teaches",
    "what the question tests, copied from the NOTE TOPICS list exactly, letter for letter.",
    "If no note topic on the list teaches it, answer \"none\". Never invent, shorten, merge or reword a topic.",
    "Never change, answer or comment on a question. Never add fields.",
    "Reply with JSON only, in this shape:",
    "{\"suggestions\":[{\"id\":\"<question id>\",\"topic\":\"<note topic or none>\"}]}",
    "with one entry for every question id you were given.",
    UNTRUSTED_DATA_NOTICE,
  ].join(" ");

  const byGrade = new Map();
  for (const t of Array.isArray(noteTopics) ? noteTopics : []) {
    if (!t || !t.label) continue;
    const g = String(t.grade || "");
    if (!byGrade.has(g)) byGrade.set(g, []);
    byGrade.get(g).push(t.label);
  }
  const list = [...byGrade.entries()]
      .map(([g, labels]) => `${g ? `Grade ${g} notes` : "Notes"}:\n${labels.map((l) => `- ${l}`).join("\n")}`)
      .join("\n\n") || "(none)";

  const userText = [
    "NOTE TOPICS:",
    list,
    "",
    "QUESTIONS:",
    fenceUntrusted(questionBlock(questions)),
  ].join("\n");

  return {systemPrompt, messages: [{role: "user", content: userText}]};
}

function stripJsonFences(raw) {
  const text = String(raw ?? "").trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : text;
}

/**
 * Parse the model reply into suggestions for the ids that were asked about.
 * A topic matching a known topic (by key) is returned in the known spelling,
 * flagged `known: true`, so the editor can say it joins an existing quiz.
 *
 * @returns {Array<{id: string, topic: string, known: boolean}>}
 */
function parseSuggestions(raw, {ids, knownTopics, onlyKnown = false} = {}) {
  let parsed;
  try {
    parsed = JSON.parse(stripJsonFences(raw));
  } catch {
    throw new Error("AI topic response was not valid JSON.");
  }
  const list = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];
  const wanted = new Set(Array.isArray(ids) ? ids : []);
  const knownByKey = new Map((knownTopics || []).map((t) => [topicKey(t), t]));
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const id = oneLine(item?.id, 80);
    if (!id || !wanted.has(id) || seen.has(id)) continue;
    let topic = topicLabel(oneLine(item?.topic, 80));
    if (onlyKnown) {
      // Notes-only: a topic counts only when it IS a note topic. "none", a
      // reworded topic or an invented one leaves the question untagged.
      const label = knownByKey.get(topicKey(topic));
      if (!label) continue;
      seen.add(id);
      out.push({id, topic: label, known: true});
      continue;
    }
    if (topic.split(" ").length > MAX_TOPIC_WORDS) {
      topic = topic.split(" ").slice(0, MAX_TOPIC_WORDS).join(" ");
    }
    const key = topicKey(topic);
    if (!key) continue;
    seen.add(id);
    const knownLabel = knownByKey.get(key);
    out.push({id, topic: knownLabel || topic, known: Boolean(knownLabel)});
  }
  return out;
}

module.exports = {
  MAX_SUGGEST_QUESTIONS,
  MAX_KNOWN_TOPICS,
  MAX_TOPIC_WORDS,
  MAX_NOTE_TOPICS,
  noteTopicLabel,
  noteSection,
  isTopicNoteTitle,
  noteGradesFor,
  topicsFromNotes,
  buildNotesOnlyMessages,
  cleanQuestionsInput,
  mergeKnownTopics,
  topicsFromIndexDoc,
  buildSuggestMessages,
  parseSuggestions,
};
