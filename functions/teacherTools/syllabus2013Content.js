/**
 * The CONTENT part of the 2013 (OBC) syllabus: KNOWLEDGE, SKILLS and VALUES.
 *
 * The printed syllabus puts three columns under one CONTENT heading, straight
 * after SPECIFIC OUTCOMES. The digitised sheets kept the columns but not always
 * their names (the merged heading took one of the three), so they are read by
 * POSITION here, never by label: first knowledge, then skills, then values.
 *
 * Rows stay tied to the outcome codes beside them, so a scheme of work can give
 * a week the content of that week's outcomes.
 *
 * Pure: no Firebase, no I/O. Tests: syllabus2013Content.test.js.
 */

const CONTENT_KEYS = Object.freeze(["knowledge", "skills", "values"]);

const OUTCOME_CODE_RE = /\d+(?:\.\d+){2,}/g;
const STARTS_WITH_CODE_RE = /^\W*\d+(?:\.\d+){2,}/;
// A phrase a page edge cut off ("Knowledge and awareness of").
const CUT_OFF_RE = /(?:,|\b(?:and|or|of|in|on|for|to|the|a|an|with|by|from|such as))$/i;

/** Every outcome code in a string, in order, once each. */
function outcomeCodes(text) {
  const repaired = String(text || "")
      .replace(/(\d)\s*\.\s*\.+\s*(\d)/g, "$1.$2")
      .replace(/(\d)\s+\.(\d)/g, "$1.$2");
  return Array.from(new Set(repaired.match(OUTCOME_CODE_RE) || []));
}

/** A content cell as raw points: "• a • b", or "- a - b" in the PE sheets. */
function splitPoints(cell) {
  const text = String(cell || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  const parts = /[•●·▪◦]/.test(text) ? text.split(/[•●·▪◦]/) :
    (/^[-–]\s/.test(text) ? text.split(/(?:^|\s)[-–]\s/) : [text]);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** True when `next` carries on the phrase `prev` was cut in (a page break). */
function continues(prev, next) {
  if (!prev || !next) return false;
  if ((prev.match(/\(/g) || []).length > (prev.match(/\)/g) || []).length) return true;
  if (/[.!?;:]$/.test(prev)) return false;
  return /^[a-z(]/.test(next) || CUT_OFF_RE.test(prev);
}

function appendPoints(list, points) {
  points.forEach((point, i) => {
    const last = list.length - 1;
    if (i === 0 && continues(list[last], point)) list[last] = `${list[last]} ${point}`;
    else list.push(point);
  });
}

/**
 * Add one syllabus row to a topic's content rows.
 * @param {Array<object>} rows  the topic's rows so far; changed in place
 * @param {string} outcomesCell  the SPECIFIC OUTCOMES cell
 * @param {string[]} cells  every cell to the right of it, in column order
 */
function appendContentRow(rows, outcomesCell, cells) {
  const outcomes = String(outcomesCell || "").trim();
  // Some sheets slipped one column: the outcomes sit where knowledge belongs.
  const shifted = STARTS_WITH_CODE_RE.test(String(cells[0] || ""));
  const [knowledge, skills, values] = (shifted ? cells.slice(1) : cells).map(splitPoints);
  const codes = outcomeCodes(shifted ? cells[0] : outcomes);
  const last = rows[rows.length - 1];

  // The torn tail of a slipped row's outcomes, not content.
  if (last && last.shifted && !outcomes && !shifted && !(skills || []).length && !(values || []).length) return;

  // A row that does not open with a code is the rest of the row above it.
  const carriesOn = last && !shifted && !STARTS_WITH_CODE_RE.test(outcomes);
  const row = carriesOn ? last : {codes: [], knowledge: [], skills: [], values: []};
  if (!carriesOn) {
    if (shifted) row.shifted = true;
    rows.push(row);
  }
  for (const code of codes) if (!row.codes.includes(code)) row.codes.push(code);
  appendPoints(row.knowledge, knowledge || []);
  appendPoints(row.skills, skills || []);
  appendPoints(row.values, values || []);
}

function cleanPoints(points) {
  const seen = new Set();
  const out = [];
  for (const raw of points) {
    const point = raw.replace(/\s+([,;:.])/g, "$1").replace(/[\s.;,]+$/, "").trim();
    const key = point.toLowerCase();
    if (point.length < 3 || seen.has(key)) continue;
    if (STARTS_WITH_CODE_RE.test(point) || CUT_OFF_RE.test(raw.trim())) continue;
    seen.add(key);
    out.push(point);
  }
  return out;
}

/** The rows ready to use: tidy points, and no row left without any. */
function finishContentRows(rows) {
  return (rows || []).map((r) => ({
    codes: r.codes,
    knowledge: cleanPoints(r.knowledge),
    skills: cleanPoints(r.skills),
    values: cleanPoints(r.values),
  })).filter((r) => CONTENT_KEYS.some((k) => r[k].length));
}

module.exports = {CONTENT_KEYS, outcomeCodes, appendContentRow, finishContentRows};
