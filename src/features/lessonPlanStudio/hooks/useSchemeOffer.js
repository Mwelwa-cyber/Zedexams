import { useEffect, useMemo, useState } from 'react'
import { getTopicsForSubject } from '../../../shared/utils/curriculumDataService.js'
import { cleanSubjectName } from '../../../shared/utils/subjectName.js'
import { hasPlanFor, schemeForClass, schemeOffer } from '../lib/nextLesson.js'

/**
 * The next lesson of the teacher's own scheme for the class and subject on the
 * form: this week's, or the first after it that has no plan. Null when there is
 * no scheme for them this term, or while the saved lessons are still loading.
 */
export function useSchemeOffer({ schemes, week, plans, loading, grade, subject, curriculumMode }) {
  const scheme = useMemo(
    () => schemeForClass(schemes, { grade, subject, curriculumMode, labelOf: cleanSubjectName }),
    [schemes, grade, subject, curriculumMode],
  )
  const key = scheme ? `${curriculumMode}|${grade}|${subject}` : ''
  const [loaded, setLoaded] = useState({ key: '', topics: [] })
  useEffect(() => {
    if (!key) return undefined
    let cancelled = false
    getTopicsForSubject(subject, grade, curriculumMode || 'cbc')
      .then((topics) => { if (!cancelled) setLoaded({ key, topics }) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [key, subject, grade, curriculumMode])

  return useMemo(() => {
    if (!key || loading || loaded.key !== key) return null
    return schemeOffer({
      scheme,
      weekNumber: week?.weekNumber,
      topics: loaded.topics,
      isPlanned: (row) => hasPlanFor(plans, { curriculumMode, grade, subject, ...row }),
    })
  }, [key, loading, loaded, scheme, week, plans, curriculumMode, grade, subject])
}
