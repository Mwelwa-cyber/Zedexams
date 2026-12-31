/**
 * Do two questions mean the same? Decided on the words, with no AI and no I/O.
 *
 * A question becomes a KEY: what kind of question it is, and its words in order
 * with the small ones left out and a few known names made one. "How do I set a
 * paper?" and "Where do I make an exam?" are both `how make TEST`; "How do I
 * print a paper?" is `how print TEST`. Only the same key gets the saved answer
 * straight away, so the lists below are short on purpose: a word goes in only
 * when it means the same everywhere on the teacher side. A wrong answer is
 * worse than one more new answer.
 *
 * A question whose key is new goes to the AI with the saved ones it is nearest
 * to, and the AI may say that one of them asks the same. `canBeSame` is the
 * check on that.
 */

"use strict";

const {createHash} = require("node:crypto");

/** Names of more than one word, longest first. */
const NAMES = [
  [/\b(?:past|ecz) (?:exam |examination |ecz )?papers?\b/g, "PASTPAPER"],
  [/\bmock (?:exam |examination )?papers?\b/g, "MOCKPAPER"],
  [/\b(?:exam|examination) time ?tables?\b/g, "EXAMTIME"],
  [/\b(?:teaching time ?tables?|my (?:own )?time ?tables?)\b/g, "MYTIMETABLE"],
  [/\b(?:class )?time ?tables?\b/g, "TIMETABLE"],
  [/\b(?:school based assessments?|sbas?)\b/g, "SBA"],
  [/\blesson ?plans?\b/g, "LESSONPLAN"],
  [/\bplan (?:a |my |the )?lessons?\b/g, "make LESSONPLAN"],
  [/\bschemes?(?: of work)?\b/g, "SCHEME"],
  [/\b(?:weekly )?forecasts?\b/g, "FORECAST"],
  [/\brecords? of work\b/g, "RECORDOFWORK"],
  [/\bquestion bank\b/g, "QUESTIONBANK"],
  [/\btemplate bank\b/g, "TEMPLATEBANK"],
  [/\bmark schedules?\b/g, "MARKSCHEDULE"],
  [/\breport (?:cards?|forms?)\b/g, "REPORTCARD"],
  [/\b(?:marking|answer) keys?\b/g, "MARKINGKEY"],
  [/\bclass ?lists?\b/g, "CLASSLIST"],
  [/\b(?:take|do|mark|record) (?:the |my |a )?(?:class |daily )?(?:attendance(?: register)?|registers?|roll(?: call)?)\b/g, "mark REGISTER"],
  [/\b(?:class |attendance )?registers?\b/g, "REGISTER"],
  [/\b(?:exam|examination|test|assessment|question) papers?\b/g, "TEST"],
  [/\b(?:log|sign) ?out\b/g, "logout"],
  [/\b(?:log|sign) ?in\b/g, "login"],
  [/\bset ?up\b/g, "setup"],
  [/\b(?:phone|mobile|cell|cellphone) numbers?\b/g, "PHONENUMBER"],
];

const SAME = {
  TEST: "paper papers exam exams examination examinations test tests",
  LEARNER: "learner learners pupil pupils student students",
  make: "make making create creating set setting write writing prepare preparing",
  print: "print printing", download: "download downloading", copy: "copy copying duplicate",
  remove: "remove removing delete deleting", change: "change changing edit editing", marks: "marks", add: "add adding",
  share: "share sharing", pay: "pay paying", save: "save saving", open: "open opening", cancel: "cancel cancelling",
  mark: "mark marking", move: "move moving", upload: "upload uploading", import: "import importing",
  upgrade: "upgrade upgrading", renew: "renew renewing", forgot: "forgot forgotten forget", turn: "turn switch",
  not: "not no never without", plan: "plan plans", subscription: "subscription subscriptions",
};
const WORD = new Map(Object.entries(SAME).flatMap(([to, words]) => words.split(" ").map((w) => [w, to])));

/** Words that change nothing about what is asked. */
const SMALL = new Set(("a an the i we me us my our to of for in on at please zedexams puff app website site " +
  "do does did is are am be was will would can could should really actually just also there").split(" "));

/** What is done. These have to be in both questions, or in neither. */
const ACTIONS = ["make", "print", "download", "copy", "share", "remove", "change", "add", "open", "save", "pay", "renew",
  "upgrade", "cancel", "mark", "move", "upload", "import", "not", "forgot", "turn", "login", "logout", "setup"];

const POLITE = /^(?:(?:please|kindly|puff|hello|hi|hey|ok|okay|excuse me|good (?:morning|afternoon|evening)|thanks|thank you) )+/;
const POLITE_END = /(?: (?:please|puff|thanks|thank you))+$/;
const ME = "(?:i|we|you|one|a teacher|teachers)";
/** Each of these asks how something is done. */
const HOW = [
  new RegExp(`^(?:how|where) (?:do|can|could|should|would|must|will) ${ME} `),
  /^how to /,
  /^(?:i|we) (?:want|need|would like|am trying|wish) to /,
  /^(?:(?:can|could|will|would) you )?(?:please )?(?:show|teach|tell|help) me (?:how )?(?:to|i can|do i) /,
  /^(?:can|could|will|would) you (?:please )?explain how (?:to|i can|i) /,
  /^what is the (?:best )?way to /,
  /^(?:what are )?(?:the )?steps (?:to|for) /,
];
const KINDS = ["what", "where", "when", "why", "who", "which", "whose"];

/** Lower case, without accents, marks or short forms: "Can't" is "can not". */
function flat(text) {
  return String(text ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/\bcan'?t\b|\bcannot\b/g, "can not").replace(/\bwon'?t\b/g, "will not").replace(/n't\b/g, " not")
      .replace(/\b(?:dont|doesnt|didnt)\b/g, "do not")
      .replace(/\b(what|where|how|who|when|that|it|there)'s\b/g, "$1 is").replace(/\bi'm\b/g, "i am").replace(/\bi'd\b/g, "i would")
      .replace(/'ve\b/g, " have").replace(/'ll\b/g, " will").replace(/'re\b/g, " are").replace(/'s\b/g, "").replace(/'/g, "")
      .replace(/\bzed ?exams?\b/g, "zedexams").replace(/[^a-z0-9]+/g, " ").trim();
}

const singular = (w) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);

/** {kind, words}: the kind of question, and what is left of its words, in order. */
function readQuestion(text) {
  let t = flat(text).replace(POLITE, "").replace(POLITE_END, "");
  let kind = null;
  const many = /^how (many|much|long|often|big|far|old)\b/.exec(t);
  if (many) {
    kind = `how-${many[1]}`;
    t = t.slice(many[0].length).trim();
  } else {
    const how = HOW.find((h) => h.test(`${t} `));
    if (how) {
      kind = "how";
      t = t.replace(how, "");
    }
  }
  for (const [seen, name] of NAMES) t = t.replace(seen, name);
  const all = t.split(" ").filter(Boolean);
  if (!kind) {
    if (KINDS.includes(all[0])) kind = all.shift();
    else if (["can", "could", "may", "do", "does", "did", "is", "are", "will", "has", "have", "how"].includes(all[0])) kind = `is-${all.shift()}`;
    else kind = ACTIONS.includes(WORD.get(all[0])) ? "how" : "says";
  }
  const words = [];
  for (const w of all) {
    if (SMALL.has(w)) continue;
    const word = WORD.get(w) || (w === w.toLowerCase() ? WORD.get(singular(w)) || singular(w) : w);
    if (word !== words[words.length - 1]) words.push(word);
  }
  return {kind, words};
}

/** "How do I use it?" is a question about the page that is open. */
const hangs = (text) => /\b(?:this|these|that|it|here)\b/.test(flat(text));

/**
 * The key two questions with one answer have in common, or null when nothing is
 * left to go by. `page`: the part on the screen, for "this" and "it".
 */
function keyOf(text, page = null) {
  const {kind, words} = readQuestion(text);
  if (!words.length) return null;
  return [kind, ...words, ...(hangs(text) ? [`@${page || "?"}`] : [])].join(" ");
}

/** Where a key is kept. The words are not in it. */
const keyId = (key) => createHash("sha256").update(key).digest("hex");

/** The words to look for near questions by: at most ten, names first. */
function wordsToFind(text) {
  const words = [...new Set(readQuestion(text).words)].filter((w) => w.length > 2 && !ACTIONS.includes(w));
  const named = words.filter((w) => w === w.toUpperCase());
  return [...named, ...words.filter((w) => !named.includes(w))].slice(0, 10);
}

/** How much two questions have in common, 0 to 1. Only for putting the near ones in order. */
function nearness(a, b) {
  const [x, y] = [a, b].map((t) => new Set(readQuestion(t).words));
  const both = [...x].filter((w) => y.has(w)).length;
  return both ? (2 * both) / (x.size + y.size) : 0;
}

const APART = ["why", "when", "who"];
/**
 * May the AI's "that is the same question" be believed? Not when only one of
 * the two prints, deletes or says "not", asks why or when, or names a number.
 */
function canBeSame(a, b) {
  const [x, y] = [readQuestion(a), readQuestion(b)];
  if ([...APART, x.kind, y.kind].some((k) => (APART.includes(k) || k.startsWith("how-")) && (x.kind === k) !== (y.kind === k))) return false;
  if (ACTIONS.some((w) => x.words.includes(w) !== y.words.includes(w))) return false;
  const numbers = ({words}) => words.filter((w) => /\d/.test(w)).sort().join(" ");
  if (numbers(x) !== numbers(y)) return false;
  const named = ({words}) => words.filter((w) => w === w.toUpperCase() && /[A-Z]/.test(w));
  const [n, m] = [named(x), named(y)];
  return !n.length || !m.length || n.some((w) => m.includes(w));
}

module.exports = {flat, singular, readQuestion, hangs, keyOf, keyId, wordsToFind, nearness, canBeSame, ACTIONS};
