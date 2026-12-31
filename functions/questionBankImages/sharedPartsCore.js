/**
 * The picture or passage a group of questions shares, for bank rows saved
 * before it was kept (30 December 2026): where it can be found again.
 *
 * What it is and how a bank question holds it: src/utils/bankSharedPart.js.
 * `sharedPartOf` here is the same rule; sharedParts.test.js compares the two.
 *
 * A row does not say which paper it came from, but publishing saves a whole
 * paper in one go, so rows of one owner with the same `createdAt` belong
 * together. The paper that holds most of them is the one they came from.
 * Whatever is not certain is left alone and stays unknown.
 *
 * No Firebase, so it tests under plain node.
 */

const {questionImageUrls} = require("./bankImageOwnershipCore");
const {pictureKey} = require("../agents/questionRepeatCore");

/** Does this document hold anything a learner can see? */
function docHolds(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "text") return Boolean(String(node.text || "").trim());
  if (!["doc", "paragraph", "hardBreak"].includes(node.type)) return true;
  return (node.content || []).some(docHolds);
}

function filled(value) {
  if (value == null || value === "") return false;
  if (typeof value === "object") return docHolds(value);
  const text = String(value);
  if (text.trim().startsWith("{")) {
    try {
      return docHolds(JSON.parse(text));
    } catch {
      return true;
    }
  }
  // A picture, or a word outside the tags.
  return /<img\b/i.test(text) || /(?:^|>)[^<>]*[^\s<>]/.test(text.replace(/&nbsp;/g, " "));
}

function sharedPartOf(passage) {
  if (!passage || typeof passage !== "object") return null;
  const imageUrl = typeof passage.imageUrl === "string" ? passage.imageUrl : "";
  if (imageUrl.startsWith("blob:") || imageUrl.startsWith("data:")) return undefined;
  const diagram = passage.imageDiagram && passage.imageDiagram.libraryKey ?
    {libraryKey: String(passage.imageDiagram.libraryKey), params: passage.imageDiagram.params || {}} : null;
  const part = {
    ...(filled(passage.instructions) ? {instructions: passage.instructions} : {}),
    ...(filled(passage.passageText) ? {text: passage.passageText} : {}),
    ...(imageUrl ? {imageUrl} : {}),
    ...(diagram ? {imageDiagram: diagram} : {}),
  };
  if (!Object.keys(part).length) return null;
  const title = String(passage.title || "").trim();
  const alt = String(passage.imageAlt || "").trim();
  return {
    ...part,
    ...(title ? {title} : {}),
    ...(imageUrl && alt ? {imageAlt: alt} : {}),
    ...(passage.passageKind ? {kind: String(passage.passageKind)} : {}),
  };
}

const ENTITIES = {nbsp: " ", quot: "\"", apos: "'", amp: "&", lt: "<", gt: ">"};

function asDoc(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value.trim().startsWith("{")) return null;
  try {
    const doc = JSON.parse(value);
    return doc && doc.type === "doc" ? doc : null;
  } catch {
    return null;
  }
}

/** What the studio's own nodes hold: a formula, a sum set out in columns, a number in a base. */
const NODE_WORDS = ["latex", "operator", "lines", "answer", "number", "base"];

/** The words of one node that is not text. A fraction reads as it is typed: 1 1/2. */
function nodeWords({num, den, whole, ...attrs}) {
  const held = NODE_WORDS.map((k) => attrs[k]).filter((v) => v != null && String(v) !== "").map((v) => ` ${[v].flat().join("/")}/`);
  return [...(num == null && den == null ? [] : [` ${whole || ""} ${num == null ? "" : num}/${den == null ? "" : den}`]), ...held].join("");
}

/** Every word and formula of a document. Not its pictures: the bank keeps its own copy of those. */
function docWords(node) {
  if (!node || typeof node !== "object") return "";
  return [node.text || "", nodeWords(node.attrs || {}), ...(node.content || []).map(docWords), node.type === "text" ? "" : " "].join("");
}

/**
 * Every word and formula in a stored field, however it was stored.
 *
 * The studio keeps a question's words as a document's JSON in `text`, and
 * saving writes `textJSON` as a document whose only words are that JSON, so the
 * same question is wrapped once in the bank and twice in its paper. Each layer
 * is opened here, as the pages do when they show it (unwrapNestedTiptapDoc).
 * Words that are still a document after that could not be read: "".
 */
function bare(value, depth = 0) {
  const doc = asDoc(value);
  const text = doc ? docWords(doc) :
    String(value == null ? "" : value)
      .replace(/<[^<>]*>/g, (tag) => (/data-latex="([^"]*)"/.exec(tag) || [])[1] || " ")
      .replace(/&(nbsp|quot|apos|amp|lt|gt);/g, (_m, name) => ENTITIES[name]);
  if (depth < 8 && asDoc(text)) return bare(text, depth + 1);
  return /^\s*\{\s*"(type|content)"/.test(text) ? "" : text;
}

/**
 * The same words typed or stored with other spaces, capitals, dots or quotation
 * marks are the same here. Signs that change a sum stay. This only finds a
 * question's place in a paper: what is a copy is decided elsewhere.
 */
function plain(value) {
  return bare(value).normalize("NFKC").toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/(\d)\s*-|-\s*(?=\d)/g, "$1~").replace(/(\d)\.(?=\d)/g, "$1¤")
    .replace(/[^\p{L}\p{N}~¤+=<>%×÷√°/]/gu, "");
}

/** What a question asks, for finding it in a paper: its words and choices, not its answer. */
function askKey(question) {
  const q = question || {};
  const stem = plain(q.textJSON) || plain(q.text);
  if (!stem) return null;
  return JSON.stringify([stem, (Array.isArray(q.options) ? q.options : []).map(plain).filter(Boolean).sort()]);
}

/** The same map or passage saved in two papers is one, whatever its spaces or the order its fields came in. */
function partKey(part) {
  if (!part) return String(part);
  const {libraryKey, params} = part.imageDiagram || {};
  return JSON.stringify([
    plain(part.instructions), plain(part.text), part.imageUrl ? pictureKey(part.imageUrl) : "",
    libraryKey || "", Object.entries(params || {}).sort(([a], [b]) => (a < b ? -1 : 1)),
  ]);
}

const picturesOf = (q) => questionImageUrls({...q, passage: null}).map(pictureKey).sort().join("|");

/** One question of a paper, ready for `findSharedParts`. `parts` is passage id to shared part. */
function paperQuestion(question, parts) {
  const key = askKey(question);
  return key && {key, pictures: picturesOf(question), part: question.passageId ? parts.get(question.passageId) : null};
}

const PAPER_KIND = {quiz_studio: "quizzes", assessment_studio: "assessments"};

/**
 * @param {{id, ownerId, source, savedAt: number, question: object}[]} rows  bank rows with no `passage`
 * @param {{id, kind, ownerId, published: boolean, questions: object[]}[]} papers  questions from `paperQuestion`
 * @returns {Map<string, {state: 'found', part: object} | {state: 'none'|'unsure'|'lost'}>}
 *   none: its papers show it stood alone. unsure: they do not agree. lost: no paper holds it any more.
 */
function findSharedParts(rows, papers) {
  const places = new Map();
  for (const paper of papers) {
    for (const q of paper.questions) {
      if (!q) continue;
      if (!places.has(q.key)) places.set(q.key, []);
      places.get(q.key).push({paper, q});
    }
  }
  const batches = new Map();
  for (const row of rows) {
    const name = `${row.ownerId}|${row.savedAt || row.id}`;
    if (!batches.has(name)) batches.set(name, []);
    batches.get(name).push({row, key: askKey(row.question)});
  }

  const out = new Map();
  for (const batch of batches.values()) {
    const placesOf = ({row, key}) => {
      const all = (places.get(key) || []).filter(({paper}) => paper.ownerId === row.ownerId || paper.published);
      const kind = all.filter(({paper}) => paper.kind === PAPER_KIND[row.source]);
      return kind.length ? kind : all;
    };
    const holds = new Map(); // paper to how many of this batch it holds
    for (const item of batch) for (const paper of new Set(placesOf(item).map((p) => p.paper))) holds.set(paper, (holds.get(paper) || 0) + 1);

    for (const item of batch) {
      let found = placesOf(item);
      const same = found.filter(({q}) => q.pictures === picturesOf(item.row.question));
      if (same.length) found = same;
      const most = Math.max(0, ...found.map(({paper}) => holds.get(paper)));
      const parts = new Map(found.filter(({paper}) => holds.get(paper) === most).map(({q}) => [partKey(q.part), q.part]));
      const [part] = parts.values();
      out.set(item.row.id, !found.length ? {state: "lost"} :
        parts.size > 1 || part === undefined ? {state: "unsure"} :
        part ? {state: "found", part} : {state: "none"});
    }
  }
  return out;
}

module.exports = {sharedPartOf, asDoc, docWords, plain, askKey, paperQuestion, findSharedParts};
