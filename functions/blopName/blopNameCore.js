/**
 * Blop says a learner's first name: the rules, with no I/O.
 *
 * "Hello, Grace!" is recorded ONCE for each first name, in the voice of Blop's
 * other lines, and every Grace after that hears the same file. A name goes to
 * ElevenLabs, a company outside ZedExams, so everything here leans towards not
 * sending one: the admin switch starts off, a child's grown-up must have said
 * yes, only the first word of the name is used, and anything that does not look
 * like a name is refused. Refused, late and failed all end the same way for the
 * learner: Blop's ordinary recorded hello, with no wait.
 */

"use strict";

const {createHash} = require("node:crypto");

/** Emma, the voice of Blop's recorded lines, and the model they were made with. */
const BLOP_VOICE = "oClOrzqamOXmtcB8iqTj";
const BLOP_MODEL = "eleven_v4";

/** The admin's switch, and what has been recorded so far. Both admin-only by the settings rule. */
const SWITCH_PATH = "settings/blopName";
const COUNTS_PATH = "settings/blopNameCounts";

/** ElevenLabs charges about one credit a letter: a hello is 10 to 20 of them. */
const LIMITS = Object.freeze({
  namesPerDay: 40,
  namesPerMonth: 400,
  creditsPerMonth: 5000,
  newNamesPerLearnerPerDay: 2,
});
// A recording that has not come back by now is not coming; one that failed is tried another day.
const MAKING_FOR_MS = 2 * 60 * 1000;

/** On only when an admin has said so. A missing or unreadable doc is off. */
const nameSwitchOn = (doc) => Boolean(doc && doc.enabled === true);

// Not names, though someone may type them where a name goes.
const NOT_NAMES = new Set([
  "admin", "administrator", "anonymous", "baby", "blop", "boss", "boy", "child", "girl", "grade", "guest", "hello",
  "king", "learner", "member", "name", "nobody", "none", "null", "parent", "puff", "pupil", "queen", "school",
  "someone", "student", "teacher", "test", "tester", "testing", "undefined", "unknown", "user", "zedexams", "zing",
]);
const TITLES = new Set(["mr", "mrs", "ms", "miss", "master", "sir", "madam", "dr"]);
// Whole words only where a real name holds the same letters (Shitima, Kassim, Dickson).
const RUDE_WORDS = new Set([
  "arse", "ass", "bastard", "bitch", "boob", "boobs", "bum", "butt", "cock", "crap", "damn", "devil", "dick", "dumb",
  "fart", "fool", "hell", "hitler", "hoe", "idiot", "kill", "killer", "lucifer", "mad", "moron", "murder", "nude",
  "piss", "poo", "poop", "porn", "pussy", "rape", "rapist", "satan", "sex", "sexy", "shit", "slut", "stupid", "suck",
  "terrorist", "tits", "ugly", "wanker", "whore",
]);
const RUDE_ANYWHERE = /fuck|cunt|nigg(?:er|a)|penis|vagina|asshole|motherf|dickhead|bullshit/;

const plain = (word) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The first name Blop may say, as it should be read ("GRACE banda" → "Grace"),
 * or null when there is nothing that looks like one.
 */
function sayableName(profile) {
  const text = [profile?.preferredName, profile?.displayName].find((v) => typeof v === "string" && v.trim()) || "";
  const words = text.normalize("NFC").slice(0, 200).replace(/[’`]/g, "'").trim().split(/\s+/);
  const first = TITLES.has(plain(words[0]).replace(/\./g, "")) ? words[1] : words[0];
  if (!first || first.length < 2 || first.length > 20) return null;
  if (!/^\p{Script=Latin}+(?:['-]\p{Script=Latin}+)*$/u.test(first)) return null;
  const bare = plain(first);
  const letters = bare.replace(/[^a-z]/g, "");
  if (!/[aeiouy]/.test(letters) || /(.)\1\1/.test(letters) || /[^aeiouy]{6}/.test(letters)) return null;
  if (NOT_NAMES.has(letters) || RUDE_WORDS.has(letters) || RUDE_ANYWHERE.test(letters)) return null;
  if (bare.split(/['-]/).some((part) => RUDE_WORDS.has(part))) return null;
  return first.toLowerCase().replace(/(^|['-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
}

const helloFor = (name) => `Hello, ${name}!`;

/**
 * May this learner's name be sent out? Only an adult learner's, or a child's
 * whose grown-up has approved the account. An account from before the approval
 * was asked for (`migration-grace`) has nobody's yes, so it waits like a
 * pending one.
 */
const APPROVED = new Set(["adult-learner", "guardian-approved", "link-approved"]);
const mayRecordName = (user, access) => user?.role === "learner" && Boolean(access) && !access.limited && APPROVED.has(access.reason);

/** Where a hello is kept. The name is not in it: the key is a mark made from it. */
function recordingKey(name) {
  return createHash("sha256").update([BLOP_VOICE, BLOP_MODEL, helloFor(name)].join("\n")).digest("hex");
}
const recordingPath = (key) => (/^[a-f0-9]{64}$/.test(key) ? `blop-names/${key}.mp3` : null);

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/**
 * May one more name be recorded now? Decided inside a transaction on the counts
 * doc, and counted BEFORE the recording is asked for: what fails may have been
 * charged too.
 *
 * @return {{ok: true, next: object} | {ok: false, reason: string}}
 */
function reserveName(counts, {key, uid, credits, nowMs}) {
  const day = dayOf(nowMs);
  const month = day.slice(0, 7);
  const c = counts || {};
  const today = c.day === day ? c : {};
  const thisMonth = c.month === month ? c : {};
  const making = Object.fromEntries(Object.entries(c.making || {}).filter(([, at]) => nowMs - at < MAKING_FOR_MS));
  const failed = today.failed || {};
  const byLearner = today.byLearner || {};
  if (making[key]) return {ok: false, reason: "making"};
  if (failed[key]) return {ok: false, reason: "failed-today"};
  if (count(byLearner[uid]) >= LIMITS.newNamesPerLearnerPerDay) return {ok: false, reason: "learner-limit"};
  if (count(today.dayNames) >= LIMITS.namesPerDay) return {ok: false, reason: "day-limit"};
  if (count(thisMonth.monthNames) >= LIMITS.namesPerMonth) return {ok: false, reason: "month-limit"};
  if (count(thisMonth.monthCredits) + credits > LIMITS.creditsPerMonth) return {ok: false, reason: "credit-limit"};
  return {
    ok: true,
    next: {
      day,
      dayNames: count(today.dayNames) + 1,
      failed,
      byLearner: {...byLearner, [uid]: count(byLearner[uid]) + 1},
      month,
      monthNames: count(thisMonth.monthNames) + 1,
      monthCredits: count(thisMonth.monthCredits) + credits,
      totalNames: count(c.totalNames) + 1,
      totalCredits: count(c.totalCredits) + credits,
      making: {...making, [key]: nowMs},
    },
  };
}

/** The counts once a recording has come back, or has not. */
function settleName(counts, {key, ok, nowMs}) {
  const c = counts || {};
  const making = {...(c.making || {})};
  delete making[key];
  const failed = c.day === dayOf(nowMs) ? {...(c.failed || {})} : {};
  if (!ok) failed[key] = true;
  return {...c, making, failed};
}

module.exports = {
  BLOP_VOICE, BLOP_MODEL, SWITCH_PATH, COUNTS_PATH, LIMITS,
  nameSwitchOn, sayableName, helloFor, mayRecordName, recordingKey, recordingPath, reserveName, settleName,
};
