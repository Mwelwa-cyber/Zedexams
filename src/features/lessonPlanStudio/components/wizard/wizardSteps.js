/**
 * wizardSteps — pure step model + per-step validation for the Lesson Plan
 * Studio wizard. No React, no I/O: everything here is unit-testable with a
 * plain studioState-shaped object.
 *
 * Three steps:
 *   0 Lesson setup        — curriculum, class, subject, duration, date, …
 *   1 Topic and lesson    — topic, subtopic, curriculum summary (+ outcomes
 *                           for the Previous curriculum), then where the
 *                           lesson happens and single lesson / series (CBC)
 *   2 Check and generate  — summary, plan length, advanced options and the
 *                           Generate action
 *
 * The studio used to pace the same fields over five steps (Context and Format
 * were steps of their own). Validation rules are the SAME rules the studio has
 * always enforced via computeIsValid (LessonPlanStudio.jsx), split per step,
 * plus the wizard's date requirement for step 0. computeIsValid remains the
 * final generate gate — these step checks only pace the teacher through the
 * form.
 */

import { outcomesForRow, planningModeFor } from '../../lib/lessonScope.js'

export const WIZARD_STEPS = [
  {
    id: 'setup',
    title: 'Lesson setup',
    short: 'Setup',
    description: 'Class, subject and day. Most of it is filled in for you.',
  },
  {
    id: 'topic',
    title: 'Topic and lesson',
    short: 'Topic',
    description: 'Pick the topic. The syllabus details fill in by themselves.',
  },
  {
    id: 'review',
    title: 'Check and generate',
    short: 'Check',
    description: 'Look over your lesson, choose how long the plan is, then generate.',
  },
]

export const WIZARD_STEP_COUNT = WIZARD_STEPS.length
export const TOPIC_STEP = 1
export const REVIEW_STEP = WIZARD_STEP_COUNT - 1

/** Clamp any value to a valid step index (0 … 2). */
export function clampStep(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(Math.max(Math.trunc(n), 0), WIZARD_STEP_COUNT - 1)
}

const VALID = { valid: true, reason: null, fieldId: null }

function invalid(reason, fieldId = null) {
  return { valid: false, reason, fieldId }
}

/**
 * Validate one step against the current studio state.
 *
 * @param {number} stepIndex 0-based wizard step
 * @param {object} s a studioState-shaped object ({ curriculumMode,
 *   lessonDetails, topicData, selectedOutcomes, learningEnvironments,
 *   lessonSeries, lessonBreakdown, formatOptions })
 * @returns {{ valid: boolean, reason: string|null, fieldId: string|null }}
 *   `reason` is teacher-readable ("Select a subject to continue.");
 *   `fieldId` is the DOM id of the first invalid control, for focusing.
 */
export function validateStep(stepIndex, s) {
  if (!s) return invalid('Something went wrong. Reload the page to continue.')
  const step = clampStep(stepIndex)
  const details = s.lessonDetails ?? {}
  const topic = s.topicData ?? {}
  const mode = s.curriculumMode

  if (step === 0) {
    if (!mode) return invalid('Choose a curriculum to continue.', 'lpw-curriculum-cbc')
    if (!details.grade) return invalid('Select a class to continue.', 'ldf-grade')
    if (!details.subject) return invalid('Select a subject to continue.', 'ldf-subject')
    if (!details.duration) return invalid('Choose a lesson duration to continue.', 'ldf-duration')
    if (!details.date) return invalid('Pick the lesson date to continue.', 'ldf-date')
    return VALID
  }

  if (step === TOPIC_STEP) {
    if (!topic.topic) return invalid('Select a topic to continue.', 'tsf-topic')
    if (!topic.subtopic) return invalid('Select a subtopic to continue.', 'tsf-subtopic')
    if (mode === 'cbc' && !topic.subtopicRow?.specificCompetence) {
      return invalid('Curriculum details are still loading — one moment.', 'tsf-subtopic')
    }
    if (mode === 'previous' && outcomesForRow(s.selectedOutcomes, topic.subtopicRow).length === 0) {
      return invalid('Select at least one specific outcome to continue.', 'sof-outcomes')
    }
    // Where the lesson happens + single lesson / series are CBC-only; the
    // Previous curriculum has neither.
    if (mode !== 'cbc') return VALID
    if (!(s.learningEnvironments?.length > 0)) {
      return invalid('Choose where the lesson will happen.', 'lpw-env-artificial')
    }
    const planningMode = planningModeFor(mode, s.lessonSeries)
    if (planningMode === 'series' && !(s.lessonBreakdown?.length > 0)) {
      return invalid('Build your lesson series (or switch to Single Lesson) to continue.', 'lpf-count')
    }
    return VALID
  }

  // Check and generate: every earlier step must pass, then the plan's own
  // format choices (which all carry defaults, so this only ever trips on a
  // corrupt draft).
  const firstBad = firstInvalidStep(s)
  if (firstBad !== -1) {
    const bad = validateStep(firstBad, s)
    return invalid(bad.reason, bad.fieldId)
  }
  return validateFormat(s)
}

/**
 * The format checks that used to be a step of their own. §2.1 — Page Budget
 * replaced Detail Level; validating the retired field would block every
 * teacher forever, so the check moves with the control it guards.
 */
function validateFormat(s) {
  const fmt = s.formatOptions ?? {}
  if (!fmt.pageBudget) return invalid('Choose how long the plan should be.')
  if (!fmt.writingStyle) return invalid('Choose a writing style to continue.')
  if (!fmt.format) return invalid('Choose a lesson plan format to continue.')
  return VALID
}

/**
 * Index of the first invalid step BEFORE the review step, or -1 when
 * Setup and Topic are both valid.
 */
export function firstInvalidStep(s) {
  for (let i = 0; i < REVIEW_STEP; i++) {
    if (!validateStep(i, s).valid) return i
  }
  return -1
}

/**
 * The furthest step the teacher may navigate to: one past the last
 * consecutive valid step (so the step being worked on is always reachable,
 * and Check unlocks once Setup and Topic both pass).
 */
export function maxReachableStep(s) {
  const firstBad = firstInvalidStep(s)
  return firstBad === -1 ? REVIEW_STEP : firstBad
}

/** True when every pre-review step passes — i.e. Review is unlocked. */
export function allStepsValid(s) {
  return firstInvalidStep(s) === -1
}
