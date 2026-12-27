/**
 * Pure helpers for the notes list (no firebase imports, so plain `node` can
 * test them). The trigger and the hourly rebuild are in notesIndex.js.
 */

/** Most entries one grade's list may hold. Matches the screens' own limit. */
const MAX_PER_GRADE = 300;

const text = (v) => (v == null || v === "" ? null : String(v));

/**
 * Mirror of `noteHasReadableContent` in
 * src/features/learnerHome/lib/learnerHomeCore.js: is there anything in this
 * note to read? Home asks before it offers a note, and the list carries the
 * answer because it does not carry the note. notesIndex.test.js runs both over
 * the same documents.
 */
function hasReadableContent(doc) {
  if (!doc || typeof doc !== "object") return false;
  const nonBlank = (v) => typeof v === "string" &&
    (/(^|>)\s*[^<\s]/.test(v) || /<(img|svg|video|iframe|table)\b/i.test(v));
  switch (doc.noteFormat) {
    case "rich_text": return nonBlank(doc.content);
    case "study": return Array.isArray(doc.blocks) && doc.blocks.length > 0;
    case "visual_slides": return Boolean(doc.deck) &&
      (Array.isArray(doc.deck.slides) ? doc.deck.slides.length > 0 : true);
    case "file": return Boolean(doc.fileUrl);
    case "slides":
    case undefined:
    case null:
      return Array.isArray(doc.slides) ?
        doc.slides.length > 0 :
        nonBlank(doc.content) || Boolean(doc.deck) || Array.isArray(doc.blocks);
    default: return true;
  }
}

// ── What the Notes hub shows about a reader note ─────────────────────────
//
// The hub used to download every note in full to work these out. They mirror
// src/features/notes/reader/readerCore.js (isReaderNote, readerMeta,
// reviseMinutes, noteSearchWords) and src/features/notes/lib/hubNote.js, which
// this package cannot import. notesIndex.test.js runs both over the Grade 7
// notes and over one block of every type.

const READER_BLOCK_TYPES = new Set([
  "keypoints", "glossary", "practice", "sectioncheck", "labeldiagram",
  "tapexplore", "flow", "startend", "fractionbars", "guesssteps", "tryit",
  "proportionlab", "viewslab", "calclab", "handson", "circuitlab", "colourlab", "musiclab",
]);
const TASK_BLOCK_TYPES = new Set([
  "practice", "sectioncheck", "labeldiagram", "quickcheck", "fractionbars", "guesssteps",
  "tryit", "proportionlab", "viewslab", "calclab", "handson", "circuitlab", "colourlab", "musiclab",
]);
const NOT_IN_REVISE = new Set(["quiz", "practice", "sectioncheck", "tryit"]);
const NOTE_PICTURE = /\/notes\/[^/]+\.(?:png|jpe?g|webp|gif)$/i;

const list = (v) => (Array.isArray(v) ? v : []);

function wordCount(block) {
  let n = 0;
  for (const t of [block.text, block.q, block.caption, ...list(block.items), ...list(block.lines)]) {
    if (typeof t === "string") n += t.split(/\s+/).filter(Boolean).length;
  }
  return n;
}

/** The different words in the headings, key points and key ideas. */
function searchWords(blocks) {
  const parts = [];
  for (const b of blocks) {
    if (b.type === "heading" || b.type === "keyidea") parts.push(b.text);
    else if (b.type === "keypoints") parts.push(...list(b.items));
  }
  const words = parts.filter((p) => typeof p === "string").join(" ").toLowerCase()
      .replace(/[[\]*]/g, "").split(/[^\p{L}\p{N}'’-]+/u);
  return [...new Set(words)].filter((w) => w.length > 2).join(" ");
}

function pictureCount(blocks) {
  const seen = new Set();
  const walk = (v) => {
    if (typeof v === "string") {
      if (NOTE_PICTURE.test(v)) seen.add(v);
    } else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(blocks);
  return seen.size;
}

/** `{reader: false}`, or the hub's facts about a reader-format study note. */
function hubFields(data) {
  const blocks = list(data.blocks).filter(Boolean);
  if (data.noteFormat !== "study" || !blocks.some((b) => READER_BLOCK_TYPES.has(b.type))) {
    return {reader: false};
  }
  let words = 0;
  let reviseWords = 0;
  let tasks = 0;
  const quizIds = new Set();
  for (const b of blocks) {
    const n = wordCount(b);
    words += n;
    if (!NOT_IN_REVISE.has(b.type)) reviseWords += n;
    if (TASK_BLOCK_TYPES.has(b.type)) tasks += 1;
    if (b.type === "quiz" && typeof b.quizId === "string" && b.quizId) quizIds.add(b.quizId);
  }
  return {
    reader: true,
    minutes: Math.max(1, Math.round(words / 180 + tasks * 0.5)),
    reviseMinutes: Math.max(1, Math.round(reviseWords / 180)),
    quizIds: [...quizIds],
    pictures: pictureCount(blocks),
    seedKey: text(data.seedKey),
    words: searchWords(blocks),
  };
}

/** One note (or slide lesson) as the list holds it: never its content. */
function lightNote(id, data) {
  return {
    id,
    title: String(data.title || ""),
    subject: text(data.subject),
    topic: text(data.topic),
    term: text(data.term),
    grade: text(data.grade),
    noteFormat: text(data.noteFormat),
    hasContent: hasReadableContent(data),
    slideCount: Array.isArray(data.slides) ? data.slides.length : 0,
    ...hubFields(data),
  };
}

/** The grade whose list this document is on, or null when it is on none. */
function listedGrade(data) {
  if (!data || data.isPublished !== true) return null;
  const grade = text(data.grade);
  // The grade becomes a document id, so nothing that could be a path.
  return grade && /^[\w-]{1,20}$/.test(grade) ? grade : null;
}

/**
 * Which grades' lists a write changes. Empty for the common writes that change
 * none: a draft being typed, or a published note's body edited while everything
 * the list says about it stays the same.
 */
function gradesToRebuild(before, after) {
  const was = listedGrade(before);
  const is = listedGrade(after);
  if (was === is) {
    if (!is) return [];
    const same = JSON.stringify(lightNote("", before)) === JSON.stringify(lightNote("", after));
    return same ? [] : [is];
  }
  return [was, is].filter(Boolean);
}

/** `[{id, data}]` of published documents as grade -> entries, in title order. */
function listsByGrade(docs) {
  const byGrade = new Map();
  for (const {id, data} of docs) {
    const grade = listedGrade(data);
    if (!grade) continue;
    if (!byGrade.has(grade)) byGrade.set(grade, []);
    byGrade.get(grade).push(lightNote(id, data));
  }
  for (const [grade, notes] of byGrade) {
    notes.sort((a, b) => a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1));
    byGrade.set(grade, notes.slice(0, MAX_PER_GRADE));
  }
  return byGrade;
}

module.exports = {
  MAX_PER_GRADE,
  hasReadableContent,
  lightNote,
  listedGrade,
  gradesToRebuild,
  listsByGrade,
};
