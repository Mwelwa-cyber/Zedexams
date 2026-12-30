/**
 * Asking Claude for the topic of the bank questions the syllabus match could not
 * settle. It may only copy a topic from the syllabus list it is shown, or say
 * "none"; anything else is dropped. It only suggests: a person files the topic.
 *
 * No Firebase and no network, so it tests under plain node.
 */

const {UNTRUSTED_DATA_NOTICE, fenceUntrusted} = require("../promptInjectionGuard");
const {labelKey} = require("./topicMatchCore");

/** Questions in one call. */
const ASK_AT_ONCE = 30;
const REPLY_TOKENS = 1500;
/**
 * The most one call can cost, in US dollars, at Sonnet's price (aiCostTracking.js):
 * a full reply, and a list and 30 questions of the longest kind. Shown before asking.
 */
const MOST_PER_CALL_USD = 0.04;

const line = (value, max) => String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * @param {{subject, grade, topics: {label, subtopics}[], questions: {id, stem, told, options, answer}[]}} input
 */
function buildAsk({subject, grade, topics, questions}) {
  const systemPrompt = [
    `You file Zambian school exam questions under a syllabus topic. Subject: ${line(subject, 60) || "not given"}. Grade: ${line(grade, 20) || "not given"}.`,
    "For each question pick the ONE topic that teaches what the question tests, copied from the TOPICS list exactly.",
    "The words after a topic in brackets are its sub-topics, to help you choose. Never answer with a sub-topic.",
    "If a question needs a picture you cannot see and its words do not say what it is about, or if no topic fits, answer \"none\".",
    "Never invent or reword a topic. Never answer or comment on a question.",
    "Reply with JSON only: {\"topics\":[{\"id\":\"<question id>\",\"topic\":\"<topic or none>\"}]}, one entry for every id.",
    UNTRUSTED_DATA_NOTICE,
  ].join(" ");
  const list = topics.map((t) => `- ${t.label}${t.subtopics.length ? ` (${line(t.subtopics.slice(0, 8).join("; "), 240)})` : ""}`).join("\n");
  const block = questions.map((q) => [
    `[id: ${q.id}]`, q.told && line(q.told, 200), line(q.stem, 500),
    q.options.length ? `Choices: ${line(q.options.join("; "), 300)}` : "", q.answer && `Marked answer: ${line(q.answer, 120)}`,
  ].filter(Boolean).join("\n")).join("\n\n");
  return {systemPrompt, messages: [{role: "user", content: `TOPICS:\n${list}\n\nQUESTIONS:\n${fenceUntrusted(block)}`}]};
}

/** The reply as {id: topic}, holding only ids that were asked and topics on the list. */
function readAnswers(raw, {ids, topics}) {
  const text = String(raw || "").trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  const list = JSON.parse(text).topics;
  const wanted = new Set(ids);
  const known = new Map(topics.map((t) => [labelKey(t.label), t.label]));
  const out = {};
  for (const item of Array.isArray(list) ? list : []) {
    const label = known.get(labelKey(item && item.topic));
    if (label && wanted.has(item.id) && !out[item.id]) out[item.id] = label;
  }
  return out;
}

module.exports = {ASK_AT_ONCE, REPLY_TOKENS, MOST_PER_CALL_USD, buildAsk, readAnswers};
