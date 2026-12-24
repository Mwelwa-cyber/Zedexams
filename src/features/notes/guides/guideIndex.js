/**
 * Which file each Teacher's Guide is in, and which guides are held.
 *
 * The guides are about 900 KB of text. The Notes & Guides page only needs to
 * know WHICH notes have a guide to draw its topic list, so it reads this
 * small index and loads one data file when a topic is opened.
 *
 * test:teacher-guides fails when a key here and the data files disagree.
 */

/**
 * Guides written for notes that are not in the reader format yet. Learners
 * cannot open those notes (the import skips them), so the Notes & Guides page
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

export const GUIDE_FILES = [
  {
    load: () => import('./data/soc_0.js'),
    keys: [
      'g7sci_ss_1_1',
    ],
  },
  {
    load: () => import('./data/sci_a.js'),
    keys: [
      'g7sci_n_tips', 'g7sci_n_1_1', 'g7sci_n_2_1', 'g7sci_n_2_2', 'g7sci_n_3_1', 'g7sci_n_3_2',
      'g7sci_n_4_1', 'g7sci_n_4_2',
    ],
  },
  {
    load: () => import('./data/sci_b.js'),
    keys: [
      'g7sci_n_4_3', 'g7sci_n_4_4', 'g7sci_n_4_5', 'g7sci_n_5_1', 'g7sci_n_5_2', 'g7sci_n_5_3',
      'g7sci_n_5_4', 'g7sci_n_5_5', 'g7sci_n_5_6',
    ],
  },
  {
    load: () => import('./data/soc_a.js'),
    keys: [
      'g7sci_ss_1_2', 'g7sci_ss_1_3', 'g7sci_ss_1_4', 'g7sci_ss_1_5', 'g7sci_ss_2_1',
      'g7sci_ss_2_2', 'g7sci_ss_3_1', 'g7sci_ss_3_2',
    ],
  },
  {
    load: () => import('./data/soc_b.js'),
    keys: [
      'g7sci_ss_3_3', 'g7sci_ss_3_4', 'g7sci_ss_3_5', 'g7sci_ss_3_6', 'g7sci_ss_4_1',
      'g7sci_ss_4_2', 'g7sci_ss_5_1', 'g7sci_ss_5_2',
    ],
  },
  {
    load: () => import('./data/soc_c.js'),
    keys: [
      'g7sci_ss_5_3', 'g7sci_ss_5_4', 'g7sci_ss_5_5', 'g7sci_ss_6_1', 'g7sci_ss_6_2',
      'g7sci_ss_6_3', 'g7sci_ss_6_4', 'g7sci_ss_6_5',
    ],
  },
  {
    load: () => import('./data/eng_a.js'),
    keys: [
      'g7eng_n_conjunctions', 'g7eng_n_1_1', 'g7eng_n_1_2', 'g7eng_n_1_3', 'g7eng_n_1_4',
      'g7eng_n_1_5', 'g7eng_n_1_6', 'g7eng_n_1_7',
    ],
  },
  {
    load: () => import('./data/eng_b.js'),
    keys: [
      'g7eng_n_1_8', 'g7eng_n_2_1', 'g7eng_n_2_2', 'g7eng_n_2_3', 'g7eng_n_2_4', 'g7eng_n_2_5',
      'g7eng_n_2_6', 'g7eng_n_3_1',
    ],
  },
  {
    load: () => import('./data/eng_c.js'),
    keys: [
      'g7eng_n_3_2', 'g7eng_n_3_3', 'g7eng_n_3_4', 'g7eng_n_3_5', 'g7eng_n_3_6', 'g7eng_n_3_7',
      'g7eng_n_3_8',
    ],
  },
  {
    load: () => import('./data/math_a.js'),
    keys: [
      'g7math_n_1_1', 'g7math_n_1_2', 'g7math_n_1_3', 'g7math_n_1_4', 'g7math_n_1_5',
    ],
  },
]

const FILE_OF = new Map(GUIDE_FILES.flatMap((file) => file.keys.map((key) => [key, file])))

/**
 * The key of the guide for a topic on the teacher page, or '' when it has
 * none. A held guide belongs only to its own teacher-only topic
 * (`learnerReady: false`), never to a published note.
 */
export function guideKeyForTopic(note) {
  const key = typeof note?.seedKey === 'string' ? note.seedKey : ''
  if (!FILE_OF.has(key)) return ''
  return HELD_KEYS.has(key) === (note.learnerReady === false) ? key : ''
}

/** True when `grade` has any held guide (so the page needs the held notes). */
export function gradeHasHeldGuides(grade) {
  return [...HELD_KEYS].some((key) => /^g(\d+)/.exec(key)?.[1] === String(grade))
}

/** Loads one guide. Rejects when its file cannot be fetched. */
export async function loadGuide(key) {
  const file = FILE_OF.get(key)
  if (!file) return null
  const data = await file.load()
  return data.default[key] || null
}
