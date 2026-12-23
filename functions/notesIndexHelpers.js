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
 * none: a draft being typed, or a published note's body edited while its title
 * and place stay the same.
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
