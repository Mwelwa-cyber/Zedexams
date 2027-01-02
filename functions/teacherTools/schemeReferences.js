/**
 * The REF column of an OBC scheme of work: the syllabus and the pages the
 * week's outcomes are printed on, and nothing else.
 *
 * Set here and never by the model, which cannot know a page number. Where we
 * hold no page the syllabus is named without one. CBC schemes do not pass
 * through here.
 *
 * Pure: no Firebase. Tests: schemeReferences.test.js.
 */

const {outcomeCodes} = require("./syllabus2013Content");
const {topicKey} = require("./syllabus2013Pages");
const {weekKind} = require("./schemeContent");

/** "p. 8", "pp. 7-8" or "pp. 7, 9". The space never breaks: the column is narrow. */
function pagesLabel(pages) {
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (!sorted.length) return "";
  const runs = [];
  for (const page of sorted) {
    const run = runs[runs.length - 1];
    if (run && page === run[1] + 1) run[1] = page;
    else runs.push([page, page]);
  }
  const text = runs.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
  return `${sorted.length === 1 ? "p." : "pp."}\u00a0${text}`;
}

function topicOfWeek(week, topics) {
  const key = topicKey(week.topic);
  if (!key) return null;
  const named = topics.filter((t) => topicKey(t.topic) && key.includes(topicKey(t.topic)));
  return named.sort((a, b) => topicKey(b.topic).length - topicKey(a.topic).length)[0] || null;
}

/** The pages of the outcomes a week teaches, or of its topic when it has none. */
function pagesForWeek(week, topics) {
  const own = topicOfWeek(week, topics);
  const pages = [];
  for (const code of new Set((week.specificCompetences || []).flatMap(outcomeCodes))) {
    const inTopic = own && own.outcomePages && own.outcomePages[code];
    if (inTopic) {
      pages.push(...inTopic);
      continue;
    }
    // The same code can stand in two topics; then only the topic can say which.
    const places = topics.map((t) => t.outcomePages && t.outcomePages[code]).filter(Boolean);
    if (places.length === 1) pages.push(...places[0]);
  }
  if (pages.length || !own) return pages;
  if (own.pageSpan) {
    const [from, to] = own.pageSpan;
    return Array.from({length: to - from + 1}, (_, i) => from + i);
  }
  return Object.values(own.outcomePages || {}).flat();
}

/** "Mathematics Syllabus, Grades 10 to 12", or the best name without the document. */
function nameOfSyllabus(header, topics) {
  const known = topics.map((t) => t.syllabusName).find(Boolean);
  if (known) return known;
  const grade = String(header.grade || "").trim();
  return [grade && /^\d/.test(grade) ? `Grade ${grade}` : grade, header.subject, "Syllabus"]
    .map((part) => String(part || "").trim()).filter(Boolean).join(" ");
}

/**
 * Give every week its reference. Returns a NEW scheme.
 * @param {object} scheme  validated OBC scheme (header + weeks)
 * @param {Array<object>} topics  the outline topics, with `outcomePages`
 */
function setSyllabusReferences(scheme, topics) {
  const list = topics || [];
  const name = nameOfSyllabus(scheme.header || {}, list);
  return {
    ...scheme,
    weeks: (scheme.weeks || []).map((week) => {
      const pages = weekKind(week) === "teaching" ? pagesLabel(pagesForWeek(week, list)) : "";
      return {...week, references: pages ? `${name}, ${pages}` : name};
    }),
  };
}

module.exports = {setSyllabusReferences, pagesLabel};
