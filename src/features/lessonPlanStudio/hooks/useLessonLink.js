import { useEffect, useState } from 'react'
import { getSubjectsForGrade, getTopicsForSubject } from '../../../shared/utils/curriculumDataService.js'
import { cleanSubjectName } from '../../../shared/utils/subjectName.js'
import { isNonTeachingDay } from '../../../utils/calendarResolver.js'
import { getCurrentForecastWeek, getTermWeeks } from '../../../utils/moeCalendar.js'
import { dateForLink, readLessonLink, resolveLessonLink } from '../lib/lessonLinkContext.js'

/** The form must not stay empty behind a lookup that never answers. */
const LOOKUP_WAIT_MS = 8000

/**
 * useLessonLink — the lesson named in the studio's address, as form values.
 *
 * `pending` is true until the address has been matched to the syllabus (or
 * there is nothing to match). The studio's other suggestions wait for it, so a
 * teacher who pressed "Plan this lesson" gets that lesson and not the one her
 * profile would suggest.
 *
 * @param {string} search   location.search, or '' when it is not to be read
 * @param {{ todayISO: string, getCurriculumMode: () => string }} opts
 * @returns {{ pending: boolean, found: null | {
 *   curriculumMode: string, grade: string, subject: string,
 *   topic: string, subtopic: string, date: string } }}
 */
export function useLessonLink(search, { todayISO, getCurriculumMode }) {
  const [answer, setAnswer] = useState({ search: null, found: null })
  const link = readLessonLink(search)
  const pending = Boolean(link) && answer.search !== search

  useEffect(() => {
    if (!pending) return undefined
    let settled = false
    const settle = (found) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      setAnswer({ search, found })
    }
    const timer = setTimeout(() => settle(null), LOOKUP_WAIT_MS)
    const wanted = readLessonLink(search)
    const year = getCurrentForecastWeek()?.year || Number(todayISO.slice(0, 4))
    resolveLessonLink(wanted, {
      getSubjectsForGrade,
      getTopicsForSubject,
      labelOf: cleanSubjectName,
      curriculumMode: getCurriculumMode(),
    }).then((found) => settle(found && {
      ...found,
      date: dateForLink(wanted, {
        weeksOf: (term) => getTermWeeks(year, term) || [],
        isNonTeachingDay,
        todayISO,
      }),
    })).catch(() => settle(null))
    return () => {
      settled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one lookup per address; the rest is read when it starts
  }, [pending, search])

  return { pending, found: answer.search === search ? answer.found : null }
}
