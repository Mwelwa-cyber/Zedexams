"use strict";

/**
 * ZedExams' own books, read by teachers on /teacher/books: the rules.
 *
 * Pure, so `test:teacher-books` runs it with plain node. The Storage reads and
 * the HTTP answer are in teacherBooksHandler.js.
 *
 * THIS REPOSITORY IS PUBLIC. Nothing of a book may be written here: no page, no
 * heading, no sentence, in code, tests or fixtures. A book is a folder in the
 * private bucket (storage.rules lets nobody read it):
 *
 *   teacher-books/<folder>/book.json         title, topics, units, page numbers, headings
 *   teacher-books/<folder>/text.json         the words of each page, for search
 *   teacher-books/<folder>/pages/0001.webp   one picture for each page
 *   teacher-books/<folder>/units/01.webp     the small picture on a unit's card
 *   teacher-books/<folder>/cover.webp
 *
 * WHO READS WHAT (the owner's choice, 2026-12-27)
 *   Pro and Max teachers, and admins      every page
 *   every other teacher, trial included   the first `freeUnits` units
 *   anyone else                           nothing
 * This is NOT the download rule (assertCanDownloadTeacherFiles), which lets a
 * trial through. A workbook has rules of its own: workbooksCore.js.
 */

const BOOK_ROOT = "teacher-books";

/**
 * The books on the shelf. A new edition goes into a NEW folder and changes
 * `folder` here, so the pages, the contents and the search always belong
 * together.
 *
 * A workbook (workbooksCore.js) stands under the book it `goesWith`. One with no
 * learner's book is a book of its own, in a `section` of the shelf. Its
 * `className` stands before its title, because two classes can be the same age.
 *
 * A set of WORKSHEETS is an entry like a workbook's (its book.json says that it
 * is one: workbooksCore.js). The shelf keeps the order of this list, so a set
 * stands right after the workbook of its class; to move it, move its entry.
 */
const BOOKS = Object.freeze([
  Object.freeze({
    id: "grade-3-maths-science",
    folder: "grade-3-maths-science-2026-12-27",
    freeUnits: 2,
  }),
  Object.freeze({
    id: "grade-3-maths-workbook-term-1",
    kind: "workbook",
    folder: "grade-3-maths-workbook-term-1-2026-12-28",
    goesWith: "grade-3-maths-science",
  }),
  Object.freeze({
    id: "grade-3-science-workbook-term-1",
    kind: "workbook",
    folder: "grade-3-science-workbook-term-1-2026-12-28",
    goesWith: "grade-3-maths-science",
  }),
  Object.freeze({
    id: "early-childhood-3-to-4-term-1",
    kind: "workbook",
    folder: "early-childhood-nursery-one-term-1-2026-12-28",
    section: "early-childhood",
    className: "Nursery One",
  }),
  Object.freeze({
    id: "early-childhood-nursery-one-worksheets",
    kind: "workbook",
    folder: "early-childhood-nursery-one-worksheets-2026-12-28",
    section: "early-childhood",
    className: "Nursery One",
  }),
  Object.freeze({
    id: "early-childhood-nursery-two-term-1",
    kind: "workbook",
    folder: "early-childhood-nursery-two-term-1-2026-12-28",
    section: "early-childhood",
    className: "Nursery Two",
  }),
  Object.freeze({
    id: "early-childhood-nursery-two-worksheets",
    kind: "workbook",
    folder: "early-childhood-nursery-two-worksheets-2026-12-28",
    section: "early-childhood",
    className: "Nursery Two",
  }),
  Object.freeze({
    id: "early-childhood-4-to-5-term-1",
    kind: "workbook",
    folder: "early-childhood-reception-term-1-2026-12-28",
    section: "early-childhood",
    className: "Reception",
  }),
  Object.freeze({
    id: "early-childhood-reception-worksheets",
    kind: "workbook",
    folder: "early-childhood-reception-worksheets-2026-12-28",
    section: "early-childhood",
    className: "Reception",
  }),
]);

const isWorkbook = (entry) => entry.kind === "workbook";
const workbooksOf = (id) => BOOKS.filter((b) => isWorkbook(b) && b.goesWith === id);

const WHOLE_BOOK_PLANS = new Set(["pro", "max"]);

// The most pages one search answers with; a word on more pages is counted only.
const MAX_HITS = 100;
const MAX_QUERY = 80;
const MAX_WORDS = 8;

const bookById = (id) => BOOKS.find((b) => b.id === id) || null;

/** `plan` is the LIVE plan from getUserPlanContext: an ended one is already "free". */
const readsWholeBook = (plan) => WHOLE_BOOK_PLANS.has(plan);

/** May this account open the books at all? */
function readerRole(role) {
  if (role === "admin" || role === "superAdmin") return "admin";
  return role === "teacher" ? "teacher" : null;
}

const pad = (n, size) => String(n).padStart(size, "0");
const pagePath = (folder, page) => `${BOOK_ROOT}/${folder}/pages/${pad(page, 4)}.webp`;
const answersPath = (folder, page) => `${BOOK_ROOT}/${folder}/answers/${pad(page, 4)}.webp`;
const printPath = (folder, fileId) => `${BOOK_ROOT}/${folder}/print/${fileId}.pdf`;
const contentsPath = (folder) => `${BOOK_ROOT}/${folder}/book.json`;
const textPath = (folder) => `${BOOK_ROOT}/${folder}/text.json`;

/** "cover" or "unit-3" to its file, or null. Built from the number, never from the text sent. */
function picturePath(folder, name, book) {
  if (name === "cover") return `${BOOK_ROOT}/${folder}/cover.webp`;
  const m = /^unit-(\d{1,2})$/.exec(String(name || ""));
  const unit = m && book.units.find((u) => u.n === Number(m[1]));
  // Only a book has a small picture for each unit.
  return unit && !book.print ? `${BOOK_ROOT}/${folder}/units/${pad(unit.n, 2)}.webp` : null;
}

/**
 * THE TEACHER'S GUIDES (2027-01-01, the owner: they were in the code, where
 * anyone could read them). One JSON file a guide, in the same private bucket:
 *
 *   teacher-guides/<noteKey>.json     e.g. teacher-guides/g7sci_ss_1_1.json
 *
 * Only an admin reads them (`?guide=<noteKey>`): teachers have no guides today
 * (CLAUDE.md, the owner's choice of 2026-12-26). They are put in the bucket by
 * `npm run guides:upload`, never by a deploy, and never written in this repository.
 */
const GUIDE_ROOT = "teacher-guides";

/** A guide's file, or null when `key` is not a note key. Built from the key's own letters only. */
function guidePath(key) {
  const k = String(key || "");
  return /^g\d{1,2}[a-z]{2,8}_[a-z0-9_]{1,40}$/.test(k) ? `${GUIDE_ROOT}/${k}.json` : null;
}

/** The page number asked for, or null when it is not a page of this book. */
function pageNumber(raw, book) {
  if (!/^\d{1,4}$/.test(String(raw ?? ""))) return null;
  const page = Number(raw);
  return page >= 1 && page <= book.pages ? page : null;
}

/** The last page every teacher may read. 0 (nothing) if the book has no such unit. */
function lastFreePage(book, freeUnits) {
  const unit = book.units.find((u) => u.n === freeUnits);
  return unit ? unit.to : 0;
}

/** Is this page kept from a reader without the whole book? */
const isLocked = (page, freeTo, whole) => !whole && !(page <= freeTo);

/**
 * A book's own line about itself, from its book.json (`about`), or "" when it has
 * none: the screens then say what every Learner's Book here holds.
 */
const aboutOf = (book) => (typeof book.about === "string" && book.about.trim() ? book.about.trim().slice(0, 200) : "");

/**
 * What the browser is told about a book. A locked unit keeps only its number,
 * title and first and last page: its headings are words of the book.
 */
function contentsFor(entry, book, whole) {
  const freeTo = lastFreePage(book, entry.freeUnits);
  return {
    id: entry.id,
    title: book.title,
    pages: book.pages,
    whole,
    freeUnits: entry.freeUnits,
    freeTo,
    ...(aboutOf(book) ? {about: aboutOf(book)} : {}),
    topics: book.topics.map(({n, title, colour}) => ({n, title, colour})),
    units: book.units.map((u) => {
      const open = {n: u.n, title: u.title, topic: u.topic, from: u.from, to: u.to};
      return isLocked(u.to, freeTo, whole) ? open :
        {...open, test: u.test, answers: u.answers, notes: u.notes, headings: u.headings};
    }),
  };
}

// ── Search ──────────────────────────────────────────────────────────────

/** "mixtures" also finds "mixture"; a single maths sign is a word of its own. */
function wordPatterns(query) {
  const words = String(query || "").slice(0, MAX_QUERY).toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  return words.map((w) => {
    const stem = (w.length > 3 ? w.replace(/s$/, "") : w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return `(?<![\\p{L}\\p{N}])${stem}\\p{L}*`;
  });
}

const isSearchable = (query) => {
  const q = String(query || "").trim();
  return q.length >= 2 || /\p{Sm}/u.test(q);
};

/** Text cut into [words, found] pieces, so the page can mark what was found without HTML. */
function marked(text, patterns) {
  const any = new RegExp(patterns.join("|"), "giu");
  const out = [];
  let at = 0;
  for (const m of text.matchAll(any)) {
    if (!m[0]) continue;
    if (m.index > at) out.push([text.slice(at, m.index), false]);
    out.push([m[0], true]);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push([text.slice(at), false]);
  return out;
}

function snippet(text, patterns) {
  const first = new RegExp(patterns[0], "iu").exec(text);
  const from = Math.max(0, text.lastIndexOf(" ", Math.max(0, first.index - 50)) + 1);
  const pieces = marked(text.slice(from, from + 150), patterns);
  if (from) pieces.unshift(["…", false]);
  if (from + 150 < text.length) pieces.push(["…", false]);
  return pieces;
}

/** The lesson a page belongs to, from the contents. */
function headingAt(book, page) {
  const unit = book.units.filter((u) => u.from <= page).pop();
  if (!unit) return {unit: null, heading: "What is in this book"};
  if (page > unit.to) return {unit: unit.n, heading: "Back cover"};
  if (page >= unit.answers) return {unit: unit.n, heading: "Answers for the teacher"};
  if (page >= unit.test) return {unit: unit.n, heading: `Unit ${unit.n} test`};
  const h = unit.headings.filter(([p]) => p <= page).pop();
  return {unit: unit.n, heading: h ? h[1] : unit.title};
}

/**
 * Pages and units with these words. A reader without the whole book searches
 * only the pages they may open: not even the NUMBER of locked pages is told,
 * because that would answer "is this word in Unit 12?". Unit titles are public,
 * so a locked unit is still found by its title and by what it covers.
 */
function searchBook({entry, book, text, query, whole}) {
  if (!isSearchable(query)) return {total: 0, split: false, units: [], hits: []};
  const patterns = wordPatterns(query);
  const tests = patterns.map((p) => new RegExp(p, "iu"));
  const has = (s) => tests.every((t) => t.test(s));
  const freeTo = lastFreePage(book, entry.freeUnits);

  const units = book.units
      .filter((u) => has(`${u.title} ${u.covers}`))
      .sort((a, b) => Number(has(b.title)) - Number(has(a.title)))
      .slice(0, 3)
      .map((u) => ({n: u.n, title: marked(u.title, patterns)}));

  const headed = new Set(book.units.flatMap((u) => u.headings.filter(([, t]) => has(t)).map(([p]) => p)));
  const start = book.units[0].from; // the cover and the contents pages are not searched
  let found = text
      .map((words, i) => ({page: i + 1, words}))
      .filter((h) => h.page >= start && !isLocked(h.page, freeTo, whole) && has(h.words));
  const phrase = found.filter((h) => h.words.toLowerCase().includes(String(query).trim().toLowerCase()));
  const split = patterns.length > 1 && !phrase.length;
  if (patterns.length > 1 && phrase.length) found = phrase;
  found.sort((a, b) => Number(headed.has(b.page)) - Number(headed.has(a.page)) || a.page - b.page);

  return {
    total: found.length,
    split,
    units,
    hits: found.slice(0, MAX_HITS).map((h) => {
      const {unit, heading} = headingAt(book, h.page);
      return {page: h.page, unit, heading: marked(heading, patterns), words: snippet(h.words, patterns)};
    }),
  };
}

module.exports = {
  aboutOf,
  BOOKS,
  BOOK_ROOT,
  GUIDE_ROOT,
  guidePath,
  MAX_HITS,
  bookById,
  isWorkbook,
  workbooksOf,
  readsWholeBook,
  readerRole,
  pagePath,
  answersPath,
  printPath,
  picturePath,
  contentsPath,
  textPath,
  pageNumber,
  lastFreePage,
  isLocked,
  contentsFor,
  searchBook,
};
