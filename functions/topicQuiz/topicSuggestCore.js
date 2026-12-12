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

function buildSuggestMessages({subject, grade, knownTopics, questions}) {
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
function parseSuggestions(raw, {ids, knownTopics} = {}) {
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
  cleanQuestionsInput,
  mergeKnownTopics,
  topicsFromIndexDoc,
  buildSuggestMessages,
  parseSuggestions,
};
