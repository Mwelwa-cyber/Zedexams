/**
 * Spread the right answers of an AI paper over its letters.
 *
 * The model is asked to and often does not: a Form 2 paper had C five times
 * running and never A. It is done here, before the paper is saved, so the
 * preview, the library copy and the builder all hold the same order.
 *
 * A question keeps its letter unless that makes three in a row or leaves
 * another letter behind. Moving is one swap of two options. A question whose
 * words depend on the order is left as it is.
 */
const LETTERS = "ABCDEF";

// "Award 1 mark for C only." says nothing the key does not.
const LETTER_ONLY_NOTE = /\s*\b(?:award|give)\s+(?:1|one)\s+mark\s+for\s+(?:option\s+)?[A-F](?:\s+only)?\s*(?:\.|$)/gi;
const POINTS_AT_OPTIONS = /\b(?:all|none|both|neither|two)\s+(?:of\s+)?(?:the\s+)?(?:above|below|these|those|options|answers)\b/i;
const NAMES_A_LETTER = /\b(?:[Oo]ptions?|[Aa]nswers?|[Cc]hoices?|[Ll]etters?|[Aa]lternatives?)\s*\(?[A-F]\)?(?![A-Za-z])|\b[A-F]\s*(?:,|and|&|or)\s*[A-F]\b|(?:^|[.;:]\s*)\(?[A-F]\)?\s*(?:[).:]|\bis\b|–|—|-)/;

const text = (v) => String(v == null ? "" : v).trim();
const number = (v) => {
  const m = /^[^\d-]{0,3}(-?\d+(?:[.,]\d+)?)[^\d]{0,12}$/.exec(v.replace(/(\d)[ ,](?=\d{3}\b)/g, "$1"));
  return m ? Number(m[1].replace(",", ".")) : NaN;
};
/** 5, 10, 15, 20: options printed in order stay in order. */
function inOrder(options) {
  const n = options.map(number);
  return n.every(Number.isFinite) &&
    (n.every((x, i) => !i || x > n[i - 1]) || n.every((x, i) => !i || x < n[i - 1]));
}

/** Where the answer is, and how it was written; null when it cannot be told. */
function findKey(answer, options) {
  const a = text(answer);
  const letter = /^\(?([A-F])\)?[.):]?$/.exec(a);
  if (letter && LETTERS.indexOf(letter[1]) < options.length) return {index: LETTERS.indexOf(letter[1]), as: "letter"};
  const same = options.map((o) => o.toLowerCase() === a.toLowerCase());
  if (same.filter(Boolean).length === 1) return {index: same.indexOf(true), as: "text"};
  const both = /^\(?([A-F])\)?[.):]\s*(.+)$/.exec(a);
  const at = both ? LETTERS.indexOf(both[1]) : -1;
  if (at >= 0 && options[at] && options[at].toLowerCase() === both[2].toLowerCase()) return {index: at, as: "text"};
  return null;
}

function readQuestion(q) {
  if (!q || q.type !== "multiple_choice" || !Array.isArray(q.options)) return null;
  const options = q.options.map(text);
  const key = options.length >= 3 && options.every(Boolean) ? findKey(q.answer, options) : null;
  if (!key) return null;
  const guide = text(q.markingGuide).replace(LETTER_ONLY_NOTE, "").trim();
  const pictures = q.visual && /option/.test(String(q.visual.kind || ""));
  const fixed = pictures || inOrder(options) || options.some((o) => POINTS_AT_OPTIONS.test(o) || NAMES_A_LETTER.test(o)) ||
    NAMES_A_LETTER.test(text(q.prompt)) || NAMES_A_LETTER.test(guide);
  return {options, key, guide, movable: !fixed};
}

/** @returns {{assessment: object, moved: number}} a copy when anything moved */
function spreadAnswerKey(assessment) {
  const sections = Array.isArray(assessment && assessment.sections) ? assessment.sections : [];
  const counts = new Map();
  const history = [];
  let moved = 0;
  const next = sections.map((section) => {
    if (!section || !Array.isArray(section.questions)) return section;
    return {...section, questions: section.questions.map((q) => {
      const read = readQuestion(q);
      if (!read) return q;
      const {options, key, guide, movable} = read;
      const count = (i) => counts.get(i) || 0;
      const run = (i) => history.length > 1 && history.slice(-2).every((h) => h === i);
      const all = options.map((_, i) => i);
      const open = all.filter((i) => !run(i));
      const least = Math.min(...open.map(count));
      let to = key.index;
      if (movable && (run(to) || count(to) > least + 1)) {
        const best = open.filter((i) => count(i) === least);
        // The same paper always gets the same order.
        to = best[(history.length * 7 + text(q.prompt).length) % best.length];
      }
      counts.set(to, count(to) + 1);
      history.push(to);
      if (to === key.index) return q;
      moved += 1;
      const swapped = q.options.slice();
      [swapped[key.index], swapped[to]] = [swapped[to], swapped[key.index]];
      return {...q, options: swapped, markingGuide: guide,
        answer: key.as === "letter" ? LETTERS[to] : swapped[to]};
    })};
  });
  return moved ? {assessment: {...assessment, sections: next}, moved} : {assessment, moved: 0};
}

module.exports = {spreadAnswerKey};
