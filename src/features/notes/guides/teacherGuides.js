/**
 * Teacher's Guides, keyed by the seedKey of the learner note they go with.
 *
 * A guide is teacher-only reading that goes with a published learner note,
 * shown on /teacher/notes-guides: a plan for each period (what to say, questions
 * with answers, an activity with its answers, an exit question), background
 * facts, Zambian examples, common mix-ups and every answer to the note's
 * checks and practice quiz.
 *
 * The shape is checked by guideCore.validateGuide (guideCore.spec.js runs it
 * over every entry here). Content is written in our own words; facts follow
 * the learner note the guide is keyed to, so the two never disagree.
 *
 * A note with no entry here shows "Guide coming" on the teacher page.
 *
 * This module holds EVERY guide at once, for the tests and scripts. The page
 * must not import it: it reads guideIndex.js and loads one data file at a time.
 */

import soc_0 from './data/soc_0.js'
import sci_a from './data/sci_a.js'
import sci_b from './data/sci_b.js'
import soc_a from './data/soc_a.js'
import soc_b from './data/soc_b.js'
import soc_c from './data/soc_c.js'
import eng_a from './data/eng_a.js'
import eng_b from './data/eng_b.js'
import eng_c from './data/eng_c.js'
import math_a from './data/math_a.js'
import { HELD_KEYS } from './guideIndex.js'

const WRITTEN_GUIDES = {
  ...soc_0,
  ...sci_a,
  ...sci_b,
  ...soc_a,
  ...soc_b,
  ...soc_c,
  ...eng_a,
  ...eng_b,
  ...eng_c,
  ...math_a,
}

const split = (wantHeld) => Object.freeze(Object.fromEntries(
  Object.entries(WRITTEN_GUIDES).filter(([key]) => HELD_KEYS.has(key) === wantHeld),
))

export const TEACHER_GUIDES = split(false)
export const HELD_GUIDES = split(true)
