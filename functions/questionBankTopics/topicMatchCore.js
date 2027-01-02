/**
 * Which syllabus topic is a bank question on? Works from the two syllabuses the
 * site already holds, the old one (2013) and the new one (2023), with no AI.
 *
 * It only ever SUGGESTS. `sure` says that one topic clearly fits, so many can be
 * confirmed together; nothing is filed until a person says so. AI is a separate
 * step for what is left (topicAskCore.js), and also only suggests.
 *
 * No Firebase, so it tests under plain node.
 */

const {CUES, FIRST_WINS, OWN_TOPICS, SPECIAL_KINDS} = require("./topicCues");

/* ------------------------------ the syllabus ------------------------------ */

const SUBJECTS = {
  "mathematics": ["mathematics", "numeracy"],
  "english": ["english"],
  "integrated-science": ["integrated_science"],
  "social-studies": ["social_studies"],
  "home-economics": ["home_economics"],
  "expressive-arts": ["expressive_arts"],
  "technology-studies": ["technology_studies"],
  "creative-technology-studies": ["expressive_arts", "technology_studies", "home_economics", "creative_and_technology_studies"],
  "zambian-language": ["zambian_language"],
};
const SUBJECT_NAMES = {
  "maths": "mathematics", "math": "mathematics", "science": "integrated-science", "english-language": "english",
  "expressive-art": "expressive-arts", "creative-and-technology-studies": "creative-technology-studies", "cts": "creative-technology-studies",
  "technology": "technology-studies",
  "cinyanja": "zambian-language", "icibemba": "zambian-language", "chitonga": "zambian-language", "silozi": "zambian-language",
  "kiikaonde": "zambian-language", "lunda": "zambian-language", "luvale": "zambian-language", "zambian-languages": "zambian-language",
};

/** 'Integrated Science' → 'integrated-science'; 'special-paper-2' → 'special-paper'. */
function subjectKey(subject) {
  const slug = String(subject || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (/^special-paper/.test(slug)) return "special-paper";
  return SUBJECT_NAMES[slug] || slug;
}

/** 'G7' | '7' | 'Grade 7' → {grade: 7}; 'Form 2' → {form: 2}; else null. */
function levelOf(grade) {
  const raw = String(grade == null ? "" : grade).trim();
  const form = raw.match(/^f(?:orm)?\s*([1-4])$/i);
  if (form) return {form: Number(form[1])};
  const g = raw.match(/^(?:g(?:rade)?\s*)?(\d{1,2})$/i);
  return g && Number(g[1]) >= 1 && Number(g[1]) <= 12 ? {grade: Number(g[1])} : null;
}

/**
 * The syllabus grades a question may come from, its own first. A Grade 7 paper
 * tests Grade 4, 5 and 6 work too, all of it from the old syllabus: the new one
 * has no Grade 7. The new syllabus stores Forms 1 to 4 as
 * G8 to G11, and those same names are Grades 8 to 11 in the old one.
 */
function syllabusGrades(level) {
  if (!level) return [];
  if (level.form) return [{framework: "2023", grade: `G${level.form + 7}`}];
  const {grade} = level;
  if (grade >= 8) return [{framework: "2013", grade: `G${grade}`}];
  const from = grade >= 4 ? 4 : grade;
  const out = [];
  for (let g = grade; g >= from; g -= 1) {
    out.push({framework: "2013", grade: `G${g}`});
    if (grade <= 6) out.push({framework: "2023", grade: `G${g}`});
  }
  return out;
}

const SMALL = new Set(["and", "or", "of", "in", "the", "a", "to", "on", "for", "with", "from"]);

/** '7.5 SOCIAL & COMMERCIAL ARITHMETIC' → 'Social and Commercial Arithmetic'. '' when the table line is torn. */
function cleanLabel(name) {
  const text = String(name || "").replace(/&/g, " and ").replace(/^[\s.]*\d+(?:\s*\.\s*\d+)*\.?\s*/, "")
    .replace(/\s*\d+\s*\.\s*\d+.*$/, "").replace(/\d+$/, "").replace(/\s+/g, " ").replace(/[\s.,:;-]+$/, "").trim();
  if (text.length < 3 || text.length > 60 || /[{}]|\band$/i.test(text)) return "";
  return text.split(" ").map((w, i) => {
    const low = w.toLowerCase();
    if (i && SMALL.has(low)) return low;
    return /^[A-Z]{2,4}$/.test(w) && text !== text.toUpperCase() ? w : low.replace(/[a-z]/, (c) => c.toUpperCase());
  }).join(" ");
}

// The same topic under two names in the tables, and one torn line.
const SAME_TOPIC = {
  "measures": "Measurement", "humanbody": "The Human Body", "environment": "The Environment",
  "antonymsandsynonyms": "Synonyms and Antonyms", "animals": null,
};
const labelKey = (label) => String(label || "").toLowerCase().replace(/[^a-z]+/g, "");

/**
 * The topics a question may be filed under, each once: the same topic in two
 * grades or both syllabuses is one topic.
 * @param {object[]} entries getCurriculumDataTopics rows, each with `framework`
 * @returns {{label, subtopics: string[], grade: string, syllabus: 'old'|'new'|'', text: string}[]}
 */
function topicList(entries, {grade, subject}) {
  const key = subjectKey(subject);
  const own = (OWN_TOPICS[key] || []).map((label) => ({label, subtopics: [], grade: "", syllabus: "", text: ""}));
  const names = SUBJECTS[key] || [key.replace(/-/g, "_")];
  const byLabel = new Map();
  for (const at of syllabusGrades(levelOf(grade))) {
    for (const e of entries) {
      if (e.framework !== at.framework || e.grade !== at.grade || !names.includes(e.subject)) continue;
      const first = cleanLabel(e.topic);
      const label = labelKey(first) in SAME_TOPIC ? SAME_TOPIC[labelKey(first)] : first;
      if (!label) continue;
      const found = byLabel.get(labelKey(label)) ||
        {label, subtopics: [], grade: at.grade, syllabus: at.framework === "2013" ? "old" : "new", text: ""};
      for (const s of e.subtopics || []) {
        const sub = cleanLabel(s.name);
        if (sub && !/\b(describe|explain|identify|state|demonstrate)\b/i.test(sub) && !found.subtopics.includes(sub)) found.subtopics.push(sub);
      }
      found.text += ` ${[...(e.specificOutcomes || []), ...(e.suggestedMaterials || [])].join(" ")}`;
      byLabel.set(labelKey(label), found);
    }
  }
  const seen = new Set(byLabel.keys());
  return [...byLabel.values(), ...own.filter((t) => !seen.has(labelKey(t.label)))];
}

/* ------------------------------- the words -------------------------------- */

/** The words of any stored field. A fraction reads "1/2", and `fraction` says one was there. */
function wordsOf(value) {
  let doc = value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      doc = JSON.parse(value);
    } catch {
      doc = value;
    }
  }
  if (doc && doc.type === "doc") {
    const out = {text: "", fraction: false};
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (node.type === "text") out.text += ` ${node.text || ""}`;
      const a = node.attrs || {};
      if (/fraction/i.test(node.type || "") || (a.num != null && a.den != null)) {
        out.fraction = true;
        out.text += ` ${a.num ?? ""}/${a.den ?? ""}`;
      }
      (node.content || []).forEach(walk);
    };
    walk(doc);
    return {...out, text: out.text.replace(/\s+/g, " ").trim()};
  }
  const text = String(value == null ? "" : value).replace(/<[^>]*>/g, " ").replace(/&(nbsp|amp);/g, " ").replace(/\s+/g, " ").trim();
  return {text, fraction: /\bfrac\b|\d\/\d|[½¼¾⅓⅔]/.test(text)};
}

function readableQuestion(question) {
  const q = question || {};
  const stem = wordsOf(q.text);
  const options = (Array.isArray(q.options) ? q.options : []).map(wordsOf);
  const written = typeof q.correctAnswer === "string" && !options.length ? wordsOf(q.correctAnswer).text : "";
  return {
    stem: stem.text, told: wordsOf(q.sharedInstruction).text.slice(0, 400),
    options: options.map((o) => o.text), answer: options[Number(q.correctAnswer)] ? options[Number(q.correctAnswer)].text : written,
    fraction: stem.fraction || options.some((o) => o.fraction),
  };
}

const STOP = new Set(("the and for are was were with this that which what who whom how why when where from into than then about above below " +
  "between following each will would can could does did has have had not all any some one two these those their they them there its his her " +
  "she you your our been being also only same more most such other another using used use called known name names given shown show shows " +
  "best correct correctly complete completes choose word words sentence likely statement true false main reason example examples except " +
  "diagram picture figure letter marked labelled part parts list table study look answer question identify describe explain state discuss " +
  "demonstrate understanding knowledge skills different types type way ways make made people person learner learners pupils pupil school " +
  "grade various simple basic number numbers find first second third next group place get may must should many much new good important importance system").split(" "));

/** A rough word stem, so "digestion" and "digestive" meet. */
function stemWord(word) {
  let w = word;
  if (w.length > 4) {
    w = w.replace(/ies$/, "y").replace(/sses$/, "ss");
    if (/[^su]s$/.test(w) && !/is$/.test(w)) w = w.slice(0, -1);
  }
  if (w.length > 5) w = w.replace(/(ational|ation|ating|ated|ate)$/, "at").replace(/(ings?|ed)$/, "");
  if (w.length > 6) w = w.replace(/(ment|ness|ity|al|ive|ous|er|or|ic|ion)$/, "");
  return w.replace(/e$/, "");
}

const tokens = (text) => String(text || "").toLowerCase().replace(/[^a-z]+/g, " ").split(" ")
  .filter((w) => w.length > 2 && !STOP.has(w)).map(stemWord).filter((w) => w.length > 2);

/* ------------------------------ the matching ------------------------------ */

/** Everything the matcher needs of one topic list, worked out once. */
function indexTopics(topics) {
  const seenIn = new Map();
  const docs = topics.map((topic) => {
    const weight = new Map();
    const add = (text, w) => new Set(tokens(text)).forEach((t) => weight.set(t, Math.max(weight.get(t) || 0, w)));
    add(topic.text, 1);
    add(topic.subtopics.join(" "), 2);
    add(topic.label, 2);
    for (const t of weight.keys()) seenIn.set(t, (seenIn.get(t) || 0) + 1);
    return {topic, weight};
  });
  const rare = (t) => Math.log(1 + (docs.length - (seenIn.get(t) || 0) + 0.5) / ((seenIn.get(t) || 0) + 0.5));
  return {docs, rare, byKey: new Map(topics.map((t) => [labelKey(t.label), t]))};
}

function rankByWords({docs, rare}, read) {
  const asked = new Map();
  tokens(read.stem).forEach((t) => asked.set(t, 1));
  tokens(read.answer).forEach((t) => asked.set(t, Math.max(asked.get(t) || 0, 0.9)));
  tokens(read.options.join(" ")).forEach((t) => asked.has(t) || asked.set(t, 0.6));
  return docs.map(({topic, weight}) => {
    let score = 0;
    let hits = 0;
    for (const [t, w] of asked) {
      if (!weight.has(t)) continue;
      score += w * weight.get(t) * rare(t);
      hits += 1;
    }
    return {topic, score, hits};
  }).filter((r) => r.hits).sort((a, b) => b.score - a.score);
}

const PREPOSITIONS = /^(in|at|on|with|for|by|of|from|to|into|about|over|under|between|among|off|through|during|since|until|against|across)$/;
const PRONOUNS = /^(i|he|she|they|we|you|it|him|her|them|us|me|his|hers|their|theirs|our|ours|my|mine|your|yours|who|whom|whose|which|himself|herself|themselves|there)$/;
const JOINERS = /^(and|but|or|so|because|although|though|unless|if|while|yet|either|neither|nor|however|therefore|until|since)$/;

/** Words that end like an adverb but describe a thing: "a friendly dog". */
const NOT_ADVERBS = /^(friendly|lovely|lonely|lively|ugly|silly|holy|elderly|deadly|costly|cowardly|daily|weekly|monthly|yearly|early|only|family)$/;

/** English gap questions say their topic in the choices: "in; at; on; with". */
function fromChoices(options, answer) {
  const words = options.map((o) => o.toLowerCase().replace(/[^a-z ]+/g, "").trim()).filter(Boolean);
  if (words.length < 3) return null;
  const all = (re) => words.every((w) => re.test(w));
  if (all(PREPOSITIONS)) return "Prepositions";
  if (all(PRONOUNS)) return "Pronouns";
  if (all(JOINERS)) return "Conjunctions";
  const root = words[0].replace(/^(more|most|very|the) /, "").slice(0, 3);
  // "The teacher; the head teacher" are people, not one word in several forms.
  if (root.length === 3 && words.every((w) => w.split(" ").length <= 3) && !words.every((w) => /^(the|a|an) (?!more |most |\w+est$)/.test(w))) {
    const same = words.filter((w) => w.includes(root)).length >= words.length - 1;
    // "She smiled … (cheerfully)": the marked word says how it is done. "More careful" and "carefully" share their choices.
    const marked = answer.toLowerCase().replace(/[^a-z ]+/g, "").trim().split(" ").pop();
    if (same && /ly$/.test(marked) && !NOT_ADVERBS.test(marked)) return "Adverbs";
    if (same && words.some((w) => /est$|^(more|most) /.test(w)) && !words.some((w) => /ing$/.test(w))) return "Adjectives";
    if (same && words.some((w) => /ing$/.test(w)) && words.some((w) => !/(ing|ly)$/.test(w))) return "Tenses";
  }
  return null;
}

/** The topics whose own words are in the question. */
function cued(key, read) {
  const said = `${read.told} ${read.stem}`;
  const everything = `${said} ${read.answer}`;
  if (key === "special-paper") {
    const kind = SPECIAL_KINDS.find(([, re]) => re.test(said));
    return kind ? [kind[0]] : [];
  }
  const keys = key === "creative-technology-studies" ? ["expressive-arts", "technology-studies", "home-economics"] : [key];
  const fits = [...new Set(keys.flatMap((k) => (CUES[k] || []).filter(([, re]) => re.test(everything)).map(([label]) => label)))];
  if (FIRST_WINS.includes(key)) return fits.length ? [fits[0]] : read.fraction ? ["Fractions"] : [];
  if (key === "english" && !fits.length) {
    const label = fromChoices(read.options, read.answer);
    return label ? [label] : [];
  }
  return fits;
}

/** The sub-topic whose name the question uses, or ''. */
function subtopicFor(topic, read) {
  const asked = new Set(tokens(`${read.stem} ${read.answer}`));
  const topicWords = new Set(tokens(topic.label));
  const scored = topic.subtopics.map((name) => {
    const own = tokens(name).filter((t) => !topicWords.has(t));
    return {name, share: own.length ? own.filter((t) => asked.has(t)).length / own.length : 0};
  }).sort((a, b) => b.share - a.share);
  return scored.length && scored[0].share > 0.5 && (!scored[1] || scored[1].share < scored[0].share) ? scored[0].name : "";
}

/**
 * Suggest a topic for one question, or null when nothing fits.
 * @param {ReturnType<typeof indexTopics>} index
 * @returns {{topic: string, subtopic: string, sure: boolean} | null}
 */
function suggestTopic(index, {subject, question}) {
  const key = subjectKey(subject);
  const read = readableQuestion(question);
  const fits = cued(key, read).map((label) => index.byKey.get(labelKey(label))).filter(Boolean);
  const answer = (topic, sure) => ({topic: topic.label, subtopic: subtopicFor(topic, read), sure});
  if (fits.length === 1) return answer(fits[0], true);
  // A word problem in a Special Paper tests reasoning, whatever its words are about.
  if (key === "special-paper") return {topic: "Reasoning Problems", subtopic: "", sure: false};

  const ranked = rankByWords(index, read);
  const inFits = ranked.find((r) => fits.includes(r.topic));
  if (inFits) return answer(inFits.topic, false);
  if (fits.length) return answer(fits[0], false);
  if (!ranked.length) return null;
  const [best, second] = ranked;
  const clear = best.hits >= 2 && best.score >= 9 && best.score >= 1.5 * (second ? second.score : 0);
  return answer(best.topic, clear);
}

module.exports = {
  SUBJECTS, SAME_TOPIC, tokens, subjectKey, levelOf, syllabusGrades, cleanLabel, labelKey, topicList, readableQuestion, indexTopics, suggestTopic,
};
