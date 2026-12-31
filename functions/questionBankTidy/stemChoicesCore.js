/**
 * Questions that carry their choices twice: once as choices, and once more typed
 * at the end of the question ("Which is a factor of 12? A. 5 B. 7 C. 4"). They
 * print twice, and a learner reads them twice.
 *
 * Only a tail that IS the question's own choices is taken out: every one of
 * them, in their order, with the letters A, B, C in front.
 * "Arrange in order: A. seed B. seedling C. tree" keeps its list, because its
 * choices are something else.
 *
 * No Firebase, so it tests under plain node. The studio takes them out of a
 * paper when it is opened (features/assessmentStudio/lib/inlineOptionStem.js);
 * this is for the bank's own copy.
 */

const {asDoc, docWords, plain} = require("../questionBankImages/sharedPartsCore");

const LETTERS = "abcdefgh";

/** The document a field holds, with every layer it was wrapped in taken off, or null. */
function openDoc(value, depth = 0) {
  const doc = asDoc(value);
  if (!doc) return null;
  const inner = depth < 8 ? openDoc(docWords(doc).trim(), depth + 1) : null;
  return inner || doc;
}

/** Every piece of a document that holds something, in reading order: [{node, words}]. */
function leavesOf(node, out = []) {
  if (Array.isArray(node.content)) {
    node.content.forEach((child) => leavesOf(child, out));
    out.push({node: null, words: " "});
  } else {
    out.push({node, words: docWords(node) || " "});
  }
  return out;
}

/** What is left of `words` when the lettered choices are taken off its end, or null when they are not there. */
function beforeChoices(words, choices) {
  let left = words;
  for (let i = choices.length - 1; i >= 0; i -= 1) {
    const tail = `${LETTERS[i]}${choices[i]}`;
    if (!left.endsWith(tail)) return null;
    left = left.slice(0, left.length - tail.length);
  }
  return left;
}

/** Where the choices begin: as late as they can, so what ends the question stays with it. */
function startOf(text, tail) {
  let at = text.length;
  while (at > 0 && plain(text.slice(at)).length < tail.length) at -= 1;
  return plain(text.slice(at)) === tail ? at : -1;
}

const trimEnd = (text) => text.replace(/[\s(•·]+$/, "");

/** The document up to a place in its words. Null when that place is inside something that cannot be cut. */
function cutDoc(doc, at) {
  let left = at;
  let whole = true;
  const walk = (node) => {
    if (Array.isArray(node.content)) {
      const content = node.content.map(walk).filter(Boolean);
      left -= 1;
      return content.length ? {...node, content} : null;
    }
    const words = docWords(node) || " ";
    const keep = Math.max(0, Math.min(left, words.length));
    left -= words.length;
    if (keep === words.length) return node;
    if (keep === 0) return null;
    if (node.type !== "text") whole = false;
    return {...node, text: node.text && node.text.slice(0, keep)};
  };
  const out = walk(doc);
  if (!out || !whole) return null;
  // The space or bracket before "(A" goes too.
  const last = (node) => (Array.isArray(node.content) && node.content.length ? last(node.content[node.content.length - 1]) : node);
  const end = last(out);
  if (end.type === "text") {
    end.text = trimEnd(end.text);
    if (!end.text) return null;
  }
  return out;
}

/**
 * The question's words without the choices typed after them, stored as they are
 * now, or null when there is nothing to take out or it cannot be done surely.
 */
function withoutTypedChoices(question) {
  const options = question && Array.isArray(question.options) ? question.options : [];
  const media = question && Array.isArray(question.optionMedia) ? question.optionMedia : [];
  if (options.length < 2 || options.length > LETTERS.length || typeof question.text !== "string") return null;
  const doc = openDoc(question.text);
  // Words with tags in them are left alone: cutting them could lose a tag's other half.
  if (!doc && /<|^\s*\{/.test(question.text)) return null;
  const text = doc ? leavesOf(doc).map((l) => l.words).join("") : question.text;
  const words = plain(text);
  const choices = options.map(plain);
  // A choice that is only a picture has no words to be typed twice.
  if (choices.some((c, i) => !c || (media[i] && (media[i].imageUrl || media[i].diagram)))) return null;
  const found = beforeChoices(words, choices);
  if (!found) return null;
  const at = startOf(text, words.slice(found.length));
  // "A." or "(A)", not a word that happens to start with an a.
  if (at < 0 || !/^a\s?[).:–-]/i.test(text.slice(at))) return null;
  const cut = doc ? cutDoc(doc, at) : trimEnd(text.slice(0, at));
  if (!cut) return null;
  const next = doc ? JSON.stringify(cut) : cut;
  return plain(next) === found ? next : null;
}

module.exports = {withoutTypedChoices};
