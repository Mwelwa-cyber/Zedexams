import { useCallback, useMemo, useState } from 'react'
import { useSubtopicDetail } from './useSubtopicDetail.js'
import { resolveSelection, toggleActivity } from '../utils/syllabusSelection.js'

/**
 * Drill from a picked sub-topic down to one competence and its learning
 * activities. Pair with TopicSubtopicPicker (topic + sub-topic) and render with
 * SyllabusDetailPicker, or read `selection` directly.
 *
 * Changing topic/sub-topic clears the competence and activity picks.
 *
 * @returns {{ selection, loading, error, pickCompetence, toggle, selectAll, reset }}
 */
export function useSyllabusSelection({ subject, grade, topic, subtopic, curriculumMode }) {
  const key = [subject, grade, topic, subtopic, curriculumMode].join('|')
  const [state, setState] = useState({ key, competence: null, activities: null })
  const { subtopicRow, loading, error } = useSubtopicDetail(subject, grade, topic, subtopic, curriculumMode)

  const pick = state.key === key ? state : { competence: null, activities: null }
  const selection = useMemo(() => resolveSelection(subtopicRow, pick), [subtopicRow, pick.competence, pick.activities]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickCompetence = useCallback((text) => setState({ key, competence: text, activities: null }), [key])
  const toggle = useCallback((activity) => setState((s) => {
    const base = s.key === key ? s : { key, competence: null, activities: null }
    const all = selection?.allActivities || []
    return { ...base, key, activities: toggleActivity(base.activities, all, activity) }
  }), [key, selection])
  const selectAll = useCallback(() => setState((s) => ({ ...s, key, activities: null })), [key])
  const reset = useCallback(() => setState({ key, competence: null, activities: null }), [key])

  return { selection, loading, error, pickCompetence, toggle, selectAll, reset }
}
