/**
 * Which GRADE does a question's topic come from? A Grade 7 paper also asks
 * Grade 4, 5 and 6 work, and the old and the new syllabus teach the same thing
 * in different grades (digestion: Grade 7 in the old, Grade 6 in the new).
 *
 * A topic such as Fractions is in several grades, so its name does not say. The
 * sub-topic does: this finds the one the question is on, by plain cues
 * (gradeCues.js) and then by the syllabus's own words. When they do not settle
 * it, no grade is given, and the page lists the ones the topic is taught in.
 *
 * No AI and no Firebase, so it tests under plain node.
 */

const {CUES_BY_SUBJECT, CUES_BY_TOPIC, SAME_IN_NEW, SAME_IN_OLD} = require("./gradeCues");
const core = require("./topicMatchCore");
const {SUBJECTS, SAME_TOPIC, cleanLabel, labelKey, levelOf, subjectKey, tokens} = core;

const FRAMEWORKS = {old: "2013", new: "2023"};
/** A lower grade than this is not asked about in a Grade 4 to 7 paper. */
const LOWEST = 3;
/** How sure the words must be, and how far ahead of the next grade. */
const ENOUGH = 4;
const AHEAD = 1.5;
/** A sum has too few words to go by: only the cues say its grade. */
const CUES_ONLY = new Set(["mathematics"]);

const codeOf = (text) => (/^[\s•]*(\d+(?:\s*\.\s*\d+)*)/.exec(String(text || "")) || ["", ""])[1].replace(/\s/g, "");
const topicLabel = (name) => {
  const first = cleanLabel(name);
  return labelKey(first) in SAME_TOPIC ? SAME_TOPIC[labelKey(first)] : first;
};

/** The grades of one syllabus a question of this level may come from, highest first. */
function gradesIn(syllabus, level) {
  if (!level) return [];
  if (level.form) return syllabus === "new" ? [{stored: `G${level.form + 7}`, name: `F${level.form}`}] : [];
  if (level.grade >= 8) return syllabus === "old" ? [{stored: `G${level.grade}`, name: `G${level.grade}`}] : [];
  const top = syllabus === "new" ? Math.min(level.grade, 6) : level.grade;
  const from = level.grade >= 4 ? LOWEST : 1;
  return Array.from({length: Math.max(0, top - from + 1)}, (_, i) => ({stored: `G${top - i}`, name: `G${top - i}`}));
}

/**
 * The syllabus as sub-topics: [{grade, topic, code, name, text}]. The tables put
 * some Grade 5 lines under Grade 4, so in Grades 1 to 7 the number in front of a
 * topic says its grade, not the table it was found in.
 */
function unitsOf(entries, {subject, syllabus, level}) {
  const key = subjectKey(subject);
  const names = SUBJECTS[key] || [key.replace(/-/g, "_")];
  const grades = gradesIn(syllabus, level);
  const numbered = Boolean(level && level.grade <= 7);
  const units = new Map();
  for (const e of entries) {
    if (e.framework !== FRAMEWORKS[syllabus] || !names.includes(e.subject)) continue;
    // Form 3's topics are numbered 3.1, 3.2 …, like Grade 3's. They are never asked about in a lower paper.
    if (numbered && Number(e.grade.slice(1)) > 7) continue;
    const said = Number(codeOf(e.topic).split(".")[0]);
    const stored = numbered && said >= 1 && said <= 7 ? `G${said}` : e.grade;
    const grade = grades.find((g) => g.stored === stored);
    const topic = topicLabel(e.topic);
    if (!grade || !topic) continue;
    const at = (code) => {
      const own = code.split(".").slice(0, 3).join(".");
      const id = `${grade.name}|${labelKey(topic)}|${own.split(".").length === 3 ? own : ""}`;
      if (!units.has(id)) units.set(id, {grade: grade.name, topic, code: own.split(".").length === 3 ? own : "", name: "", text: ""});
      return units.get(id);
    };
    // A line may hold several numbered ones: "5.2.3.1 Identify … 5.2.3.2 State …".
    const lines = (text) => String(text || "").split(/(?<![\d.])(?=\d+\.\d+\.\d+)/).map((t) => t.trim()).filter(Boolean);
    for (const s of e.subtopics || []) {
      for (const line of lines(s.name)) {
        const unit = at(codeOf(line));
        if (!unit.name && codeOf(line) === unit.code) unit.name = cleanLabel(line);
        unit.text += ` ${line}`;
      }
      const more = [s.learningActivities, s.specificCompetence === s.name ? "" : s.specificCompetence].filter(Boolean).join(" ");
      if (more) at(codeOf(s.name)).text += ` ${more}`;
    }
    for (const line of (e.specificOutcomes || []).flatMap(lines)) {
      if (!at(codeOf(line)).text.includes(line)) at(codeOf(line)).text += ` ${line}`;
    }
  }
  return [...units.values()];
}

/** Everything the grade finder needs for one subject and grade, worked out once. */
function indexGrades(entries, {subject, grade}) {
  const level = levelOf(grade);
  const index = {key: subjectKey(subject)};
  for (const syllabus of ["old", "new"]) {
    const units = unitsOf(entries, {subject, syllabus, level}).map((unit) => {
      const weight = new Map();
      const add = (text, w) => tokens(text).forEach((t) => weight.set(t, Math.max(weight.get(t) || 0, w)));
      add(unit.text, 1);
      add(`${unit.name} ${unit.topic}`, 2);
      const topicWords = new Set(tokens(unit.topic));
      return {...unit, weight, nameWords: new Set(tokens(unit.name).filter((t) => !topicWords.has(t)))};
    });
    const seenIn = new Map();
    for (const {weight} of units) for (const t of weight.keys()) seenIn.set(t, (seenIn.get(t) || 0) + 1);
    index[syllabus] = {units, rare: (t) => Math.log(1 + (units.length - seenIn.get(t) + 0.5) / (seenIn.get(t) + 0.5))};
  }
  return index;
}

const highestFirst = (grades) => [...new Set(grades)].sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));

/** The sub-topics of this topic, by every name the syllabus gives it. */
function unitsUnder(units, syllabus, topic) {
  const names = [topic, ...((syllabus === "new" ? SAME_IN_NEW : SAME_IN_OLD)[labelKey(topic)] || [])].map(labelKey);
  return units.filter((u) => names.includes(labelKey(u.topic)));
}

/** Every grade each topic is taught in, for the boxes a person picks from. */
function gradesOf(index, topic) {
  const at = (syllabus) => highestFirst(unitsUnder(index[syllabus].units, syllabus, topic).map((u) => u.grade));
  return {old: at("old"), new: at("new")};
}

function bestByWords({units, rare}, under, read) {
  const asked = new Map();
  tokens(read.stem).forEach((t) => asked.set(t, 1));
  tokens(read.answer).forEach((t) => asked.set(t, Math.max(asked.get(t) || 0, 0.9)));
  tokens(read.options.join(" ")).forEach((t) => asked.has(t) || asked.set(t, 0.4));
  const best = new Map(); // grade to its best sub-topic
  for (const unit of units) {
    if (!under.includes(unit)) continue;
    let score = 0;
    let hits = 0;
    for (const [t, w] of asked) {
      if (!unit.weight.has(t)) continue;
      score += w * unit.weight.get(t) * rare(t);
      // One word in common is chance, unless it names the sub-topic and the question itself says it.
      hits += w === 1 && unit.nameWords.has(t) ? 2 : w > 0.5 ? 1 : 0;
    }
    if (hits > 1 && score > ((best.get(unit.grade) || {}).score || 0)) best.set(unit.grade, {unit, score});
  }
  const [first, second] = [...best.values()].sort((a, b) => b.score - a.score);
  return first && first.score >= ENOUGH && first.score >= AHEAD * (second ? second.score : 0) ? first.unit : null;
}

/**
 * @param {ReturnType<typeof indexGrades>} index
 * @param {{topic: string, question: object, sure: boolean}} input  the topic, and whether it clearly fits.
 *   On a topic that is only a guess, nothing but a plain cue is taken as saying the grade.
 * @returns {{old: string, new: string}} 'G5' in each syllabus, or '' when it is not clear
 */
function gradeOf(index, {topic, question, sure}) {
  const read = core.readableQuestion(question);
  const cue = (CUES_BY_SUBJECT[index.key] || []).find((c) => c.fits(read));
  const own = ((CUES_BY_TOPIC[index.key] || {})[labelKey(topic)] || []).find((c) => c.fits(read));
  const taught = gradesOf(index, topic);
  const out = {old: "", new: ""};
  for (const syllabus of ["old", "new"]) {
    const {units} = index[syllabus];
    const under = unitsUnder(units, syllabus, topic);
    // A cue names the sub-topic outright. It counts only when that is taught by this level.
    const named = own ? own[syllabus] && under.find((u) => u.code === own[syllabus]) :
      cue && cue[syllabus] && units.find((u) => u.code === cue[syllabus]);
    const unit = named || (sure && !cue && !own && !CUES_ONLY.has(index.key) && bestByWords(index[syllabus], under, read));
    if (unit) out[syllabus] = unit.grade;
    // A cue of '' says this syllabus does not teach it to this level.
    else if (sure && !(cue && cue[syllabus] === "") && taught[syllabus].length === 1) [out[syllabus]] = taught[syllabus];
  }
  return out;
}

module.exports = {gradesIn, unitsOf, indexGrades, gradesOf, gradeOf};
