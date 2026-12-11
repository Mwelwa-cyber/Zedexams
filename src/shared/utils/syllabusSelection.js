/**
 * Syllabus selection — the one shape every studio reads when a teacher drills
 * Topic → Sub-topic → Competence → Learning activities.
 *
 * `getSubtopicDetail` (curriculumDataService) already returns every competence
 * under a sub-topic with its own activities and standard. This module is the
 * pure layer on top: it normalises CBC and 2013 rows to ONE list of
 * competences, resolves a pick against it, and renders it as prompt text. No
 * fetching and no React, so it runs under plain node.
 *
 * Picks are stored as TEXT, not indexes: they survive a syllabus edit that
 * reorders rows, and a stale pick (the teacher changed sub-topic, or restored
 * an old draft) matches nothing and falls back to "first competence, all
 * activities" — the behaviour studios had before there was a choice.
 */

/**
 * @typedef {{ text:string, activities:string[], standard:string }} SyllabusCompetence
 * @typedef {{
 *   topic:string, subtopic:string, curriculumMode:'cbc'|'previous',
 *   competences:SyllabusCompetence[], competence:SyllabusCompetence|null,
 *   activities:string[], standard:string, allActivities:string[],
 *   competencePicked:boolean,
 * }} SyllabusSelection
 */

/** Every competence (CBC) or specific outcome (2013) under the row, in order. */
export function competencesOf(detail) {
  if (!detail || typeof detail !== 'object') return []
  if (Array.isArray(detail.competences) && detail.competences.length > 0) {
    return detail.competences.map((c) => ({
      text: String(c.specificCompetence || '').trim(),
      activities: Array.isArray(c.learningActivities) ? c.learningActivities : [],
      standard: String(c.expectedStandard || '').trim(),
    })).filter((c) => c.text)
  }
  if (detail.specificCompetence) {
    return [{
      text: String(detail.specificCompetence).trim(),
      activities: Array.isArray(detail.learningActivities) ? detail.learningActivities : [],
      standard: String(detail.expectedStandard || '').trim(),
    }]
  }
  // 2013 syllabus: outcomes only, no activities or standards.
  if (Array.isArray(detail.specificOutcomes)) {
    return detail.specificOutcomes
      .map((o) => ({ text: String(o || '').trim(), activities: [], standard: '' }))
      .filter((c) => c.text)
  }
  return []
}

/**
 * Resolve a pick against a loaded row.
 *
 * @param {object|null} detail   from getSubtopicDetail
 * @param {{competence?:string|null, activities?:string[]|null}} [pick]
 *   `competence` = the competence text; `activities` = chosen activity texts,
 *   or null/undefined for "all of that competence's activities".
 * @returns {SyllabusSelection|null}
 */
export function resolveSelection(detail, pick = {}) {
  const competences = competencesOf(detail)
  if (!detail || competences.length === 0) return null
  const picked = competences.find((c) => c.text === pick.competence)
  const competence = picked ?? competences[0]
  const chosen = Array.isArray(pick.activities)
    ? competence.activities.filter((a) => pick.activities.includes(a))
    : competence.activities
  return {
    topic: detail.topic || '',
    subtopic: detail.subtopic || '',
    curriculumMode: Array.isArray(detail.specificOutcomes) && !detail.competences
      && !detail.specificCompetence ? 'previous' : 'cbc',
    competences,
    competence,
    activities: chosen,
    allActivities: competence.activities,
    standard: competence.standard,
    // True only when the teacher chose this competence. The first competence is
    // the default, not a choice, and must never narrow a generator.
    competencePicked: Boolean(picked),
  }
}

/** The selection as prompt-ready text; empty parts are left out. */
export function selectionToPromptText(selection) {
  if (!selection) return ''
  const lines = []
  if (selection.topic) lines.push(`Topic: ${selection.topic}`)
  if (selection.subtopic && selection.subtopic !== selection.topic) {
    lines.push(`Sub-topic: ${selection.subtopic}`)
  }
  if (selection.competence) lines.push(`Specific competence: ${selection.competence.text}`)
  if (selection.activities.length > 0) {
    lines.push('Learning activities:', ...selection.activities.map((a) => `- ${a}`))
  }
  if (selection.standard) lines.push(`Expected standard: ${selection.standard}`)
  return lines.join('\n')
}

/** Toggle one activity in an explicit pick list (null = "all" expands first). */
export function toggleActivity(current, all, activity) {
  const base = Array.isArray(current) ? current : all
  return base.includes(activity)
    ? base.filter((a) => a !== activity)
    : all.filter((a) => base.includes(a) || a === activity)
}

/**
 * What the teacher actually NARROWED, in the shape a generator sends to its
 * server. Empty means "no focus chosen" — the generator draws on the whole
 * sub-topic, exactly as it did before there was a choice.
 *
 * - `competence` is set only when the sub-topic has several and the teacher
 *   picked one (a sole competence, or the default first one, is not a choice).
 * - `activities` is set only when a strict, non-empty subset of the chosen
 *   competence's activities is ticked. All ticked, or none ticked, is no focus.
 *
 * @param {SyllabusSelection|null} selection
 * @returns {{competence:string, activities:string[]}}
 */
export function focusOf(selection) {
  if (!selection) return { competence: '', activities: [] }
  const competence = selection.competences.length > 1 && selection.competencePicked
    ? selection.competence.text
    : ''
  const narrowed = selection.activities.length > 0
    && selection.activities.length < selection.allActivities.length
  return { competence, activities: narrowed ? selection.activities : [] }
}
