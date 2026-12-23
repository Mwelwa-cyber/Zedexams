/**
 * What a lesson plan is ABOUT: pure rules for reading it off the form, or off a
 * saved plan. No React, no I/O (tested by lessonScope.test.js).
 */

/**
 * The planning mode that actually applies. A lesson series is a CBC control:
 * the Previous curriculum hides it, so a series chosen earlier must not go on
 * shaping the plan out of sight.
 */
export function planningModeFor(curriculumMode, lessonSeries) {
  if (curriculumMode === 'previous') return 'single'
  return lessonSeries?.planningMode ?? 'single'
}

/**
 * The selected outcomes that belong to the subtopic on the form. An older draft
 * can carry outcomes from another subtopic; they are not listed on screen, so
 * the teacher could neither see nor untick them. While the row is still loading
 * there is nothing to check against and the selection stands.
 */
export function outcomesForRow(selectedOutcomes, subtopicRow) {
  const selected = Array.isArray(selectedOutcomes) ? selectedOutcomes : []
  const offered = subtopicRow?.specificOutcomes
  if (!Array.isArray(offered) || offered.length === 0) return selected
  return selected.filter((o) => offered.includes(o))
}

/** Where the plan being generated from this form belongs. */
export function scopeFromForm({ curriculumMode, lessonDetails, topicData }, term = null) {
  return {
    curriculumMode: curriculumMode || 'cbc',
    grade: lessonDetails?.grade || '',
    subject: lessonDetails?.subject || '',
    topic: topicData?.topic || '',
    subtopic: topicData?.subtopic || '',
    term: term == null || term === '' ? null : String(term),
  }
}

/**
 * Where a SAVED plan belongs. `inputs` holds the raw syllabus keys the plan was
 * made from; an older copy without them falls back to its printed details, then
 * to its library folder.
 */
export function scopeFromGeneration(gen) {
  const inputs = gen?.inputs || {}
  const meta = gen?.meta || {}
  const library = gen?.library || {}
  const term = inputs.term ?? meta.planned?.termNumber ?? library.term ?? null
  return {
    curriculumMode: library.syllabus === 'OBC' ? 'previous' : 'cbc',
    grade: inputs.grade || meta.grade || library.gradeForm || '',
    subject: inputs.subject || meta.subject || library.subject || '',
    topic: inputs.topic || meta.topic || '',
    subtopic: inputs.subtopic || meta.subtopic || '',
    term: term == null || term === '' ? null : String(term),
  }
}
