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

const {words} = require("../agents/questionSweepCore");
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

/** Every word and formula in a stored field, however it was stored, without spaces. */
function bare(value) {
  const inDoc = (node) => {
    if (!node || typeof node !== "object") return "";
    const attrs = Object.entries(node.attrs || {}).filter(([k, v]) => /^(latex|num|den|whole|src)$/.test(k) && v != null);
    return [node.text || "", ...attrs.map(([, v]) => String(v)), ...(node.content || []).map(inDoc)].join("");
  };
  let doc = value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      doc = JSON.parse(value);
    } catch {
      doc = value;
    }
  }
  const text = doc && typeof doc === "object" ? inDoc(doc) :
    words(String(value == null ? "" : value).replace(/<[^<>]*>/g, (tag) => (/data-latex="([^"]*)"/.exec(tag) || [])[1] || " "));
  return text.replace(/\s+/g, "");
}

/** What a question asks, for finding it in a paper: its words and choices, not its answer. */
function askKey(question) {
  const q = question || {};
  const stem = bare(q.textJSON || q.text);
  if (!stem) return null;
  return JSON.stringify([stem, (Array.isArray(q.options) ? q.options : []).map(bare).filter(Boolean).sort()]);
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
      const parts = new Map(found.filter(({paper}) => holds.get(paper) === most).map(({q}) => [JSON.stringify(q.part), q.part]));
      const [part] = parts.values();
      out.set(item.row.id, !found.length ? {state: "lost"} :
        parts.size > 1 || part === undefined ? {state: "unsure"} :
        part ? {state: "found", part} : {state: "none"});
    }
  }
  return out;
}

module.exports = {sharedPartOf, askKey, paperQuestion, findSharedParts};
