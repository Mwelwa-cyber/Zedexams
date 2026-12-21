// src/features/notes/lib/topicDrawings.js
//
// Which small drawing a topic row on the Notes subject page shows in place
// of its number badge (the owner's picture of 2026-12-21: a fraction on
// each fractions topic, a little graph on each proportion topic).
//
// Mathematics only, for now. The owner asked for the other subjects to be
// left out; a topic with no drawing keeps the number badge or the subject
// icon exactly as before.
//
// A topic is matched by its seed key first (stable, set by the Grade 7
// bundle import) and by its title second, so a note added by hand with the
// same title still gets its drawing.
//
// Pure: no DOM, no React, no Firebase.

/** The Maths drawings by seed key (src/features/notes/seed/grade7Seed.json). */
const MATHS_BY_SEED_KEY = {
  g7math_n_1_1: 'ops',
  g7math_n_1_2: 'add',
  g7math_n_1_3: 'sub',
  g7math_n_1_4: 'mul',
  g7math_n_1_5: 'div',
  g7math_n_4_1: 'direct',
  g7math_n_4_2: 'inverse',
  g7math_n_4_3: 'graphs',
}

/** The same drawings by title, written as `titleKey` reduces a title. */
const MATHS_BY_TITLE = {
  'operations on fractions': 'ops',
  'addition of fractions': 'add',
  'subtraction of fractions': 'sub',
  'multiplication of fractions': 'mul',
  'division of fractions': 'div',
  'direct proportion': 'direct',
  'inverse indirect proportion': 'inverse',
  'indirect proportion': 'inverse',
  'inverse proportion': 'inverse',
  'graphs in direct and indirect proportion': 'graphs',
}

/** Every drawing a topic can name (the keys TopicDrawing draws). */
export const TOPIC_DRAWING_KINDS = ['ops', 'add', 'sub', 'mul', 'div', 'direct', 'inverse', 'graphs']

/** "1.2 Addition of Fractions" → "addition of fractions": the topic number,
 * punctuation and extra spaces dropped, lower case. */
export function titleKey(title) {
  return String(title ?? '')
    .toLowerCase()
    .replace(/^\s*\d+(?:\.\d+)+\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * The drawing for one topic row, or null for none.
 * @param {string} subjectKey the subject's curriculum id (subjectKeyOf)
 * @param {{seedKey?: string|null, title?: string}} row
 */
export function topicDrawingKind(subjectKey, row) {
  if (subjectKey !== 'mathematics') return null
  return MATHS_BY_SEED_KEY[row?.seedKey] || MATHS_BY_TITLE[titleKey(row?.title)] || null
}

/** Whether a subject's card carries the faint drawings behind its header. */
export function hasSubjectCardArt(subjectKey) {
  return subjectKey === 'mathematics'
}
