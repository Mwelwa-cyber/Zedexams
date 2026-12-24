/**
 * Who is writing to the ZedExams WhatsApp number: a parent, a teacher or a
 * learner. The helper is for parents and teachers only (owner, 2026-12-24).
 *
 * It ASKS, and the person answers with a number. Two earlier versions worked it
 * out from free text and both let children through, so the rule is narrow:
 *   • ADULT only from an answer to our question ("1", "2", "parent", "I am a
 *     teacher"), where every word of the message is one we know, or from a
 *     whole "I am a parent" sentence. "Good morning teacher" is a greeting.
 *   • LEARNER from "3", or from a plain "I am in grade 7".
 *   • Anything in between is never guessed at: we ask.
 * The answer lasts for one chat (20 quiet minutes end it, two hours at most),
 * because a phone is shared. Inside a chat a message that might be a child's
 * makes us ask again.
 *
 * Pure: no Firebase, no network.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
// A learner who is sent away could write "1" a moment later, so theirs stands.
const LEARNER_HOLD_MS = 24 * HOUR_MS;
const ADULT_KEEP_MS = 2 * HOUR_MS;
const ADULT_QUIET_MS = 20 * MINUTE_MS;
// How long our question waits for its answer.
const ASK_OPEN_MS = 24 * HOUR_MS;
// Just after answering, a teacher may talk about "grade 7 homework" without
// being asked the same thing again.
const JUST_ANSWERED_MS = 10 * MINUTE_MS;

const words = (s) => new Set(s.split(" "));
const TEACHER = words("teacher teachers headteacher headteachers lecturer tutor educator techer teecher mphunzitsi kafundisha");
const PARENT = words("parent parents perent parant guardian guardians gurdian gardian caregiver mother father mum mom mummy dad daddy stepmother stepfather grandmother grandfather grandma grandpa granny grandparent aunt auntie aunty uncle kholo umufyashi");
const LEARNER = words("learner learners leaner leaners lerner pupil pupils pupl student students studnt child kid girl boy schoolgirl schoolboy umusambi wophunzira");
const SUBJECTS = "maths math mathematics english science social studies ict re computer technology expressive arts art home economics biology chemistry physics geography history civics civic education commerce accounts cinyanja chinyanja bemba tonga lozi french";
// Words that may stand between "I am" and "teacher" or "parent".
const BEFORE_ADULT = words("a an the his her their just only also grade form g number class head deputy senior primary secondary private " +
  "government community school retired trained qualified student trainee single working concerned worried proud special early childhood ece subject and " +
  `learner's pupil's student's child's girl's boy's son's daughter's ${SUBJECTS}`);
// Words that may go with an answer. No greetings: "Hello teacher" and "Yes
// teacher" are how a pupil talks to one.
const OPENING = words("1 2 i am option number both please it's its this is");
const WITH_ANSWER = words("and or here please pliz plz of to at for in by");
const COUNT = "four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen";
const GRADE = `(?:(?:grade|grad|gred|grede|giledi|std|form|class|g) ?(?:\\d{1,2}|one|two|three|${COUNT})[a-d]?|\\d(?:st|nd|rd|th) grade)\\b`;
const AGE = `(?:[6-9]|1[0-8]|${COUNT.replace("four|five|", "")})`;
/** "7" in "grade 7 teacher", but not in "I'm 12, teacher". */
const isGradeNumber = (w, i, list) => /^g\d{1,2}$/.test(w) ||
  (/^(grade|form|class)$/.test(list[i - 1] || "") && new RegExp(`^(\\d{1,2}|one|two|three|${COUNT})$`).test(w));
const isAdult = (w) => TEACHER.has(w) || PARENT.has(w);

/** Lower case, one kind of apostrophe, every "Iam", "I'm" and "am" as "i am". */
function tidy(text) {
  return String(text || "").toLowerCase()
      .replace(/[\u2018\u2019\u00b4\u2032`]/g, "'")
      .replace(/\bi[ ,]m\b/g, "i'm")
      .replace(/\b(i'?m|iam|am)\b/g, "i am")
      .replace(/\bi i am\b/g, "i am")
      .replace(/\b(we're|we are)\b/g, "i am")
      .replace(/\bhead teacher/g, "headteacher")
      .replace(/(\d)(years?|yrs?|yo)\b/g, "$1 $2")
      .replace(/(\d)(\s*(,|and|&|\/|-)\s*\d+)+/g, "$1")
      .replace(/\bi am not (a |an |the |in )*(learner|pupil|student|child|kid)\b/g, " ");
}
const tokens = (s) => s.replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
/** What the person says after each "I am", up to the next stop or "I am". */
const selfStatements = (t) => t.split(/[.,;:!?\n()]+|\bbut\b|(?=\bi am\b)/)
    .map((s) => s.trim()).filter((s) => s.startsWith("i am ")).map((s) => s.slice(5).trim());

/** 'teacher' | 'parent' when every word up to that noun is a known one. */
function adultNoun(list) {
  const at = list.findIndex(isAdult);
  if (at < 0 || !list.slice(0, at).every((w, i) => BEFORE_ADULT.has(w) || isGradeNumber(w, i, list))) return null;
  const next = list[at + 1];
  if (next && !words("of to at from in for by here please and who whose with looking wanting asking trying").has(next)) return null;
  return TEACHER.has(list[at]) ? "teacher" : "parent";
}

/** The whole message is an answer to "1, 2 or 3?": the role, or null. */
function readAnswer(text) {
  const list = tokens(tidy(text));
  if (!list.length || list.length > 10) return null;
  const digits = list.filter((w) => /^[123]$/.test(w));
  const named = list.filter((w) => isAdult(w) || LEARNER.has(w));
  if (!named.length) {
    if (!digits.length || !list.every((w) => /^[123]$/.test(w) || words("number option and i am").has(w))) return null;
    if (digits.includes("3")) return "learner";
    return digits.includes("2") ? "teacher" : "parent";
  }
  const at = list.indexOf(named[0]);
  if (!list.every((w, i) => isAdult(w) || LEARNER.has(w) || BEFORE_ADULT.has(w) || isGradeNumber(w, i, list) ||
    (i < at ? OPENING : WITH_ANSWER).has(w))) return null;
  // "Parent of a grade 7 learner" is a parent; "learner, parent" is not clear.
  const first = named[0];
  if (named.every((w) => LEARNER.has(w))) return "learner";
  if (!isAdult(first)) return null;
  return named.some((w) => TEACHER.has(w)) ? "teacher" : "parent";
}

/** "I am a parent. How much is it?": said in so many words, without being asked. */
function saysAdult(text) {
  for (const said of selfStatements(tidy(text))) {
    const role = adultNoun(tokens(said));
    if (role) return role;
  }
  return null;
}

const LEAD = /^(?:(?:a|an|the|in|at|just|only|still|now|currently|also|really|doing|writing|small|young|little|female|male|primary|secondary|school|his|her|their|first|last|older|younger|aged?) )+/;
const SELF_LEARNER = new RegExp(`^(?:my )?(?:(?:${GRADE}) ?)?(?:${[...LEARNER].join("|")}|son|daughter)\\b(?!')`);
const SELF_GRADE = new RegExp(`^(?:my )?${GRADE}`);
const SELF_AGE = new RegExp(`^${AGE}(?: (?:years?|yrs?|yo|old|now|in|and|turning|going|but|from|my|of|doing|grade)\\b|$)`);
// "I am in a grade 7 WhatsApp group", "I am at grade 7 lesson plans".
const NOT_ONES_GRADE = /^\w+ ?\w* (?:whatsapp|group|block|page|lessons?|plans?|tests?|papers?|quiz\w*|notes|register)\b/;
const SOMEBODY_ELSE = /\b(my|our|his|her) (\w+ ){0,2}(son|daughter|child|children|kids?|learners?|pupils?|students?|class|girl|boy)\b/;

/** "I am in grade 7", "am a girl aged 13", "I'm not a parent I'm a learner". */
function saysLearner(text) {
  const t = tidy(text);
  if (/\b(ndili|nili|ndi|ndine|nine|ndimwe) (mu|ku) (grade|g\d|form)|\b(ndi|ndine) (umwana|mwana)\b|\bmwana wa ?(ku)?sukulu\b/.test(t)) return true;
  if (/\bmy age is \d/.test(t)) return true;
  return selfStatements(t).some((said) => {
    if (adultNoun(tokens(said))) return false;
    const own = `${tokens(said).join(" ")} `.replace(LEAD, "").trim();
    if (/^(his|her|their|the) /.test(said) && /^(son|daughter)\b/.test(own)) return true;
    if (SOMEBODY_ELSE.test(said)) return false;
    return SELF_LEARNER.test(own) || SELF_AGE.test(own) || (SELF_GRADE.test(own) && !NOT_ONES_GRADE.test(own));
  });
}

const MAYBE = [
  // Said about oneself, in words saysLearner does not fully follow.
  /\bi (?:am|go|learn|study|attend|school)(?: \w+){0,4} (?:l[ea]+r?ne?r|pupi?le?|stu\w?de?n[td]?|sch?ool|schooling|class|orphan|prefect|boarder|exams?)\b(?! (?:teacher|account|app|owner|fees?|register|administrator))/,
  new RegExp(`\\b(?:name is|i am) \\w+(?: in| from| doing)? ${GRADE}`),
  new RegExp(`^(?:\\W|hi|hello|hey|teacher|please)*(?:in )?${GRADE}(?! (?:teacher|parent))`),
  /^(?:good (?:morning|afternoon|evening)|hi|hello|hey|yes|thanks|thank you|ok|sorry|sir|madam|\W)+(?:teacher|mum|mummy|dad|daddy)\b/,
  /\bi am (?:a |the )?(?:his|her|their|\w+'?s) (?:\w+ )?(?:born )?(?:son|daughter|child|girl|boy)\b(?!')/,
  /\b(?:pass|write|writing) (?:my )?(?:grade|exams?)\b/,
  /^(?:\W|hi|hello|hey|good (?:morning|afternoon|evening)|this is|its|it's|a|the)*(?:learner|leaner|lerner|pupil|student|child|kid|girl|boy)\b/,
  /\b(?:nilimu|ndilimu|mwana|umwana|wophunzira|umusambi|\w*sambil\w*|zaka|\w?myaka|\w*ph?unzil\w*|\w?sukulu|musambi)\b/,
  /\bnot (?:a |an |the |her |his |my )?(?:parent|teacher|guardian|mother|father|mum|mom|dad)\b/,
  // Schoolwork, and somebody else's phone.
  /\b(?:homework|assignment|(?:my|our) (?:\w+ )?teacher|teach me|solve|calculate|simplify|define|explain to me|(?:my|our) (?:exams?|test|notes))\b/,
  /\bwhat is (?:a|an) \w+\W*$/,
  /\b(?:mum|mom|mummy|dad|daddy|mother|father|parent|sister|brother)(?:'?s)? phone\b|\b(?:mum|mom|mummy|dad|daddy|mother|father) (?:gave|is not|is at work|said|says|told)\b/,
];
const AGE_SAID = new RegExp(`\\b${AGE} (?:years?|yrs?|yo)\\b`);

/** Might this be a child on a phone where a parent or teacher answered? */
function maybeLearner(text) {
  const t = tidy(text);
  return MAYBE.some((re) => re.test(t)) || (AGE_SAID.test(t) && !SOMEBODY_ELSE.test(t) && !/\b(he|she) is\b/.test(t));
}

/**
 * Who is writing, from everything one number sent in this delivery.
 *
 * @param {Object} args
 * @param {string[]} args.texts           words under a photo included
 * @param {string|null} [args.stored]    the answer kept for this number
 * @param {number|null} [args.storedAt]  when it was given (ms)
 * @param {number|null} [args.seenAt]    when a parent or teacher last wrote (ms)
 * @param {number|null} [args.askedAt]   when we last asked (ms)
 * @param {number} args.now              ms
 * @returns {{audience: 'parent'|'teacher'|'learner'|null, saidNow: boolean}}
 *   null: ask. saidNow: these messages say it, so the time starts again
 */
function resolveAudience({texts, stored = null, storedAt = null, seenAt = null, askedAt = null, now}) {
  const list = (Array.isArray(texts) ? texts : []).map((t) => String(t || ""));
  const since = (at) => now - (Number(at) || 0);
  const said = (audience) => ({audience, saidNow: true});
  const kept = (audience) => ({audience, saidNow: false});

  if (list.some(saysLearner)) return said("learner");
  if (stored === "learner" && since(storedAt) < LEARNER_HOLD_MS) return kept("learner");

  const adultStanding = (stored === "parent" || stored === "teacher") && since(storedAt) < ADULT_KEEP_MS &&
    since(Math.max(Number(seenAt) || 0, Number(storedAt) || 0)) < ADULT_QUIET_MS;
  const answers = !adultStanding && since(askedAt) < ASK_OPEN_MS ? list.map(readAnswer).filter(Boolean) : [];
  if (answers.includes("learner") || list.some((t) => /^\W*(learner|pupil|student)\W*$/i.test(t))) return said("learner");
  if (answers.length) return said(answers[0]);

  const unsure = list.some(maybeLearner);
  const adult = unsure ? null : list.map(saysAdult).find(Boolean);
  if (adult) return said(adult);
  if (adultStanding && (!unsure || since(storedAt) < JUST_ANSWERED_MS)) return kept(stored);
  return kept(null);
}

/** Is the message only the answer, with nothing to reply to? */
const isOnlyAnswer = (text) => Boolean(readAnswer(text));

module.exports = {resolveAudience, isOnlyAnswer, LEARNER_HOLD_MS, ADULT_KEEP_MS, ADULT_QUIET_MS, JUST_ANSWERED_MS};
