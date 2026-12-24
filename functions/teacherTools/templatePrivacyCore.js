/**
 * What may leave a teacher's lesson plan for the shared Template Bank.
 *
 * Other teachers can read a template, so the copy is built from a LIST OF WHAT
 * IS ALLOWED: a field nobody named here is not copied. Private parts of a plan
 * (evaluation, remedial work, notes on particular learners, register and class
 * numbers, homework marks) are simply not on the list.
 *
 * The text that is allowed is then read line by line and sentence by sentence.
 * A sentence with the teacher's name, the school's name, an email address, a
 * phone number or a private note is left out; the rest stays.
 *
 * Used by the bank's trigger (templateBankFunctions.js) and by the one-off
 * clean-up (scripts/cleanup-shared-plans.mjs), so both follow the same rules.
 * It cannot recognise a learner's name typed inside an ordinary sentence.
 *
 * Pure: no Firebase. Tests: templatePrivacyCore.test.js.
 */

// Header fields that say what the lesson is about, never who gave it.
const HEADER_TEXT_KEYS = [
  "subject", "curriculum", "term", "week", "termAndWeek",
  "durationMinutes", "duration", "mediumOfInstruction",
];

// Teaching text a plan may carry, under every name the two saved shapes use
// (the studio's `data` and the older generator's `output`).
const PLAN_TEXT_KEYS = [
  "generalCompetences", "generalCompetencies", "generalCompetence", "competences", "competencies",
  "specificCompetence", "specificCompetency", "specificCompetences", "specificCompetencies",
  "specificOutcome", "specificOutcomes", "outcomes",
  "lessonGoal", "goal", "objective", "objectives", "lessonObjective",
  "rationale",
  "priorKnowledge", "prerequisiteKnowledge", "preRequisiteKnowledge", "prerequisites",
  "materials", "teachingMaterials", "learningMaterials", "teachingAndLearningMaterials", "tlAids",
  "references",
  "expectedStandard", "expectedStandards", "standard",
  "keyVocabulary", "coveredContent",
  // The work set for learners. Marks and notes about it are not on the list.
  "homework", "exercise",
];

const STAGE_TEXT_KEYS = [
  "teacher", "teacherActivities", "pupils", "learners", "learner",
  "learnerActivities", "pupilActivities", "assessment", "assessmentCriteria",
  "learningPoint", "content", "methods",
];

const ENVIRONMENT_KEYS = ["natural", "artificial", "technological"];

function isObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]?");
}

// ── Who the plan belongs to ──────────────────────────────────────────────

const TITLES = ["mr", "mrs", "ms", "miss", "madam", "madame", "sir", "teacher", "tr", "dr", "prof", "rev", "sr", "bro", "pastor"];
// Placeholders found where a name should be.
const NOT_A_NAME = new Set([...TITLES, "the", "and", "user", "admin", "test", "name", "school", "class", "none", "zambia", "zedexams"]);

const SCHOOL_WORDS = [
  "primary", "secondary", "basic", "middle", "day", "boarding", "combined", "community",
  "private", "government", "govt", "public", "academy", "college", "high", "girls", "boys", "trust",
  "international", "christian", "mission", "centre", "center", "early", "childhood", "ece",
  "education", "preschool", "nursery", "technical", "school", "schools", "sch",
];
const SCHOOL_WORD_SET = new Set(SCHOOL_WORDS);

// Towns and provinces appear in lessons in their own right, so a school named
// after one is matched by its longer name only ("Ndola Primary", not "Ndola").
const PLACES = new Set([
  "lusaka", "ndola", "kitwe", "kabwe", "chingola", "mufulira", "luanshya", "livingstone", "kasama",
  "chipata", "mongu", "solwezi", "mansa", "choma", "chinsali", "kafue", "mazabuka", "monze", "kalomo",
  "petauke", "katete", "lundazi", "mpika", "mbala", "nakonde", "isoka", "sesheke", "senanga", "kaoma",
  "kalabo", "zambezi", "kabompo", "mwinilunga", "kasempa", "chililabombwe", "kalulushi", "samfya",
  "serenje", "mkushi", "mumbwa", "chibombo", "chongwe", "luangwa", "nyimba", "siavonga", "chirundu",
  "gwembe", "namwala", "kapiri", "kapiri mposhi", "copperbelt", "central", "eastern", "western",
  "northern", "southern", "luapula", "muchinga", "north western", "north-western", "zambia", "africa",
]);

const COMMON_INITIALS = new Set(["CBC", "OBC", "ECZ", "CDC", "HIV", "AIDS", "ICT", "STI", "STD", "LCM", "HCF", "GCD", "DNA", "UNO", "PPE", "SBA", "MOE", "LSE", "SDA", "CSO"]);

function words(value) {
  return String(value || "").split(/[\s,]+/).map((w) => w.trim()).filter(Boolean);
}

/** The parts of a name, without titles and dots: "Mr. G. Tembo" → [G, Tembo]. */
function nameParts(value) {
  return words(String(value || "").replace(/\./g, " "))
    .filter((w) => /\p{L}/u.test(w) && !NOT_A_NAME.has(w.toLowerCase()));
}

function uniqueText(list) {
  return Array.from(new Set((list || [])
    .filter((v) => typeof v === "string").map((v) => v.trim()).filter(Boolean)));
}

/**
 * The names to look for, from what the account and the plan say about the
 * teacher and the school.
 */
function buildPlanIdentity({profile, schoolProfile, plan, meta} = {}) {
  const p = profile || {};
  const tp = isObject(p.teacherProfile) ? p.teacherProfile : {};
  const s = schoolProfile || {};
  const h = isObject(plan && plan.header) ? plan.header : {};
  const m = isObject(meta) ? meta : {};
  return {
    teacherNames: uniqueText([
      p.displayName, p.name, p.fullName, [p.firstName, p.lastName].filter(Boolean).join(" "),
      tp.fullName, tp.displayName, tp.name,
      h.teacherName, h.teacher, m.teacherName, m.teacher,
      plan && plan.teacherName, plan && plan.teacher,
    ]),
    schoolNames: uniqueText([
      p.school, p.schoolName, tp.school, tp.schoolName, s.schoolName, s.name,
      h.school, h.schoolName, m.school, m.schoolName,
      plan && plan.school, plan && plan.schoolName,
    ]),
  };
}

// ── What to look for ─────────────────────────────────────────────────────

const LETTER_BEFORE = "(?<![\\p{L}\\p{N}])";
const LETTER_AFTER = "(?![\\p{L}\\p{N}])";
const GAP = "[\\s.,'’-]+";

const EMAIL = /[\p{L}\d._%+-]+\s?(?:@|\(at\)|\[at\])\s?[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/iu; // not "books @ K5.50"
const SOCIAL_LINK = /(?:wa\.me|chat\.whatsapp\.com|t\.me|facebook\.com|fb\.com|instagram\.com|tiktok\.com)\//i;
// Zambian numbers with 0 or 260 in front, then the same without either (only
// when written in one piece), then any other country's. A number line such as
// "0 10 20 30" is none of these.
const PHONES = [
  /(?<![\d.])(?:(?:\+|00)?\(?260\)?[ ().-]{0,3}0?|\(?0)(?:9[5-8]|7[5-9]|21)\)?(?:[ ().-]{0,2}\d){7}(?!\d)/,
  /(?<![\d.,/])(?:9[5-8]|7[5-7])\d{7}(?!\d|[.,]\d)/,
  /\+\d{2,3}(?:[ ().-]{0,2}\d){7,11}(?!\d)/,
];
const ID_NUMBERS = [
  /\b\d{6}\s?\/\s?\d{2}\s?\/\s?\d\b/, // NRC
  /\b(?:TS|NRC|EMIS)\s*(?:No\.?|Number|#)?\s*[/:.]?\s*\d{4,}/i,
  /\b(?:Man|Employee)\s*(?:No\.?|Number|#)\s*[/:.]?\s*\d{4,}/i,
];

/** Expressions for one teacher's name. `loose` = only the unmistakable forms. */
function teacherPatterns(name) {
  const strong = [];
  const loose = [];
  const parts = nameParts(name);
  const long = parts.filter((w) => w.length >= 3);
  if (parts.length >= 2) {
    strong.push(new RegExp(LETTER_BEFORE + parts.map(escapeRe).join(GAP) + LETTER_AFTER, "iu"));
  }
  for (const a of long) {
    for (const b of long) {
      if (a !== b) strong.push(new RegExp(LETTER_BEFORE + escapeRe(a) + GAP + escapeRe(b) + LETTER_AFTER, "iu"));
    }
    strong.push(new RegExp(
      `${LETTER_BEFORE}(?:${TITLES.join("|")})\\.?\\s+(?:\\p{L}\\.?\\s*){0,2}${escapeRe(a)}${LETTER_AFTER}`, "iu"));
    const lower = a.toLowerCase();
    const titled = lower.charAt(0).toUpperCase() + lower.slice(1);
    loose.push(new RegExp(
      `${LETTER_BEFORE}(?:${[a, titled, a.toUpperCase()].filter((w) => w !== lower).map(escapeRe).join("|")})${LETTER_AFTER}`, "u"));
  }
  return {strong, loose};
}

function schoolPatterns(name) {
  const strong = [];
  const loose = [];
  const all = words(String(name || "").replace(/[()]/g, " "));
  const core = all.filter((w) => !SCHOOL_WORD_SET.has(w.toLowerCase().replace(/[^\p{L}]/gu, "")));
  if (!core.length) return {strong, loose}; // "Primary School" names no school
  const coreRe = core.map(escapeRe).join(GAP);
  if (all.length >= 2) {
    strong.push(new RegExp(LETTER_BEFORE + all.map(escapeRe).join(GAP) + LETTER_AFTER, "iu"));
  }
  strong.push(new RegExp(`${LETTER_BEFORE}${coreRe}(?:${GAP}(?:${SCHOOL_WORDS.join("|")}))+${LETTER_AFTER}`, "iu"));
  const coreText = core.join(" ");
  if (!PLACES.has(coreText.toLowerCase()) && coreText.length >= 4) {
    const titled = core.map((w) => w.charAt(0).toUpperCase() + w.slice(1));
    loose.push(new RegExp(
      `${LETTER_BEFORE}(?:${titled.map(escapeRe).join(GAP)}|${core.map((w) => escapeRe(w.toUpperCase())).join(GAP)})${LETTER_AFTER}`, "u"));
  }
  const initials = all.map((w) => w.charAt(0).toUpperCase()).join("");
  if (/^[A-Z]{3,}$/.test(initials) && !COMMON_INITIALS.has(initials)) {
    loose.push(new RegExp(LETTER_BEFORE + initials + LETTER_AFTER, "u"));
  }
  return {strong, loose};
}

// A line that starts with one of these is a private note, whatever follows.
const PRIVATE_LINE = new RegExp(
  "^\\s*(?:[-*•–]\\s*|\\(?(?:\\d{1,2}|[a-z]|[ivx]{1,4})[.)]\\s*)?(?:" + [
    "(?:lesson |self[- ]?|teacher['’]?s? )?(?:evaluation|reflection|remarks?|comments?)",
    "remedial(?: work)?", "attendance", "enrol?ment", "class size",
    "register (?:no\\.?|number|notes?)", "register(?=\\s*[:–-]\\s*\\d)",
    "(?:no\\.?|number) of (?:pupils|learners|boys|girls)", "(?:boys|girls)(?: present)?(?=\\s*[:–-]\\s*\\d)",
    "absent(?:ees)?", "homework (?:marks?|notes?)", "marks? (?:notes?|obtained|scored)",
    "class(?=\\s*[:–-]\\s*\\d{1,2}\\s?[A-Z]\\b)",
    "(?:name of teacher|teacher['’]?s? name|name of school|school name|head ?teacher|deputy head|supervis(?:or|ed by)|checked by|hod)",
  ].join("|") + ")(?:\\s*:|\\s+[–=-]\\s)", "i");

// A sentence that reports on a class instead of teaching one.
const PRIVATE_SENTENCES = [
  /\b(?:was|were)\s+absent\b/i,
  /\babsentees?\b/i,
  /\bregister\s*(?:no\.?|number|#)\s*:?\s*\d/i,
  /\d[^.]*\b(?:boys|girls|pupils|learners)\b[^.]*\bpresent\b/i,
  /\d+\s*(?:%|(?:out )?of(?: the)? \d+)?\s*(?:pupils|learners|children|boys|girls)\s+(?:scored|got|passed|failed|managed|understood|did not|didn['’]t)\b/i,
  /\b(?:the )?lesson (?:was|went) (?:a success|successful|well|badly|not|taught|achieved|partly)\b/i,
  /\b(?:pupils|learners|children|class) (?:understood|managed to|failed to|did not (?:understand|finish|manage)|didn['’]t (?:understand|finish|manage))\b/i,
];
// "Chanda and Mutale need extra help": a named child, not "Learners need …".
const NAMED_CHILD_NEEDS =
  /(?<![\p{L}])(?!(?:Learners?|Pupils?|Children|Some|Slow|Weak|Fast|They|Those|These|All|Many|Any|Most|Boys|Girls|Who|Groups?|Plants?|Animals?|People|We|You|I|It|He|She|The|Students?)\b)\p{Lu}\p{Ll}+(?:(?:, | and |, and )\p{Lu}\p{Ll}+)*\s+needs? (?:extra|more|remedial) (?:help|work|practice|support|time)\b/u;

/**
 * Build the text cleaner for one or more teachers.
 *
 * `text`: teaching text; drops each sentence that gives somebody away.
 * `label`: a topic, subject or stage name; kept whole or dropped whole, and
 * only for the unmistakable forms, so a teacher called Grace does not lose the
 * topic "Grace before meals".
 */
function makeTextCleaner(identities) {
  const strong = [EMAIL, SOCIAL_LINK, ...PHONES, ...ID_NUMBERS];
  const loose = [];
  const list = Array.isArray(identities) ? identities : [identities];
  for (const identity of list) {
    for (const name of (identity && identity.teacherNames) || []) {
      const p = teacherPatterns(name);
      strong.push(...p.strong);
      loose.push(...p.loose);
    }
    for (const name of (identity && identity.schoolNames) || []) {
      const p = schoolPatterns(name);
      strong.push(...p.strong);
      loose.push(...p.loose);
    }
  }
  const identifies = (s) => strong.some((re) => re.test(s)) || loose.some((re) => re.test(s));
  const isPrivate = (s) => identifies(s) || NAMED_CHILD_NEEDS.test(s) ||
    PRIVATE_SENTENCES.some((re) => re.test(s));

  function cleanLine(line) {
    if (!line.trim()) return line;
    if (PRIVATE_LINE.test(line)) return null;
    // Sentences, without breaking after "Mr.", an initial or a list number.
    const sentences = line.split(
      /(?<=[.!?])(?<!\b(?:Mr|Mrs|Ms|Dr|Tr|St|No|Prof|Rev)\.)(?<!(?:^|[\s(])\p{Lu}\.)(?<!(?:^|[.!?])\s*\(?\d{1,3}\.)\s+/u);
    const safe = sentences.filter((s) => !isPrivate(s) && !PRIVATE_LINE.test(s));
    if (safe.length === sentences.length && !isPrivate(line)) return line;
    const kept = safe.join(" ").trim();
    return /\p{L}{2,}/u.test(kept) && !isPrivate(kept) ? kept : null;
  }

  return {
    text(value) {
      const source = String(value);
      const lines = source.split(/\r?\n/);
      const kept = lines.map(cleanLine).filter((l) => l !== null);
      const out = kept.length === lines.length && kept.every((l, i) => l === lines[i]) ?
        source : kept.join("\n").trim();
      // Something that shows only across two lines: keep none of it.
      return identifies(out) ? "" : out;
    },
    label(value) {
      const s = String(value);
      return strong.some((re) => re.test(s)) ? "" : s;
    },
  };
}

// ── The shared copy ──────────────────────────────────────────────────────

/** Text, or a list of texts. Anything else is not copied (undefined). */
function cleanTextValue(value, cleaner) {
  if (typeof value === "string") return cleaner.text(value);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    return value.filter((v) => typeof v === "string")
      .map((v) => ({was: v, now: cleaner.text(v)}))
      .filter(({was, now}) => now.trim() || !was.trim())
      .map(({now}) => now);
  }
  return undefined;
}

function copyText(from, keys, cleaner, to) {
  for (const key of keys) {
    if (!(key in from)) continue;
    const value = cleanTextValue(from[key], cleaner);
    if (value !== undefined) to[key] = value;
  }
  return to;
}

/** "5B" and "Grade 5 Blue" name a class; the grade is what is shared. */
function cleanGrade(value, cleaner) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return "";
  const m = value.trim().match(/^(grade|g|form)?\s*(\d{1,2})\s*-?\s*(?!years?\b)[a-z][a-z ]{0,14}$/i);
  if (m) return `${/form/i.test(m[1] || "") ? "Form" : "Grade"} ${m[2]}`;
  return cleaner.label(value);
}

function cleanHeader(raw, cleaner) {
  const header = {};
  if (!isObject(raw)) return header;
  copyText(raw, HEADER_TEXT_KEYS, {text: cleaner.label}, header);
  for (const key of ["topic", "subtopic"]) {
    if (typeof raw[key] === "string") header[key] = cleaner.label(raw[key]);
  }
  if ("grade" in raw) header.grade = cleanGrade(raw.grade, cleaner);
  return header;
}

const PRIVATE_STAGE =
  /^\W*(?:(?:lesson|self|teacher['’]?s?)[\s-]*)?(?:evaluation|reflection|remarks?|comments?|remedial(?: work)?|register|attendance|enrol?ment|homework marks?)\W*$/i;

function cleanStage(stage, cleaner) {
  if (!isObject(stage)) return null;
  const name = typeof stage.name === "string" ? stage.name : "";
  if (PRIVATE_STAGE.test(name)) return null;
  const out = {name: cleaner.label(name)};
  copyText(stage, ["duration", "durationMinutes"], {text: cleaner.label}, out);
  return copyText(stage, STAGE_TEXT_KEYS, cleaner, out);
}

/** A picture keeps its address, its place and a cleaned caption. */
function cleanDiagram(diagram, cleaner) {
  if (!isObject(diagram) || typeof diagram.url !== "string" || !/^https?:\/\//i.test(diagram.url)) return null;
  const out = {url: diagram.url};
  for (const key of ["stage", "caption"]) {
    if (typeof diagram[key] === "string") out[key] = cleaner.text(diagram[key]);
    else if (key === "stage" && typeof diagram[key] === "number") out[key] = diagram[key];
  }
  return out;
}

/**
 * The part of a lesson plan other teachers may read. Always a new object; the
 * teacher's own plan is never changed.
 *
 * @param {object} plan
 * @param {object|object[]} [identity] from buildPlanIdentity
 */
function anonymizeLessonPlan(plan, identity) {
  if (!isObject(plan)) return {};
  const cleaner = makeTextCleaner(identity || []);
  const out = {};
  if (typeof plan.schemaVersion === "string" || typeof plan.schemaVersion === "number") {
    out.schemaVersion = plan.schemaVersion;
  }
  out.header = cleanHeader(plan.header, cleaner);
  for (const key of ["topic", "subtopic"]) {
    if (typeof plan[key] === "string") out[key] = cleaner.label(plan[key]);
  }
  copyText(plan, PLAN_TEXT_KEYS, cleaner, out);
  if (isObject(plan.learningEnvironment)) {
    out.learningEnvironment = copyText(plan.learningEnvironment, ENVIRONMENT_KEYS, cleaner, {});
  } else if (typeof plan.learningEnvironment === "string") {
    out.learningEnvironment = cleaner.text(plan.learningEnvironment);
  }
  if (Array.isArray(plan.stages)) {
    out.stages = plan.stages.map((s) => cleanStage(s, cleaner)).filter(Boolean);
  }
  if (Array.isArray(plan.diagrams)) {
    out.diagrams = plan.diagrams.map((d) => cleanDiagram(d, cleaner)).filter(Boolean);
  }
  const single = cleanDiagram(plan.lessonDiagram, cleaner);
  if (single) out.lessonDiagram = single;
  return out;
}

/**
 * What the plan was saved beside (`inputs` or `meta`), down to the few fields
 * the bank files a template by.
 */
function cleanCoordSource(source, identity) {
  if (!isObject(source)) return {};
  const cleaner = makeTextCleaner(identity || []);
  const out = {};
  for (const key of ["subject", "topic", "subtopic", "curriculum", "syllabus", "term"]) {
    if (typeof source[key] === "string") out[key] = cleaner.label(source[key]);
  }
  if ("grade" in source) out.grade = cleanGrade(source.grade, cleaner);
  if ("klass" in source) out.klass = cleanGrade(source.klass, cleaner);
  return out;
}

module.exports = {
  anonymizeLessonPlan,
  buildPlanIdentity,
  cleanCoordSource,
  makeTextCleaner,
};
