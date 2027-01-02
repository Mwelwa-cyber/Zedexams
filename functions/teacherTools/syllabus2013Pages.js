/**
 * The printed page of each outcome in the 2013 (OBC) syllabuses.
 *
 * data/syllabus-pages-2013.json was read from the Curriculum Development
 * Centre's own documents. Under each page number it lists the outcome codes
 * printed there, in printed order, spelt as curriculum-data-2013.json spells
 * them. A code we could not place is left out: no page is better than a wrong
 * one. Religious Education 2046 prints no codes in Grades 11 and 12, so it
 * lists the first and last page of each topic instead.
 *
 * Pure apart from reading that file. Tests: syllabus2013Pages.test.js.
 */

const DATA = require("../data/syllabus-pages-2013.json");

/** A topic title without its number, capitals or punctuation. */
function topicKey(title) {
  return String(title || "").toLowerCase().replace(/[^a-z]/g, "");
}

/** The syllabus as a reference names it, or "" when we hold no such syllabus. */
function syllabusName(studioSubject) {
  return DATA[studioSubject] ? DATA[studioSubject].name : "";
}

/**
 * Pages for one grade's sheet. Some syllabuses use a code twice, so `next` must
 * be asked in the order the sheet prints its outcomes: the second time it is
 * asked for a code it answers with that code's second place.
 * @param {string} studioSubject  key of curriculum-data-2013.json
 * @param {string} sheetName  e.g. "Grade 11"
 */
function sheetPages(studioSubject, sheetName) {
  const sheet = (DATA[studioSubject] && DATA[studioSubject].grades[sheetName]) || {};
  const byCode = new Map();
  for (const [page, codes] of Object.entries(sheet.pages || {})) {
    for (const code of codes.split(" ")) {
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push(Number(page));
    }
  }
  const asked = new Map();
  const topics = Object.entries(sheet.topics || {});
  return {
    next(code) {
      const pages = byCode.get(code) || [];
      const turn = asked.get(code) || 0;
      asked.set(code, turn + 1);
      return pages[Math.min(turn, pages.length - 1)] || null;
    },
    topicSpan(title) {
      const key = topicKey(title);
      const hit = topics.find(([name]) => key.includes(topicKey(name)));
      return hit ? hit[1] : null;
    },
  };
}

module.exports = {syllabusName, sheetPages, topicKey};
