/**
 * Who is writing to the ZedExams WhatsApp number: a parent, a teacher or a
 * learner. The helper is for parents and teachers only (owner, 2026-12-24).
 *
 * The two answers are not read with the same care, on purpose:
 *   • ADULT only from a plain answer: "parent", "I am a grade 7 teacher". Every
 *     word before the noun must be one we know, so "I am not a teacher", "am
 *     with mum" and "Teacher, help me" are not answers. Anything unclear gets
 *     the question, never a guess.
 *   • LEARNER from anything that reads like one, because that mistake costs an
 *     adult one more message, and the other one hands a child to the AI.
 *
 * Pure: no Firebase, no network.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
// A learner who is sent away could write "parent" a moment later, so the answer
// stands for a day. A phone is often shared, so an adult's answer lapses too.
const LEARNER_HOLD_MS = DAY_MS;
const ADULT_KEEP_MS = 7 * DAY_MS;

const words = (s) => new Set(s.split(" "));
const TEACHER = words("teacher teachers headteacher headteachers lecturer tutor");
const PARENT = words("parent parents guardian guardians mother father mum mom mummy dad daddy grandmother grandfather");
const LEARNER = words("learner learners leaner leaners pupil pupils student students");
const CHILD = words("girl boy child kid schoolgirl schoolboy");
const SUBJECTS = "maths math mathematics science english social studies ict computer technology expressive arts art home economics biology chemistry physics geography history civics civic education commerce accounts cinyanja chinyanja bemba tonga lozi french";
const GREETING = "hi hie hey hello good morning afternoon evening yes yeah ok okay sir madam it's its it is thanks thank you";
const AFTER = "here please pliz plz thanks thank you sir madam too";
// Words that may stand between "I am" and "teacher" or "parent".
const BEFORE_ADULT = words(`a an the his her their just also only grade form g number primary secondary private school class head deputy senior new retired student trainee subject learner's learners pupil's pupils child's childs single working ${SUBJECTS}`);
const FILLER = words(`a an the just only still also now currently primary secondary high school grade form number ${GREETING} ${AFTER}`);
const isNumber = (w) => /^(g?\d{1,2}|four|five|six|seven|eight|nine|ten|eleven|twelve)$/.test(w);
const isAdult = (w) => TEACHER.has(w) || PARENT.has(w);

/** Lower case, one kind of apostrophe, "Iam" and "I'm" as "i am", lists as one. */
function tidy(text) {
  const subject = `(?:${SUBJECTS.split(" ").join("|")})`;
  return String(text || "").toLowerCase()
      .replace(/[\u2018\u2019`]/g, "'")
      .replace(/\b(i'?m|iam)\b/g, "i am")
      .replace(/\bwe're\b/g, "we are")
      .replace(/\bhead teacher/g, "headteacher")
      .replace(/(\d)(\s*(,|and|&|\/|-)\s*\d+)+/g, "$1")
      .replace(new RegExp(`\\b(${subject})(\\s*(,|and|&)\\s*${subject})+\\b`, "g"), "$1");
}
const tokens = (s) => s.replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
const clauses = (s) => s.split(/[.,;:!?\n()]+|\band\b|\bbut\b/).map((c) => c.trim()).filter(Boolean);

/** The words after "I am" in a clause, or null when it does not say "I am". */
function afterIAm(clause) {
  const m = /(?:^|\s)(?:i am|we are|am|ndine|nine)\s+(.*)$/.exec(clause);
  return m ? tokens(m[1]) : null;
}

/** 'teacher' | 'parent' when the words are known ones up to that noun. */
function adultNoun(list, tail) {
  const at = list.findIndex((w) => isAdult(w));
  if (at < 0 || !list.slice(0, at).every((w) => BEFORE_ADULT.has(w) || isNumber(w))) return null;
  const next = list[at + 1];
  if (next && !tail.has(next)) return null;
  return TEACHER.has(list[at]) ? "teacher" : "parent";
}
const TAIL_SAID = words(`of to at from in for with by who ${AFTER}`);
const TAIL_BARE = words(`of to grade form ${AFTER}`);

/** A plain answer that names an adult, or null. */
function saysAdult(text) {
  const t = tidy(text);
  for (const clause of clauses(t)) {
    const list = afterIAm(clause);
    const said = list && adultNoun(list, TAIL_SAID);
    if (said) return said;
    if (/^(hi |hello )?(i|we) teach\b/.test(clause)) return "teacher";
  }
  // Without "I am" the whole message has to be the answer: "Teacher, help me
  // with maths" is a learner calling somebody teacher.
  const list = tokens(t);
  const start = list.findIndex((w) => !words(GREETING).has(w));
  const rest = start < 0 ? [] : list.slice(start);
  const bare = rest.length <= 8 && adultNoun(rest, TAIL_BARE);
  if (!bare) return null;
  const at = rest.findIndex((w) => isAdult(w));
  const known = (w) => BEFORE_ADULT.has(w) || FILLER.has(w) || LEARNER.has(w) || CHILD.has(w) || isNumber(w) || w === "of" || w === "to";
  return rest.slice(at + 1).every(known) ? bare : null;
}

/** "I am in grade 7", "am a girl aged 13", "Grade 7 pupil here". */
function saysLearner(text) {
  const t = tidy(text);
  if (/\b(ndili|nili|ndi|ndine|nine|ndimwe) (mu|ku) (grade|g\d|form)|\bmwana wa ?(ku)?sukulu\b/.test(t)) return true;
  return clauses(t).some((clause) => {
    const said = afterIAm(clause);
    const list = said || tokens(clause);
    if (list.some(isAdult)) return false;
    if (!said) {
      return list.some((w) => LEARNER.has(w)) && list.every((w) => LEARNER.has(w) || FILLER.has(w) || isNumber(w));
    }
    if (/\b(my|our) (\w+ )?(son|daughter|child|children|kids?|learners?|pupils?|students?|class)\b/.test(clause)) return false;
    // Only what the person says they ARE, not what they want or ask for.
    const stop = list.findIndex((w) => /^(looking|asking|for|about|with|trying|using|not|calling|from|interested|having|teaching)$/.test(w));
    const own = stop < 0 ? list : list.slice(0, stop);
    if (own.some((w) => LEARNER.has(w) || CHILD.has(w))) return true;
    const line = own.join(" ");
    return /\b(grade|form) ?(\d|four|five|six|seven|eight|nine|ten|eleven|twelve)|\bg ?\d{1,2}\b/.test(line) ||
      /^(only |just |now |still )*(a )?(aged? )?([6-9]|1[0-8])( (years?|yrs?|yr|yo|old|now|in)\b|$)/.test(line) ||
      /\baged? ([6-9]|1[0-8])\b/.test(line) ||
      /^(his|her|the|their) (first |last |older |younger )?(son|daughter)\b/.test(line);
  });
}

/** Weaker signs. A plain "I am a teacher" in the same message outweighs them. */
const LEARNER_CUE_RE = new RegExp(
    `\\b(my|our) ((class|grade|school|${SUBJECTS.split(" ").join("|")}|\\d+) )*(teacher|homework|assignment)\\b(?!s)` +
    "|\\b(using|with|on|is|this) (my )?(mum|mom|mummy|dad|daddy|mother|father|parent)'?s? phone\\b",
);

/**
 * Who is writing, from everything one number sent in this delivery.
 *
 * @param {Object} args
 * @param {string[]} args.texts
 * @param {string|null} [args.stored]    the answer kept for this number
 * @param {number|null} [args.storedAt]  when it was given (ms)
 * @param {number} args.now              ms
 * @returns {{audience: 'parent'|'teacher'|'learner'|null, saidNow: boolean}}
 *   saidNow: these messages say it, so the time it was said starts again
 */
function resolveAudience({texts, stored = null, storedAt = null, now}) {
  const list = (Array.isArray(texts) ? texts : []).map((t) => String(t || ""));
  if (list.some(saysLearner)) return {audience: "learner", saidNow: true};
  const adults = new Set(list.map(saysAdult).filter(Boolean));
  if (!adults.size && list.some((t) => LEARNER_CUE_RE.test(tidy(t)))) return {audience: "learner", saidNow: true};
  const age = now - (Number(storedAt) || 0);
  if (stored === "learner" && age < LEARNER_HOLD_MS) return {audience: "learner", saidNow: false};
  if (adults.size) return {audience: [...adults][0], saidNow: true};
  if ((stored === "parent" || stored === "teacher") && age < ADULT_KEEP_MS) return {audience: stored, saidNow: false};
  return {audience: null, saidNow: false};
}

/** Is the message only the answer, with nothing to reply to? */
function isOnlyAnswer(text) {
  return Boolean(saysAdult(text)) && tokens(tidy(text)).length <= 8 && !String(text).includes("?");
}

module.exports = {resolveAudience, saysAdult, saysLearner, isOnlyAnswer, LEARNER_HOLD_MS, ADULT_KEEP_MS};
