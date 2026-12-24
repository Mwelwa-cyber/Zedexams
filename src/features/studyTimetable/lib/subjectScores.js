/**
 * The learner's average quiz score in each subject, for "Make a week for me"
 * (weakest subject first). Read only when that button is pressed.
 */
import { SUBJECT_MAP, SUBJECTS, normalizeSubject } from '../../../config/curriculum.js'

function subjectId(value) {
  if (SUBJECT_MAP[value]) return value
  const label = normalizeSubject(value)
  return SUBJECTS.find((s) => s.label === label)?.id || null
}

/** `{ [subjectId]: average percent }` from quiz results; pure. */
export function subjectScores(results) {
  const seen = {}
  for (const r of Array.isArray(results) ? results : []) {
    const id = subjectId(r?.subject)
    const percent = Number(r?.percentage)
    if (!id || r.percentage == null || !Number.isFinite(percent)) continue
    seen[id] = seen[id] || []
    seen[id].push(percent)
  }
  return Object.fromEntries(Object.entries(seen).map(([id, list]) => [id, list.reduce((a, b) => a + b, 0) / list.length]))
}
