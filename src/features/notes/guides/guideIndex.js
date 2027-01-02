/**
 * Which notes have a Teacher's Guide, and which guides are held.
 *
 * The guides themselves are NOT in this repository, which is public: they are
 * in the private bucket, one file a guide (teacher-guides/<noteKey>.json), and
 * an admin's page loads one when its topic opens (guideApi.js). This list only
 * says which topics have one, so the page can draw its topic list.
 *
 * `npm run guides:upload` puts the guides in the bucket, and refuses to when
 * the guides it reads and GUIDE_KEYS disagree.
 */

/**
 * Guides written for notes that are not in the reader format yet. Learners
 * cannot open those notes (the import skips them), so the Books & Guides page
 * lists each as a teacher-only topic, with the bundle's first version of the
 * note from data/heldNotes.json (npm run sync:held-guide-notes). They are
 * checked for shape and quiz answers by guideCore.spec.js, and leave this
 * list the day their note is converted: the spec fails for any key listed
 * here whose note has become a reader note, to say so.
 */
export const HELD_KEYS = new Set([
  'g7sci_n_tips',
  'g7sci_n_5_1',
  'g7sci_n_5_2',
  'g7sci_n_5_3',
  'g7sci_n_5_4',
  'g7sci_n_5_5',
  'g7sci_n_5_6',
  'g7sci_ss_2_1',
  'g7sci_ss_2_2',
  'g7sci_ss_3_1',
  'g7sci_ss_3_2',
  'g7sci_ss_3_3',
  'g7sci_ss_3_4',
  'g7sci_ss_3_5',
  'g7sci_ss_3_6',
  'g7sci_ss_4_1',
  'g7sci_ss_4_2',
  'g7sci_ss_5_1',
  'g7sci_ss_5_2',
  'g7sci_ss_5_3',
  'g7sci_ss_5_4',
  'g7sci_ss_5_5',
  'g7sci_ss_6_1',
  'g7sci_ss_6_2',
  'g7sci_ss_6_3',
  'g7sci_ss_6_4',
  'g7sci_ss_6_5',
])

export const GUIDE_KEYS = Object.freeze([
  'g7sci_ss_1_1', 'g7sci_n_tips', 'g7sci_n_1_1', 'g7sci_n_2_1', 'g7sci_n_2_2', 'g7sci_n_3_1',
  'g7sci_n_3_2', 'g7sci_n_4_1', 'g7sci_n_4_2', 'g7sci_n_4_3', 'g7sci_n_4_4', 'g7sci_n_4_5',
  'g7sci_n_5_1', 'g7sci_n_5_2', 'g7sci_n_5_3', 'g7sci_n_5_4', 'g7sci_n_5_5', 'g7sci_n_5_6',
  'g7sci_ss_1_2', 'g7sci_ss_1_3', 'g7sci_ss_1_4', 'g7sci_ss_1_5', 'g7sci_ss_2_1', 'g7sci_ss_2_2',
  'g7sci_ss_3_1', 'g7sci_ss_3_2', 'g7sci_ss_3_3', 'g7sci_ss_3_4', 'g7sci_ss_3_5', 'g7sci_ss_3_6',
  'g7sci_ss_4_1', 'g7sci_ss_4_2', 'g7sci_ss_5_1', 'g7sci_ss_5_2', 'g7sci_ss_5_3', 'g7sci_ss_5_4',
  'g7sci_ss_5_5', 'g7sci_ss_6_1', 'g7sci_ss_6_2', 'g7sci_ss_6_3', 'g7sci_ss_6_4', 'g7sci_ss_6_5',
  'g7eng_n_conjunctions', 'g7eng_n_1_1', 'g7eng_n_1_2', 'g7eng_n_1_3', 'g7eng_n_1_4',
  'g7eng_n_1_5', 'g7eng_n_1_6', 'g7eng_n_1_7', 'g7eng_n_1_8', 'g7eng_n_2_1', 'g7eng_n_2_2',
  'g7eng_n_2_3', 'g7eng_n_2_4', 'g7eng_n_2_5', 'g7eng_n_2_6', 'g7eng_n_3_1', 'g7eng_n_3_2',
  'g7eng_n_3_3', 'g7eng_n_3_4', 'g7eng_n_3_5', 'g7eng_n_3_6', 'g7eng_n_3_7', 'g7eng_n_3_8',
  'g7math_n_1_1', 'g7math_n_1_2', 'g7math_n_1_3', 'g7math_n_1_4', 'g7math_n_1_5',
])

const HAS_GUIDE = new Set(GUIDE_KEYS)

/** True when this note key has a Teacher's Guide (in the bucket). */
export const guideKeyIsKnown = (key) => typeof key === 'string' && HAS_GUIDE.has(key)

/**
 * The key of the guide for a topic on the teacher page, or '' when it has
 * none. A held guide belongs only to its own teacher-only topic
 * (`learnerReady: false`), never to a published note.
 */
export function guideKeyForTopic(note) {
  const key = typeof note?.seedKey === 'string' ? note.seedKey : ''
  if (!HAS_GUIDE.has(key)) return ''
  return HELD_KEYS.has(key) === (note.learnerReady === false) ? key : ''
}

/** True when `grade` has any held guide (so the page needs the held notes). */
export function gradeHasHeldGuides(grade) {
  return [...HELD_KEYS].some((key) => /^g(\d+)/.exec(key)?.[1] === String(grade))
}
