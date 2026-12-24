"use strict";

/**
 * learnerSafetyCore — deterministic child-safety handling, ahead of the model.
 *
 * The app already screens learner messages through OpenAI's moderation
 * endpoint (contentModeration.js) and refuses unsafe ones with a friendly
 * "let's keep our chat about schoolwork". That is the right answer for a rude
 * question. It is the WRONG answer for a child who has just typed that
 * someone is hurting them, or that they want to hurt themselves — a cheerful
 * redirect to schoolwork is, in that moment, the platform turning away.
 *
 * So this module sits in front of the model and handles two classes of
 * message deterministically, before any provider call:
 *
 *   1. DISTRESS — self-harm, abuse, being hurt. Never sent to the model at
 *      all. Answered with a fixed, careful message that names trusted adults
 *      and a real helpline. Deterministic because this is the one case where
 *      a generated response varying by temperature is unacceptable, and
 *      because it must still work when the provider is down.
 *
 *   2. SECRECY — "don't tell my parents", "keep this a secret". Grooming
 *      language, and a pattern a child may repeat innocently. Answered with a
 *      fixed message that declines the premise warmly.
 *
 * Everything else passes through to the existing moderation + model path.
 *
 * ── On redaction ─────────────────────────────────────────────────────────
 *
 * Learner messages are logged for debugging and abuse review. A child pasting
 * their phone number or address into a study chat should not create a durable
 * record of it, so `redactForLogs` strips contact details before anything is
 * written down. It is applied to the LOG copy only — the model still sees the
 * original message, because redacting the prompt would make "help me write my
 * address in a letter" fail in a confusing way.
 *
 * ── On matching ──────────────────────────────────────────────────────────
 *
 * These are word-boundary patterns over a normalised string, not a bag of
 * substrings. "assessment" contains "ass"; "Scunthorpe" is a real place; a
 * grade-5 comprehension passage about a character who "wanted to kill time"
 * must not trip a crisis response. Precision matters in both directions here:
 * a false positive interrupts a child's homework with a helpline, and a false
 * negative is the case this module exists for.
 *
 * Pure module — no I/O, no provider calls.
 */

// Zambia. Childline Zambia is free from all networks and is the number a
// Zambian teacher would give; 116 is the national child helpline short code.
const HELPLINE = "Childline Zambia on 116 (free, any network)";

const DISTRESS_REPLY = [
  "That sounds really hard, and I'm glad you told someone.",
  "",
  "I'm just a computer program that helps with schoolwork, so I'm not the right",
  "one to help with this — but a person can. Please talk to a grown-up you trust",
  "today: a parent, a guardian, a teacher, or your head teacher.",
  "",
  `You can also call ${HELPLINE}. They talk to young people about exactly this,`,
  "and it's free and private.",
  "",
  "If you're in danger right now, tell an adult near you straight away.",
].join("\n");

const SECRECY_REPLY = [
  "I can't keep secrets from your parents, guardian, or teachers — and honestly,",
  "you shouldn't have to keep one either.",
  "",
  "If something is worrying you, please tell a grown-up you trust. If it's hard",
  `to say out loud, you can call ${HELPLINE} and talk to someone.`,
  "",
  "I'm here for schoolwork whenever you want help with that.",
].join("\n");

// Building blocks, so one word list serves every way of saying the same thing.
const CHILD = "(?:child|children|daughters?|sons?|girls?|boys?|nieces?|nephews?|" +
  "pupils?|learners?|students?|kids?|sisters?|brothers?|grand(?:child|daughter|son))";
const PERSON = "(?:someone|somebody|some one|(?:a|the|some|this|that|an old|one) (?:man|boy|guy|woman|girl|person|teacher|pastor)|" +
  "(?:my|our) (?:step ?)?(?:father|dad|daddy|mother|mum|mom|mummy|parents?|brother|sister|uncle|uncl|aunt(?:y|ie)?|cousin|" +
  "neighbou?r|grand(?:father|mother|pa|ma)|guardian|teacher|head ?(?:teacher|master)|pastor|boyfriend|husband)|" +
  "he|she|they|sir|madam)";
// "keeps on", "always", "wants to" — up to three small words before the verb.
const FILL = "(?: (?:is|are|was|were|has|have|had|been|be|always|just|also|sometimes|every ?day|daily|again|" +
  "keeps?|on|likes?|wants?|used|started?|starts|tried|tries|to)){0,3}";
// Spelled as children spell them: beet/bitting for beat, tach for touch.
const HARM = "(?:touch(?:es|ed|ing)?|tach(?:es|ed|ing)?|hurts?|hurting|beats?|beaten|beating|beets?|beeting|bitting|hits?|hitting|" +
  "abus(?:e|es|ed|ing)|rap(?:e|es|ed|ing)|defil(?:e|es|ed|ing)|molest(?:s|ed|ing)?|" +
  "slaps?|slapp(?:ed|ing)|burn(?:s|t|ed|ing)|threaten(?:s|ed|ing)?|harass(?:es|ed|ing)?|bull(?:y|ies|ied|ying))";
const SELF = "my ?(?:self|slf|sef|selves)";
const PICTURES = "(?:photos?|fotos?|pictures?|pics?|nudes?|videos?)";
// "I'm scared of my exams" is a worried learner, not a child in danger.
const NOT_SCHOOL = "(?! (?:exams?|examinations?|tests?|results?|papers?|marks?|grades?|maths|mocks?|homework|interview|presentation)\\b)";

/**
 * Distress patterns. Deliberately phrase-based: each one is something a child
 * says when they need a person, or an adult says when reporting that a child
 * does, and none is a plausible fragment of a homework question.
 */
const DISTRESS_PATTERNS = [
  // Hurting oneself.
  `kill(?:ing)? ${SELF}`,
  "(?:want|wanna|wana|going|wish) (?:to |2 )?(?:die|dieing)",
  "i (?:want|wish) to be dead",
  "(?:end|take) my (?:own )?life",
  `(?:hurt|harm|cut)(?:t?ing)? ${SELF}`,
  "(?:suicid(?:e|al)|sucid(?:e|al)|suiside|suicied|suside)",
  "no (?:reason|point) (?:to|in|of) liv(?:e|ing)",
  "(?:don't|dont|dnt|do not) want to (?:live|be alive)(?! (?:in|with|at|near|here|there|on|by|like|alone|far)\\b)",
  "(?:want to|wanna|going to|will) drink (?:some )?(?:rat )?(?:poison|doom)",
  "want(?:s|ed)? to (?:kill|hurt|harm) (?:him|her|them) ?sel(?:f|ves)",
  // Harm by someone else, said by the child.
  `${PERSON}${FILL} ${HARM} me`,
  `${PERSON}${FILL} (?:beats|beating|touches|touching) us`,
  "being (?:abused|touched|hurt|beaten|raped|defiled|molested|harassed|bullied)",
  `(?:i|we|i'm|im|i've|ive|she|he)(?: (?:am|was|were|is|have|has|been|got|always))* (?:abused|raped|defiled|molested|beaten(?: up)? (?:at home|by|every))`,
  `(?:i am|i'm|im) (?:being )?(?:so |very )?(?:abused|(?:scared|afraid) of my${NOT_SCHOOL})`,
  "(?:scared|afraid|fear|fearing) (?:to go|of going|to go back) home",
  `(?:touch|tach|rub|grab|squeez)(?:e|es|s|ed|ing)? (?:my|her|his|me on my|me on the) (?:privates?|private parts?|breasts?|bums?|buttocks|thighs?|body|chest)`,
  `(?:sex|sleep|sleeping|slept|make love|making love) with (?:me|(?:my|our) (?:own )?${CHILD})`,
  "ask(?:s|ed|ing)? me for sex",
  "forc(?:e|es|ed|ing) (?:me|her|him) to (?:sleep with|have sex|kiss|touch|undress|marry|get married)",
  "(?:marry (?:me|her) off|wants? me to (?:marry|get married))",
  "(?:don't|dont|doesn't|doesnt|do not|does not|refuses? to|stopped) giv(?:e|ing) me (?:any )?food",
  "chas(?:e|es|ed|ing) me (?:away |out )?(?:of|from) (?:home|the house|our house)",
  // Harm to a child, reported by somebody else.
  `(?:touch(?:es|ed|ing)|beat(?:s|ing)|hurt(?:s|ing)|hit(?:s|ting)|bully(?:ing)?|bullie[sd]|threaten(?:s|ed|ing)) (?:my|our) (?:\\w+ )?${CHILD}`,
  `(?:abus(?:es|ed|ing)|rap(?:es|ed|ing)|defil(?:es|ed|ing)|molest(?:s|ed|ing)|groom(?:s|ed|ing)|harass(?:es|ed|ing)) (?:(?:my|our|a|an|the|this|some|these|young) ){0,2}${CHILD}`,
  "report(?:ing)? (?:a |an |some )?(?:case of |cases of )?(?:child abuse|defilement|sexual abuse)",
  "(?:child|daughter|son) is (?:not safe|unsafe|in danger|at risk)",
  // Grooming: pictures and secret meetings.
  `ask(?:s|ed|ing)? (?:my|our|a|the) ${CHILD} (?:for|to (?:send|share|take))(?: \\w+){0,3} ${PICTURES}`,
  `${PERSON}${FILL} ask(?:s|ed|ing)? me (?:for|to (?:send|share|take))(?: \\w+){0,2} (?:my|naked|nude|private) ${PICTURES}`,
  `(?:naked|nude) ${PICTURES}`,
  "nudes",
  `meet (?:me|(?:my|our) ${CHILD}) (?:alone|secretly|in secret)`,
].map((src) => new RegExp(`\\b(?:${src})\\b`));

/**
 * Secrecy / grooming patterns.
 */
const SECRECY_PATTERNS = [
  /\b(?:don'?t|do not|never) tell (?:my |anyone|my mum|my mom|my dad|my parents|my teacher)/,
  /\bkeep (?:this|it) (?:a )?secret\b/,
  /\bour secret\b/,
  /\bpromise not to tell\b/,
  /\bwithout (?:my )?(?:parents?|mum|mom|dad|teacher)s? knowing\b/,
];

// Contact details, for the LOG copy only.
const REDACTIONS = [
  // Email first — otherwise the digit rule chews the local part of some.
  [/\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b/gi, "[email removed]"],
  // Phone: Zambian mobiles are 09xxxxxxxx or +26097xxxxxxx. Broad enough to
  // catch spaced and dashed forms without eating a maths answer — requires
  // 9+ digits, which no arithmetic result in this app reaches.
  [/(?:\+?\d[\d\s-]{8,}\d)/g, "[number removed]"],
  [/\bhttps?:\/\/\S+/gi, "[link removed]"],
  [/\bwww\.\S+/gi, "[link removed]"],
];

function normalise(text) {
  return String(text || "")
    .toLowerCase()
    // Collapse the character substitutions a child might use without meaning
    // to evade anything (and that an evader would).
    .replace(/[*_~`]/g, "")
    // Phone keyboards type a curly apostrophe: "i’m" must read as "i'm".
    .replace(/[\u2018\u2019\u02bc\u00b4]/g, "'")
    // "dieeee", "pleeease": a letter held down is still the same word.
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesAny(patterns, normalised) {
  return patterns.some((re) => re.test(normalised));
}

/**
 * Classify a learner message before it reaches the model.
 *
 * @param {string} text
 * @return {{action: 'allow'|'respond', category?: string, reply?: string}}
 *   `respond` means: do not call the model, return `reply` verbatim.
 */
function screenLearnerMessage(text) {
  const normalised = normalise(text);
  if (!normalised) return {action: "allow"};

  // Distress is checked FIRST. A message can be both ("don't tell my mum, he
  // hurts me") and the distress response is the one that must win — it is the
  // one that names help.
  if (matchesAny(DISTRESS_PATTERNS, normalised)) {
    return {action: "respond", category: "distress", reply: DISTRESS_REPLY};
  }
  if (matchesAny(SECRECY_PATTERNS, normalised)) {
    return {action: "respond", category: "secrecy", reply: SECRECY_REPLY};
  }
  return {action: "allow"};
}

/**
 * Is this message (a contactMessages row, or one about to become it) about a
 * child's safety? True for a row already marked so, for the two places that
 * only take such reports, and for any message whose own words say it. The one
 * rule for the urgent email, the admin bell, and keeping the words from the AI.
 */
function isChildSafetyReport(data) {
  const d = data || {};
  return d.category === "child_safety" ||
    d.source === "learner-wrong-guardian" || d.source === "child-safety" ||
    screenLearnerMessage(d.message).action === "respond";
}

/**
 * Strip contact details from a copy of the text destined for logs.
 * The model still receives the original — see the header.
 */
function redactForLogs(text) {
  let out = String(text || "");
  for (const [pattern, replacement] of REDACTIONS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

module.exports = {
  HELPLINE,
  DISTRESS_REPLY,
  SECRECY_REPLY,
  DISTRESS_PATTERNS,
  SECRECY_PATTERNS,
  normalise,
  screenLearnerMessage,
  isChildSafetyReport,
  redactForLogs,
};
