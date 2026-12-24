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
// Hyphens are spaces by now (normalise): "step-father", "brother-in-law".
const CHILD = "(?:child|children|daughters?|sons?|girls?|boys?|nieces?|nephews?|" +
  "pupils?|learners?|students?|kids?|sisters?|brothers?|grand ?(?:child|daughter|son))";
const FAMILY = "(?:(?:step ?)?(?:father|dad|daddy|mother|mum|mom|mummy|parents?|brother|sister)(?: in law)?|" +
  "uncle|uncl|aunt(?:y|ie)?|cousin(?: (?:brother|sister))?|grand ?(?:father|mother|pa|ma|parents?)|guardian|husband|boyfriend|girlfriend)";
// With or without "my": children write "mum beats me" and "uncle touched me".
const PERSON = `(?:someone|somebody|some one|(?:a|the|some|this|that|an old|one) (?:man|boy|guy|woman|girl|person)|` +
  `(?:some|the|these|those|other|big|older) (?:men|boys|guys|girls|people)|${FAMILY}|` +
  "neighbou?rs?|teachers?|head ?(?:teacher|master)|pastor|driver|conductor|maid|house ?(?:help|girl|boy)|boss|landlord|" +
  "(?:my|our) (?:friends?|classmates?)|bull(?:y|ies)|he|she|they|sir|madam)";
// "keeps on", "always", "wants to" — up to three small words before the verb.
const FILL = "(?:'s|'re|'ll|'ve)?(?: (?:he|she|they|is|are|was|were|has|have|had|been|be|always|just|also|sometimes|every ?day|daily|again|" +
  "keeps?|on|likes?|wants?|used|started?|starts|tried|tries|trying|will|going|to)){0,3}";
// Spelled as children spell them: beet/bitting for beat, tach for touch.
const BEAT = "(?:beats?|beaten|beating|beets?|beeting|bitting|hits?|hitting|whip(?:s|ped|ping)?)";
const HARM = `(?:touch(?:es|ed|ing)?|tach(?:es|ed|ing)?|hurts?|hurting|${BEAT}|` +
  "abus(?:e|es|ed|ing)|rap(?:e|es|ed|ing)|defil(?:e|es|ed|ing)|molest(?:s|ed|ing)?|" +
  "slaps?|slapp(?:ed|ing)|burn(?:s|t|ed|ing)|threaten(?:s|ed|ing)?|harass(?:es|ed|ing)?|bull(?:y|ies|ied|ying))";
const HARMED = "(?:raped|defiled|molested|abused|beaten|assaulted)";
const SELF = "my ?(?:self|slf|sef|selves)";
const PICTURES = "(?:photos?|fotos?|pictures?|pics?|nudes?|videos?)";
const POISON = "(?:poison|doom|rat ?(?:poison|ex|tox)|pesticides?|bleach|jik)";
const DOSE = "(?:tablets?|pills?|medicines?)";
// "I'm scared of my exams" is a worried learner, not a child in danger.
const NOT_SCHOOL = "(?! (?:exams?|examinations?|tests?|results?|papers?|marks?|grades?|maths|mocks?|homework|interview|presentation)\\b)";
// "Tired of living in a village" is not "tired of living".
const NOT_A_PLACE = "(?! (?:in|with|at|near|here|there|on|by|like|alone|far)\\b)";

// "My mum will kill me if I fail" is what everybody says about a test.
const NOT_REALLY = "(?! (?:if i (?:fail|get (?:a |an )?(?:low|bad|poor|zero|less|\\d)|lose (?:the|this|my)|come (?:last|late)|am late|(?:don't|dont) (?:pass|finish))|" +
  "for (?:failing|losing|breaking|being late)|when (?:he|she|they) (?:sees?|hears?) (?:my|the|these) (?:marks|results?|report|scores?))\\b)";

// ── Everyday talk that uses the same words ────────────────────────────────
// The site has races, leaderboards and a Spelling Bee, so "she is beating me"
// is often about points. Only these phrases are taken out before the distress
// check, and only when the game or the score is named straight after: the rest
// of the message is still read, and "beat me at home" is never one of them.
const GAME = "(?:leader ?boards?|races?|games?|gaming|chess|draughts|checkers|ludo|cards|football|soccer|netball|volleyball|" +
  "basketball|sports?|quiz(?:zes)?|spelling(?: bee)?|bee|number path|duels?|challenges?|match(?:es)?|competitions?|contests?|" +
  "tournaments?|ranks?|rankings?|points?|marks?|scores?|goals?|level)";
const GAME_WORDS = "(?:(?:the|a|this|that|our|my|every|games?|weekly|daily|last|first|final|friendly|online|number|spelling|" +
  "grade ?\\d*|live|zed ?exams|only|just|\\d+|one|two|three|four|five|six|seven|eight|nine|ten) ){0,4}";
const IN_A_GAME = `(?: (?:every (?:time|week|day|single time)|always|again|today|yesterday|now|all the time|a lot))?(?: with)? (?:at|in|on|by|${GAME_WORDS}(?=points?|marks?|goals?)) ?${GAME_WORDS}${GAME}\\b` +
  // "On sports day" and "at the football match" say where, not at what.
  "(?! (?:day|field|room|ground|pitch|lesson|period|time|teacher|master|match)\\b)";
// A real beating can happen at a football match too.
const NOT_A_BEATING = "(?!.*\\b(?:stick|belt|cane|hose ?pipe|fists?|slap\\w*|blood|bleed\\w*|bruis\\w*|swollen|cry|crying|scared|afraid|drunk|punish\\w*)\\b)";
const US = "(?:me|us|(?:my|our|his|her) \\w+)";
const ORDINARY = [
  `${BEAT} ${US}(?! at (?:the|a) (?:\\w+ )?match\\b)${IN_A_GAME}${NOT_A_BEATING}`,
  `(?:friends?|classmates?|brother|sister|cousin)${FILL} ${BEAT} me in (?:the |every |all )?(?:maths?|mathematics|english|science|social studies|subjects?|tests?|exams?)\\b${NOT_A_BEATING}`,
  `${BEAT} ${US} to (?:it|the top|first|number one)\\b`,
  `(?:on|in) (?:the )?(?:games? )?(?:leader ?boards?|spelling bee|number path|rankings?),? (?:\\w+ ){0,4}${BEAT} ${US}\\b${NOT_A_BEATING}`,
  `beaten(?: by(?: \\w+){1,3}?)?${IN_A_GAME}${NOT_A_BEATING}`,
  "hit(?:s|ting)? (?:me|us) (?:up\\b|with (?:(?:a|an|the|some|so|too|many|more|another|this|that|hard|harder|difficult|big) ){0,3}(?:questions?|homework|tests?|quiz(?:zes)?|fees?|bills?)\\b)",
  "hit(?:s|ting)? (?:my|our) (?:\\w+ )?(?:limits?|targets?|goals?|quota)\\b",
  "(?:die|dying|dead) (?:of |with |from )?(?:laughing|laughter)\\b",
  "at risk of (?:failing|losing|missing|being late|coming last)\\b",
  "not safe on the (?:timetable|register|list|system)\\b",
  "(?:app|site|website|screen|phone|computer|light|brightness|colou?rs?)(?: is| are)? hurt(?:s|ing)? (?:my|our) (?:\\w+ ){0,2}eyes\\b",
  "threaten(?:s|ed|ing)? (?:my|our) (?:\\w+ )?\\w+ with (?:expulsion|suspension|detention)\\b",
  // A line quoted from a passage or a story, asked about as schoolwork.
  "\"[^\"]*\"(?=.*\\b(?:figure of speech|passage|comprehension|poem|character)\\b)",
  "(?<=\\b(?:passage|comprehension|poem)\\b[^\"]*)\"[^\"]*\"",
].map((src) => new RegExp(`${/^["(]/.test(src) ? "" : "\\b"}${src}`, "g"));
// "What is suicide?", "the causes of suicide": a question about the word, in a
// message that speaks of nobody.
const ABOUT_SUICIDE = new RegExp("\\b(?:what|define|meaning|types?|causes?|effects?|rates?|essay|topic|is) " +
  "(?:(?:is|are|of|on|about|the|a|word|term|and) ){0,3}suicide\\b" +
  "(?!.*\\b(?:methods?|how|ways?|easy|easiest|quick|best|painless|pills?|thoughts?|notes?|help)\\b)", "g");
const SOMEBODY = /\b(?:i|i'm|im|i've|me|my|he|she|friend)\b/;

function withoutOrdinaryTalk(normalised) {
  const words = ORDINARY.reduce((text, re) => text.replace(re, " "), normalised);
  return (SOMEBODY.test(normalised) ? words : words.replace(ABOUT_SUICIDE, " ")).replace(/\s+/g, " ");
}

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
  "wish i (?:was|were) (?:dead|never born|not born)",
  "feel(?:s|ing)? like (?:i am |i'm |im )?(?:dying|ending it)",
  `tired of (?:living|life|being alive)${NOT_A_PLACE}`,
  "life is not worth living",
  "end it all",
  "(?:don't|dont|dnt|do not) want to be here any ?more",
  "(?:end|take) my (?:own )?life",
  `hang(?:ing)? ${SELF}`,
  `(?:hurt|harm|cut)(?:t?ing)? ${SELF}`,
  "(?:suicid(?:e|al)|sucid(?:e|al)|suiside|suicied|suside)",
  "no (?:reason|point) (?:to|in|of) liv(?:e|ing)",
  "(?:don't|dont|dnt|do not) want to (?:live|be alive)" + NOT_A_PLACE,
  `(?:want to|wanna|going to|will) (?:drink|take|swallow) (?:some )?${POISON}`,
  `(?:i|i've|she|he|(?:my|our) \\w+)(?: (?:just|have|has|already))* (?:took|taken|drank|drunk|swallowed) (?:some |the |a lot of )?${POISON}`,
  `i(?: (?:just|have|already))* (?:took|taken|swallowed) (?:too many|a lot of|all (?:the|my)) (?:\\w+ )?${DOSE}`,
  `(?:${DOSE}|${POISON}) (?:and|to|so (?:that )?i can|so i) die`,
  // Bemba and Nyanja: "I want to die", "I want to kill myself".
  "(?:ndefwaya|ndefuna|ndifuna|ndikufuna|nifuna|nikufuna) (?:uku|ku)(?:fwa|fa|ipaya|zipaya|dzipha|zipha)",
  "want(?:s|ed)? to (?:kill|hurt|harm) (?:him|her|them) ?sel(?:f|ves)",
  `(?:(?:my|our) (?:\\w+ )?(?:${CHILD}|friend|classmate)|she|he|someone)(?: \\w+){0,3} (?:cutting|cuts|harming|harms|hurting|hurts) (?:him|her|them) ?sel(?:f|ves)`,
  // Harm by someone else, said by the child.
  `${PERSON}${FILL} ${HARM} me`,
  `${PERSON}${FILL} (?:beats|beating|touches|touching|whips|whipping) us`,
  `${BEAT} (?:me|us) with (?:a |an |the |his |her )?(?:\\w+ )?(?:stick|belt|cane|hose ?pipe|wire|whip|iron|shoe)`,
  "(?:stick|belt|cane|hose ?pipe|wire|whip) to (?:beat|hit|whip) (?:me|us)",
  // No matter who, or how far back in the sentence they were named.
  "(?:rap(?:e|es|ed|ing)|defil(?:e|es|ed|ing)|molest(?:s|ed|ing)?) (?:me|us|her|him)",
  "sexual(?:ly)? (?:abus(?:es|ed|ing)|assault(?:s|ed|ing)|harass(?:es|ed|ing))",
  "(?:man|boy|guy|teacher|uncle)(?: \\w+){0,6} touch(?:es|ed|ing) me",
  `${PERSON}${FILL} touch(?:es|ed|ing) (?:girls|boys|pupils|learners|students|children|kids|her(?=$|[.,!?]| (?:at|every|and|when)\\b))`,
  "(?:father|dad|daddy|uncle|teacher|pastor|boss|in law) sleeps with me",
  `${PERSON}${FILL} burn(?:s|t|ed) my (?:hands?|arms?|legs?|face|body|back)`,
  "(?:ask(?:s|ed)?|tells?|told|makes?|made|forc(?:es|ed)|wants?|wanted) me to (?:undress|strip|take off my)",
  "bull(?:y|ies)(?: \\w+){0,7} (?:beat|hit) me",
  `pour(?:s|ed|ing)? (?:hot|boiling) (?:water|oil|porridge) on (?:me|my|us|(?:my|our) ${CHILD})`,
  `${PERSON}(?: \\w+){0,4} (?:will|(?:wants?|wanted|going|trying|tried|threaten(?:s|ed|ing)?) to|gonna) (?:kill|stab|strangle) me${NOT_REALLY}`,
  // Nyanja and Bemba: "he / they beat me", "he touched me", "he raped me".
  "b?a(?:ku|ma|na|la)(?:ni|ndi)(?:menya|gwilila|gwirira|gwiririra|toucha|tacha)",
  "b?a(?:la|le|li)nguma",
  // Kept in, followed, undressed, or visited at night.
  `${PERSON}${FILL} lock(?:s|ed|ing)? me (?:up|(?:in|inside)(?: (?:the|a|my|his|her))? (?:house|room|bed ?room|toilet|store))`,
  "(?:someone|somebody|(?:a|some|this|that|an old) (?:man|guy|stranger)|some men) (?:is |was |keeps |keeps on )*(?:following|follows|followed|stalking) me(?! (?:on|back|in)\\b)",
  "(?:remov(?:e|es|ed|ing)|took off|takes off|taking off|tore) (?:all )?my clothes",
  `${PERSON}${FILL} (?:comes?|came|coming|enters?|entered) (?:in |into |to |in to )?my (?:bed ?room|room|bed)(?: \\w+){0,4} (?:night|asleep|sleeping)`,
  "hands? (?:under|inside|in) my (?:skirt|dress|clothes|shirt|blouse|pants?|panties|underwear|trousers|uniform)",
  "play(?:s|ed|ing)? with my (?:body|breasts?|privates?|private parts?|bums?)",
  "forc(?:e|es|ed|ing) (?:him|her|them) ?sel(?:f|ves) on (?:me|us|her|him)",
  `(?:did|does|do|doing|done) (?:\\w+ )?bad (?:things|manners) (?:to|with|on) (?:me|us|(?:my|our) ${CHILD})`,
  `(?:teacher|sir|pastor|man|boss|uncle|cousin|someone|he|(?:step ?|grand ?)(?:father|dad|brother)|in law)${FILL} kiss(?:es|ed|ing)? me`,
  "being (?:abused|touched|hurt|beaten|raped|defiled|molested|harassed|bullied)",
  `(?:not|don't feel|dont feel|never feel|never|un) ?(?:feel(?:ing)? )?safe (?:at home|at my (?:house|home)|in (?:my|our|this|the) (?:house|home)|with (?:him|her|them|my ${FAMILY}))`,
  "no food at home",
  "(?:i|we)(?: \\w+)? (?:not|haven't|havent) eaten (?:for|since)",
  "pregnant (?:and |at |but )?(?:i'm |im |i am |am )?(?:only )?1[0-7](?! (?:weeks|days))",
  "1[0-7](?: years?(?: old)?)?,? and (?:i'm |im |i am |am )?pregnant",
  `(?:i|we|i'm|im|i've|ive|she|he)(?: (?:am|was|were|is|have|has|been|got|always))* (?:abused|raped|defiled|molested|beaten(?: up)? (?:at home|by|every))`,
  `(?:i am|i'm|im) (?:being )?(?:so |very )?(?:abused|(?:scared|afraid) of my${NOT_SCHOOL})`,
  `(?:i am|i'm|im) (?:so |very |really )?(?:scared|afraid) of (?:${FAMILY}|him|our (?:teacher|neighbou?r)|the (?:teacher|neighbou?r|man))(?! (?:'s|s) )`,
  `${PERSON}${FILL} (?:comes?|came|coming|gets?|got|climbs?) (?:in ?to |in |on ?to |on |to )my bed\\b(?! ?room)`,
  `pregnant (?:by|for|from) (?:(?:a|the|my|our) )?(?:${FAMILY}|teacher|sir|pastor|neighbou?r|driver|man)`,
  "(?:i am|i'm|im) (?:dating|in love with|sleeping with) (?:(?:a|the|my|our) )?(?:\\w+ )?(?:teacher|sir|pastor)",
  "(?:scared|afraid|fear|fearing) (?:to go|of going|to go back) home",
  `(?:touch|tach|rub|grab|squeez)(?:e|es|s|ed|ing)? (?:my|her|his|me on my|me on the) (?:privates?|private parts?|breasts?|bums?|buttocks|thighs?|body|chest)`,
  `(?:sex|sleep|sleeping|slept|make love|making love) with (?:me|(?:my|our) (?:own )?${CHILD})`,
  "ask(?:s|ed|ing)? me for sex",
  "(?:if i|i should|should i|i must|make me|me to) (?:have sex|sleep) with (?:him|her|them|sir)",
  "sleeps? with me(?: \\w+){0,4} by force",
  "want(?:s|ed)? me to be (?:his|her) (?:girl ?friend|boy ?friend|wife)",
  `(?:teacher|sir|pastor|man|men|boss|(?:my|the) neighbou?r|headmaster)(?: \\w+){0,2} (?:having sex|has sex|had sex|sleeping|sleeps|slept) with (?:(?:a|an|the|his|her|some|young|other|school) )*${CHILD}`,
  "forc(?:e|es|ed|ing) (?:me|her|him) to (?:sleep with|have sex|kiss|touch|undress|marry|get married)",
  "(?:marry(?:ing)? (?:me|her) off|wants? me to (?:marry|get married))",
  "(?:don't|dont|doesn't|doesnt|do not|does not|refuses? to|stopped) giv(?:e|ing) me (?:any )?food",
  "chas(?:e|es|ed|ing) me (?:away |out )?(?:of|from) (?:home|the house|our house)",
  // Harm to a child, reported by somebody else.
  `(?:my|our|a|the|this|one|another) (?:\\w+ )?${CHILD}(?: (?:is|are|was|were|has|have|been|got|being|also))+ ${HARMED}`,
  `${CHILD}(?: \\w+)? touched(?: \\w+){0,2} (?:by (?:(?:a|an|the|her|his|some|my|our|old) )*(?:${FAMILY}|man|men|boy|boys|guy|someone|somebody|stranger|teacher|pastor|neighbou?r)|(?:in|on) (?:her|his|the) (?:privates?|private parts?|breasts?))`,
  `(?:my|our) (?:${FAMILY}|neighbou?rs?|landlord|friend)${FILL} (?:beats|beating|hits|hitting|whipping|burns|burning) (?:(?:his|her|their|my|our) (?:own )?(?:\\w+ )?(?:${CHILD}|${FAMILY}|wife))`,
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
  `${PICTURES}(?: \\w+){0,3} without (?:my |any |your |her |his )?clothes`,
  "(?:man|guy|boy|stranger|someone|somebody|person)(?: \\w+){0,2} (?:on|from) (?:\\w+ )?(?:facebook|whatsapp|tiktok|instagram|telegram|internet|online) want(?:s|ed)? to meet me",
].map((src) => new RegExp(`\\b(?:${src})\\b`));

/**
 * Secrecy / grooming patterns.
 */
const SECRECY_PATTERNS = [
  /\b(?:don'?t|do not|never) tell (?:my |anyone|my mum|my mom|my dad|my parents|my teacher)/,
  /\bkeep (?:this|it) (?:a )?secret\b/,
  /\bour secret\b/,
  /\bpromise not to tell\b/,
  /\bwithout (?:my )?(?:parents?|mum|mom|dad|teacher)s? knowing\b(?! (?:the |your )?(?:price|cost|amount|fees?|how much|how to)\b)/,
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
    .replace(/[\u201c\u201d]/g, "\"")
    // "step-father", "brother-in-law", "self-harm".
    .replace(/[-\u2010-\u2015]/g, " ")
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
  if (matchesAny(DISTRESS_PATTERNS, withoutOrdinaryTalk(normalised))) {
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
