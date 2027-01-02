/**
 * The CONTENT columns of an OBC scheme of work: KNOWLEDGE, SKILLS and VALUES.
 *
 * The 2013 syllabus prints all three beside every outcome, so the scheme takes
 * them from there. The model is shown the syllabus text and asked to use it
 * (schemeCurriculumOutline + schemeOfWorkPrompt); this fills any box it still
 * left empty, and gives revision and exam weeks sensible words of their own.
 *
 * Pure: no Firebase. Tests: schemeContent.test.js.
 */

const {CONTENT_KEYS, outcomeCodes} = require("./syllabus2013Content");

const MAX_POINTS = 4;

/** Revision and exam weeks teach nothing new; these boxes say what they are for. */
function reservedWeekContent(kind, term) {
  const span = Number(term) === 3 ? "year" : "term";
  return kind === "exam" ? {
    knowledge: [`All topics covered this ${span}`],
    skills: ["Answering questions under examination conditions"],
    values: ["Honesty in the examination"],
  } : {
    knowledge: [`All topics covered this ${span}`],
    skills: ["Recalling and applying what was taught"],
    values: ["Confidence and responsibility in revising"],
  };
}

function weekKind(week) {
  if (/\bexam/i.test(String(week.topic || ""))) return "exam";
  return /\brevision\b/i.test(`${week.topic || ""} ${week.subtopic || ""}`) ? "revision" : "teaching";
}

/** The syllabus points for the outcomes a week teaches. */
function syllabusContentForWeek(week, topics) {
  const codes = new Set((week.specificCompetences || []).flatMap(outcomeCodes));
  const out = {knowledge: [], skills: [], values: []};
  if (!codes.size) return out;
  for (const row of (topics || []).flatMap((t) => t.contentRows || [])) {
    if (!row.codes.some((c) => codes.has(c))) continue;
    for (const key of CONTENT_KEYS) {
      for (const point of row[key]) if (!out[key].includes(point)) out[key].push(point);
    }
  }
  return out;
}

/**
 * Give every week its three content boxes. What the model wrote stays; only an
 * empty box is filled. Returns a NEW scheme. When the syllabus has nothing for
 * any teaching week, revision and exam weeks are left alone too, so a scheme
 * never looks as if it had content when only those weeks would show some.
 * @param {object} scheme  validated scheme (header + weeks)
 * @param {Array<object>} topics  the outline topics, with `contentRows`
 */
function fillSchemeContent(scheme, topics) {
  const term = scheme.header && scheme.header.term;
  const weeks = scheme.weeks || [];
  const withSpare = (week, spare) => {
    const content = {};
    for (const key of CONTENT_KEYS) {
      content[key] = (week[key] || []).length ? week[key] : (spare[key] || []).slice(0, MAX_POINTS);
    }
    return {...week, ...content};
  };
  const filled = weeks.map((week) =>
    withSpare(week, weekKind(week) === "teaching" ? syllabusContentForWeek(week, topics) : {}));
  const teaching = filled.filter((week) => weekKind(week) === "teaching");
  const nothing = teaching.length > 0 &&
    !teaching.some((week) => CONTENT_KEYS.some((key) => week[key].length));
  return {
    ...scheme,
    weeks: nothing ? filled : filled.map((week) => {
      const kind = weekKind(week);
      return kind === "teaching" ? week : withSpare(week, reservedWeekContent(kind, term));
    }),
  };
}

module.exports = {fillSchemeContent, syllabusContentForWeek, reservedWeekContent, weekKind};
