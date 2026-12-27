/**
 * The WhatsApp helper's ready answers: what a parent or teacher is told about
 * joining, prices, paying, past papers and signing in, and how they reach a
 * person. No AI writes or reads anything here, so an answer costs nothing but
 * the WhatsApp message.
 *
 * A person picks a LETTER from the menu. Letters, not numbers: 1, 2 and 3
 * already answer "who is writing?" (bongaAudience.js). Typed words are matched
 * to a topic only when they plainly name one; anything else gets the menu.
 *
 * Prices, plan sizes and free amounts are read from the catalogues the server
 * charges and meters against, so an answer cannot quote an old price. Every
 * other sentence describes what the site does today: change it here when the
 * site changes. Held by `test:whatsapp-answers`.
 *
 * School questions are a later stage. They belong behind the same menu (a new
 * letter), on the same number, and must stay a help to ZedExams' own notes and
 * papers: Meta does not allow a WhatsApp business number whose main job is a
 * general AI assistant.
 *
 * Pure: no Firebase, no network.
 */

const {PLANS} = require("../../plans");
const {PLAN_LIMITS, STARTER_PAPERS, STARTER_DOWNLOAD_DAYS} = require("../../teacherTools/teacherPlans");
const {LEARNER_TRIAL_DAYS} = require("../../learnerTrial/learnerTrialCore");

const SUPPORT_EMAIL = "support@zedexams.com";
const MINUTE_MS = 60 * 1000;
// How long "write your question and a person will read it" waits for one.
const PERSON_WAIT_MS = 30 * MINUTE_MS;
// After a person at ZedExams writes to this number from the phone, the helper
// leaves the chat to them for this long.
const STAFF_QUIET_MS = 12 * 60 * MINUTE_MS;

const kwacha = (planId) => `K${PLANS[planId].priceZMW.toLocaleString("en-US")}`;
const some = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lines = (...parts) => parts.join("\n");

const FOLLOW_UP = "Reply M for the menu, or P for a person.";

const parentAnswers = {
  join: () => lines(
      "Joining is free. The learner makes the account at zedexams.com/register with an email and password, or with Google." +
        " Grade 7 is open now.",
      "",
      "If the learner is under 18, we email a parent or guardian to approve the account. They can already read notes" +
        " and past papers while they wait.",
  ),
  prices: () => lines(
      "Free: Today's Quiz every day, the start of every note, every past paper to read, and free questions in every" +
        " past paper quiz.",
      "",
      `Premium opens everything: ${kwacha("day_pass")} for 24 hours, ${kwacha("weekly")} for a week or ` +
        `${kwacha("monthly")} for a month.`,
      "",
      `A learner who has never paid can try everything free for ${some(LEARNER_TRIAL_DAYS, "day", "days")}.` +
        " In the Android app, Google Play shows its own price.",
  ),
  pay: () => lines(
      "1. Sign in at zedexams.com with the learner's account.",
      "2. Open Settings, then My plan, and choose a plan.",
      "3. Type your Airtel, MTN or Zamtel number and approve the payment on your phone with your PIN.",
      "",
      "If the learner is under 18, you can pay even if you have not approved our email yet.",
      "",
      "You pay once and it stops by itself. In the Android app you pay through Google Play, and that renews until you" +
        " cancel it there.",
      "",
      "Pay only inside ZedExams. We never ask for your PIN.",
  ),
  papers: () => lines(
      "Grade 7 past papers are at zedexams.com/papers. The list is open to everyone, and opening a paper needs a free" +
        " account.",
      "",
      `Reading the papers is free. Each paper's quiz has free questions, and Premium (from ${kwacha("day_pass")}) opens` +
        " all of them.",
  ),
  about: () => lines(
      "ZedExams helps Grade 7 learners get ready for their exams: notes, quizzes, past papers and learning games. Their" +
        " scores and weak topics show under My progress.",
      "",
      "It works on a phone or computer at zedexams.com, and there is an Android app on Google Play.",
  ),
};

const teacherAnswers = {
  join: () => lines(
      "Joining is free. Go to zedexams.com/register, choose Teacher, and sign up with your email or with Google.",
      "",
      `Before paying you can make ${some(STARTER_PAPERS.lesson_plan, "lesson plan", "lesson plans")}, ` +
        `${some(STARTER_PAPERS.scheme_of_work, "scheme of work", "schemes of work")} and ` +
        `${some(STARTER_PAPERS.assessment, "test paper", "test papers")} with AI, in total. Tap Start free when you are` +
        " ready.",
  ),
  prices: () => lines(
      `Pro: ${kwacha("pro_monthly")} a month or ${kwacha("pro_yearly")} a year. ` +
        `${PLAN_LIMITS.pro.lesson_plan} lesson plans, ${PLAN_LIMITS.pro.scheme_of_work} schemes of work and ` +
        `${PLAN_LIMITS.pro.assessment} test papers a month.`,
      "",
      `Max: ${kwacha("max_monthly")} a month or ${kwacha("max_yearly")} a year. About ${PLAN_LIMITS.max.lesson_plan} of` +
        " each a month.",
      "",
      "Both download as Word and PDF. In the Android app, Google Play shows its own price. More at zedexams.com/pricing",
  ),
  pay: () => lines(
      "1. Sign in at zedexams.com and open Subscription in the menu.",
      "2. Choose Pro or Max.",
      "3. Type your Airtel, MTN or Zamtel number and approve the payment on your phone with your PIN.",
      "",
      "You pay once and it stops by itself. In the Android app you pay through Google Play, and that renews until you" +
        " cancel it there.",
      "",
      "Pay only inside ZedExams. We never ask for your PIN.",
  ),
  papers: () => lines(
      "Grade 7 past papers are at zedexams.com/papers. The list is open to everyone. To open a paper, sign in with your" +
        " teacher account. Reading them is free.",
  ),
  about: () => lines(
      "Teachers use ZedExams to make lesson plans, schemes of work and test papers with marking keys, and to keep the" +
        " class list and class register.",
      "",
      "Everything you make is saved in My Library. Open a document there to download it as Word or PDF. Free starter" +
        ` downloads stay open for ${STARTER_DOWNLOAD_DAYS} days after your last free paper; Pro and Max download all.`,
  ),
};

const sharedAnswers = {
  paid: () => lines(
      "Please do not pay a second time. When the network confirms a payment, the plan opens by itself, usually in a few" +
        " minutes. We also check waiting payments every hour.",
      "",
      "Still not open? Reply P, then send the phone number that paid, the amount and the time. Never send your PIN.",
  ),
  signin: () => lines(
      "Go to zedexams.com/login and tap Forgot password. We email you a link to make a new one. Look in Spam too.",
      "",
      "If you joined with Google, tap the Google button instead.",
      "",
      "Still stuck? Reply P for a person. Never send us your password.",
  ),
  remove: () => lines(
      "You can ask for an account and its information to be deleted at zedexams.com/delete-account. You do not have to" +
        " sign in.",
  ),
};

// The menu, in order. `remove` has no letter: it is answered when asked for.
const MENU = [
  ["A", "join", "Join ZedExams"],
  ["B", "prices", "Prices"],
  ["C", "pay", "How to pay"],
  ["D", "paid", "I paid but it is not open"],
  ["E", "papers", "Past papers"],
  ["F", "about", "What ZedExams has"],
  ["G", "signin", "I can't sign in"],
];
const PERSON_LETTER = "P";
const MENU_LETTER = "M";

const menuText = (lead) => lines(
    lead,
    ...MENU.map(([letter, , label]) => `${letter} = ${label}`),
    `${PERSON_LETTER} = Talk to a person`,
);

const HELLO = "Hello! Please send your question, or reply with one letter:";
const THANKS_WHO = "Thank you. Please send your question, or reply with one letter:";
const NOT_SURE = "Sorry, I am an automatic helper and I did not follow that. Reply with one letter:";
const ASK_PERSON = "Please write your question in one message, and a person at ZedExams will read it." +
  " Do not send a password or PIN.";
const PERSON_TOLD = "Thank you. A person at ZedExams will read your message and get back to you. You can also email " +
  `${SUPPORT_EMAIL}.`;
const PERSON_FAILED = `Sorry, I could not pass your message on. Please email ${SUPPORT_EMAIL}.`;
// Sent to anyone, before we know who they are: a voice message from a child
// cannot be checked, so the helpline is always in it.
const CANNOT_OPEN = "Sorry, this number cannot open pictures or voice messages. Please type your message." +
  "\n\nIf a child is in danger, call Childline on 116 now. It is free.";

/** The letter somebody picked ("b", "B.", "option b", "(B)"), or null. */
function readLetter(text) {
  const m = /^\W*(?:(?:option|letter|reply)\s+)?([a-gmp])\W*$/i.exec(String(text || "").trim());
  return m ? m[1].toUpperCase() : null;
}

const PERSON_RE = /\b(?:(?:talk|speak|chat|write) (?:to|with) (?:a |an |the |your |some ?)?(?:person|human|agent|some ?one|body|somebody|staff|team|manager|owner|director|customer care)|(?:real|actual|live) (?:person|human)|human being|customer (?:care|service)|call me|phone me)\b/i;

// First match wins, so the more particular worry stands before the general one:
// "I paid but it won't open" is about a payment, not about how to pay.
const TOPICS = [
  ["paid", /\b(?:(?:have|had|already|just|we|i|she|he|they) (?:\w+ )?paid|paid (?:but|and|for|yesterday|today|already|k ?\d)|money (?:was |has been |is )?(?:taken|deducted|gone)|deducted|(?:was|been|got) charged|payment (?:\w+ ){0,3}(?:fail\w*|pending|not|didn'?t|did not|stuck|problem|issue|error)|refund|paid twice|double pay\w*)\b/i],
  ["remove", /\b(?:delete|remove|close) (?:\w+ ){0,2}account\b/i],
  ["signin", /\b(?:forg[eo]t\w*|reset|lost|change) (?:\w+ ){0,2}pass ?words?|\bpass ?word (?:\w+ ){0,3}(?:not|wrong|forgotten|incorrect)|\b(?:can'?t|cannot|can not|unable to|fail\w* to|won'?t let (?:me|him|her|us)) (?:sign|log) ?in\b|\b(?:sign|log) ?in (?:\w+ ){0,2}(?:problem|issue|error|fail\w*|not)\b/i],
  ["pay", /\bhow (?:do|can|to|should|does|will) (?:\w+ ){0,3}(?:pay|subscribe|upgrade|buy)\b|\b(?:mtn|airtel|zamtel|mobile money|momo|visa|bank card|debit card)\b|\bwhere (?:do|can|to) (?:\w+ ){0,2}pay\b/i],
  ["prices", /\b(?:how much|prices?|pricing|costs?|fees?|charges?|plans? (?:do|are|cost)|premium|is it free|free or)\b/i],
  ["papers", /\bpast ?papers?\b|\becz papers?\b|\bpast exam\w*\b/i],
  ["join", /\b(?:how (?:do|can|to) (?:\w+ ){0,3}(?:join|register|sign ?up|start|enrol\w*)|register (?:my|our|a) (?:child|son|daughter|learner|kid)|(?:sign ?up|create (?:an )?account|open (?:an )?account)|(?:approve|approval|consent) (?:\w+ ){0,2}(?:email|account|link))\b/i],
  ["about", /\b(?:what (?:is|does|are) (?:\w+ ){0,2}zed ?exams?|what (?:do|can) (?:you|i|we|it) (?:offer|do|have|get|make)|which grades?|what grades?|more (?:info\w*|details)|tell me (?:more )?about)\b/i],
];

/** The topic these words plainly name, or null. */
function matchTopic(text) {
  const t = String(text || "").replace(/[\u2018\u2019\u00b4`]/g, "'");
  const hit = TOPICS.find(([, re]) => re.test(t));
  return hit ? hit[0] : null;
}

const HELLO_RE = /^(?:hi+|hie|hey|hello|hallo|good (?:morning|afternoon|evening|day)|muli (?:bwanji|shani)|mwabombeni|mwauka|how are you|menu|help|start)\b/i;
const THANKS_RE = /^(?:thanks?|thank (?:you|u)|thx|zikomo|natotela|twalumba|ok(?:ay)?|noted|great|cool|fine|alright|sure|bye|no|yes)\b/i;

/** Short words with nothing to answer: 'hello', 'thanks', or null. */
function smallTalk(text) {
  const t = String(text || "").trim();
  if (!t || t.includes("?")) return null;
  const said = t.replace(/[^\p{L}\p{N}' ]/gu, " ").trim();
  if (!said) return "thanks"; // a thumbs up, a smile
  if (said.split(/\s+/).length > 5) return null;
  return HELLO_RE.test(said) ? "hello" : THANKS_RE.test(said) ? "thanks" : null;
}

/** The ready answer to one topic for a parent or a teacher, or "". */
function answerText(topic, audience) {
  const own = audience === "teacher" ? teacherAnswers : parentAnswers;
  const write = own[topic] || sharedAnswers[topic];
  return write ? `${write()}\n\n${FOLLOW_UP}` : "";
}

/**
 * What to do with one typed message from a known parent or teacher.
 *
 * @param {Object} args
 * @param {string} args.text
 * @param {'parent'|'teacher'} args.audience
 * @param {boolean} [args.justSaidWho]   the message only answered "who is writing?"
 * @param {number|null} [args.personAskedAt]  when we asked them to write to a person (ms)
 * @param {number} args.now              ms
 * @returns {{kind: string, reply: string, toPerson: boolean, askingPerson: boolean}|null}
 *   null: nothing here answers it (the caller sends the menu, or asks the AI
 *   when that is on). An empty reply means nothing needs saying.
 */
function readyAnswer({text, audience, justSaidWho = false, personAskedAt = null, now}) {
  const say = (kind, reply, more) => ({kind, reply, toPerson: false, askingPerson: false, ...more});
  if (justSaidWho) return say("menu", menuText(THANKS_WHO));

  const letter = readLetter(text);
  if (letter === PERSON_LETTER) return say("person", ASK_PERSON, {askingPerson: true});
  if (letter === MENU_LETTER) return say("menu", menuText(HELLO));
  if (letter) {
    const topic = MENU.find(([l]) => l === letter)[1];
    return say(topic, answerText(topic, audience));
  }

  const small = smallTalk(text);
  const waiting = Boolean(personAskedAt) && now - personAskedAt < PERSON_WAIT_MS;
  if (waiting) {
    return small ? say("person", ASK_PERSON, {askingPerson: true}) : say("toPerson", PERSON_TOLD, {toPerson: true});
  }
  if (small === "hello") return say("menu", menuText(HELLO));
  if (small === "thanks") return say("thanks", "");

  if (PERSON_RE.test(text)) return say("person", ASK_PERSON, {askingPerson: true});
  const topic = matchTopic(text);
  return topic ? say(topic, answerText(topic, audience)) : null;
}

module.exports = {
  MENU,
  NOT_SURE,
  ASK_PERSON,
  PERSON_TOLD,
  PERSON_FAILED,
  CANNOT_OPEN,
  PERSON_WAIT_MS,
  STAFF_QUIET_MS,
  answerText,
  matchTopic,
  menuText,
  readLetter,
  readyAnswer,
  smallTalk,
};
