"use strict";

/**
 * The workbooks that go with ZedExams' own books: the rules.
 *
 * Pure, like teacherBooksCore.js, and run by the same test. A workbook is a
 * book on the same shelf, behind the same door, with three things a book does
 * not have: the same pages WITH THE ANSWERS, files to print, and a print size.
 *
 * THIS REPOSITORY IS PUBLIC: no title, page, answer or file of a workbook may
 * be written here. What is in one is told by its book.json in the bucket:
 *
 *   teacher-books/<folder>/book.json          title, term, units, what can be printed
 *   teacher-books/<folder>/pages/0001.webp    the learner's page
 *   teacher-books/<folder>/answers/0001.webp  the same page with the answers
 *   teacher-books/<folder>/cover.webp
 *   teacher-books/<folder>/print/a4-1.pdf         workbook 1, for A4 paper
 *   teacher-books/<folder>/print/a4-1-cover.pdf   its cover, when it is a file of its own
 *   teacher-books/<folder>/print/a4-answers.pdf   the teacher's copy
 *
 * THE TWO SIZES ARE TWO EDITIONS. A3 paper folds into an A4 book, A4 paper into
 * an A5 book, and they hold DIFFERENT pages: "workbook 2" is not the same in
 * both. So a file is always asked for by size and number together.
 *
 * A SET OF WORKSHEETS is the same thing with `worksheets` in its book.json: loose
 * A4 pages, one side each, that a teacher picks by topic. Its units are the
 * topics, a page's heading is that sheet's title, and it has ONE file, `a4-1`.
 * `worksheets` is where the pages are in that file (`kids`, `pages`, `root`,
 * `size`, `xref`), so that the browser can make a file of the picked ones only.
 */

/**
 * WHO MAY READ AND WHO MAY PRINT (the owner's choice, 2026-12-28: only Max
 * prints). The one place where it is decided: the page
 * only draws what the server says. An admin has what `max` has, and a trial or
 * a Free starter what `free` has.
 *
 *   pages    how many pages, from the first one, this plan reads
 *   answers  may it see the pages with the answers?
 *   print    how many workbooks of each title it prints, from Workbook 1
 *   key      may it download the teacher's copy, which holds EVERY page?
 */
const ALL = Infinity;
const WORKBOOK_RULES = Object.freeze({
  free: Object.freeze({pages: 6, answers: false, print: 0, key: false}),
  pro: Object.freeze({pages: ALL, answers: true, print: 0, key: false}),
  max: Object.freeze({pages: ALL, answers: true, print: ALL, key: true}),
});
/** The same for worksheets. The owner has not chosen yet, so for now they go by the workbooks' rules. */
const WORKSHEET_RULES = WORKBOOK_RULES;
const PLAN_NAMES = Object.freeze([["pro", "Pro"], ["max", "Max"]]);

const PAPERS = Object.freeze(["a3", "a4"]);

/** `plan` is the live plan, or "admin"; `book` is the workbook's or the worksheets' book.json. */
const rulesOf = (book) => (book.worksheets ? WORKSHEET_RULES : WORKBOOK_RULES);
const rulesFor = (plan, book) => rulesOf(book)[plan === "admin" ? "max" : ["pro", "max"].includes(plan) ? plan : "free"];

/** The cheapest plan whose rules say yes, by the name teachers read. */
const comesWith = (book, says) => (PLAN_NAMES.find(([plan]) => says(rulesOf(book)[plan])) || [null, null])[1];

const pageOpen = (rules, page) => page <= rules.pages;

/**
 * A file's name in the address ("a4-2", "a4-2-cover", "a3-answers") to what it
 * is, or null when this workbook has no such file. The path is built from what
 * was found, never from the text sent.
 */
function printFile(name, book) {
  const m = /^(a3|a4)-(?:(\d)(-cover)?|(answers))$/.exec(typeof name === "string" ? name : "");
  const size = m && book.print && book.print[m[1]];
  if (!size) return null;
  if (m[4]) return size.answers ? {paper: m[1], n: 0, part: "answers", saveAs: size.answers} : null;
  const n = Number(m[2]);
  const one = size.books.find((b) => b.n === n);
  if (!one) return null;
  if (!m[3]) return {paper: m[1], n, part: "pages", saveAs: one.saveAs};
  return one.cover ? {paper: m[1], n, part: "cover", saveAs: one.cover} : null;
}

const fileId = ({paper, n, part}) => (part === "answers" ? `${paper}-answers` : part === "cover" ? `${paper}-${n}-cover` : `${paper}-${n}`);
const fileOpen = (rules, file) => (file.part === "answers" ? rules.key : file.n <= rules.print);

/** What the browser is told can be printed: `open`, or the plan it comes with. */
function printsFor(rules, book) {
  const item = (file, more) => ({
    ...more, id: fileId(file), saveAs: file.saveAs, open: fileOpen(rules, file),
    comesWith: fileOpen(rules, file) ? null : comesWith(book, (r) => fileOpen(r, file)),
  });
  return PAPERS.filter((paper) => book.print && book.print[paper]).map((paper) => {
    const size = book.print[paper];
    return {
      paper,
      folds: size.folds,
      books: size.books.map((b) => {
        const one = item({paper, n: b.n, part: "pages", saveAs: b.saveAs}, {n: b.n, title: b.title, from: b.from, to: b.to, sheets: b.sheets});
        // A cover that is not a file of its own is the first sheet of the workbook's file.
        return {...one, cover: b.cover ? {id: fileId({paper, n: b.n, part: "cover"}), saveAs: b.cover} : null};
      }),
      answers: size.answers ? item({paper, n: 0, part: "answers", saveAs: size.answers}) : null,
    };
  });
}

/** "Nursery One: " before the title of a workbook made for one class. */
const forClass = (entry, title) => (entry.className ? `${entry.className}: ${title}` : title);

/** A workbook on the shelf, and under its book. */
const cardFor = (entry, book, rules) => ({
  id: entry.id, kind: "workbook", title: forClass(entry, book.title), short: forClass(entry, book.short), forWhom: book.forWhom || "", term: book.term,
  // The class an early childhood workbook is for, so the shelf can sort by it.
  className: entry.className || null,
  goesWith: entry.goesWith || null, units: entry.goesWith ? book.units.filter((u) => !u.plain).map((u) => u.n) : [],
  papers: PAPERS.filter((p) => book.print && book.print[p]),
  worksheets: book.worksheets ? book.pages : 0, // how many sheets to pick from
  canPrint: rules.print > 0,
  printWith: rules.print > 0 ? null : comesWith(book, (r) => r.print > 0),
});

/**
 * One workbook, as this reader may have it. `parent` is the book it goes with
 * (its book.json), or null. Page headings past the free pages are left out.
 */
function workbookFor({entry, book, rules, parent}) {
  const whole = rules.pages >= book.pages;
  const freeTo = Math.min(rules.pages, book.pages);
  return {
    ...cardFor(entry, book, rules),
    pages: book.pages,
    whole,
    freeTo,
    edition: book.edition || "",
    numbered: book.numbered || book.pages, // the last page with a printed number
    add: book.add || 0, // printed number = page + add
    shape: book.shape || null,
    middle: Boolean(book.middle), // its middle sheet is the teacher's, to lift out
    cards: Boolean(book.cards), // the leaf before its back cover has cards to cut out
    answers: {has: Boolean(book.answers), open: Boolean(book.answers) && rules.answers, comesWith: comesWith(book, (r) => r.answers)},
    parent: parent ? {id: entry.goesWith, title: parent.title} : null,
    topics: [{n: 1, title: "", colour: book.colour || ""}],
    units: book.units.map((u) => {
      const inBook = parent && !u.plain ? parent.units.find((p) => p.n === u.n) : null;
      return {
        n: u.n, word: u.word, title: u.title, plain: Boolean(u.plain), topic: 1, from: u.from, to: u.to,
        headings: (u.headings || []).filter(([page]) => pageOpen(rules, page)), inBook: inBook ? inBook.from : 0,
      };
    }),
    prints: printsFor(rules, book),
    inFile: book.worksheets && rules.print > 0 ? book.worksheets : null,
  };
}

module.exports = {WORKBOOK_RULES, WORKSHEET_RULES, rulesFor, comesWith, pageOpen, printFile, fileId, fileOpen, printsFor, cardFor, workbookFor};
