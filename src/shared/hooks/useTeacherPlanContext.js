import { useEffect, useState } from 'react'
import { listMyGenerations } from '../../utils/teacherLibraryService'
import { getCurrentForecastWeek } from '../../utils/moeCalendar'
import { getSubjectsForGrade, getTopicsForSubject } from '../utils/curriculumDataService.js'
import { cleanSubjectName } from '../utils/subjectName.js'
import {
  mapForecastGrade,
  matchSubjectKey,
  matchTopicLabel,
  matchSubtopicLabel,
  pickForecastDay,
  forecastDayDate,
} from '../utils/teacherPlanContext.js'
import { forecastForWeek, namedForecastDays, schemeRow, schemesForTerm } from '../utils/planWeekSource.js'

/** The studio's grade from a stored code: '7' and 'ECE_N' as well as 'Grade 5' and 'F1'. */
function gradeOf(raw) {
  const ece = String(raw ?? '').trim().match(/^ece[_\s-]?([nr])$/i)
  if (ece) return ece[1].toLowerCase() === 'n' ? 'Nursery' : 'Reception'
  const digits = String(raw ?? '').trim().match(/^g?\s*(\d{1,2})$/i)
  return mapForecastGrade(raw) || (digits ? `Grade ${digits[1]}` : '')
}

/**
 * useTeacherPlanContext — what the teacher's own saved plans say about THIS
 * school week (or, in the holidays, week 1 of the next term), as Lesson Plan
 * Studio field values.
 *
 *   - `suggestion` comes from the Weekly Forecast written for that week. When
 *     there is none, from that week's row of the newest Scheme of Work for the
 *     term (`source: 'scheme'`). A document for another week or term is never
 *     used.
 *   - `schemes` is every scheme for the term, so the studio can offer the next
 *     row of the one that matches the class and subject on the form.
 *   - `week` is the calendar week both are read against.
 *
 * Every value is matched against the SAME syllabus data the studio's dropdowns
 * use and only returned when it is a real option, so the caller can fill it in
 * without the form clearing it again.
 *
 * Fail-closed: any error (nothing saved, offline) gives no suggestion and the
 * studio opens empty.
 *
 * @param {string|null} uid
 * @returns {{ loading: boolean, week: object|null, schemes: object[], suggestion: null | {
 *   source: 'forecast'|'scheme', curriculumMode: string,
 *   grade: string, subject: string, subjectLabel: string,
 *   topic: string, subtopic: string, date: string, weekNumber: number|null,
 * } }}
 */
export function useTeacherPlanContext(uid) {
  const [state, setState] = useState(EMPTY)

  useEffect(() => {
    if (!uid) {
      setState(EMPTY)
      return undefined
    }

    let cancelled = false
    setState({ ...EMPTY, loading: true })

    ;(async () => {
      let week = null
      let schemes = []
      try {
        week = getCurrentForecastWeek()
        if (week) {
          const [forecasts, schemeRows] = await Promise.all([
            listMyGenerations({ uid, tool: 'weekly_forecast', max: 20 }),
            listMyGenerations({ uid, tool: 'scheme_of_work', max: 20 }),
          ])
          schemes = schemesForTerm(schemeRows, week)
          const suggestion = await fromForecast(forecastForWeek(forecasts, week), week)
            || await fromScheme(schemes[0], week)
          if (!cancelled) setState({ loading: false, week, schemes, suggestion })
          return
        }
      } catch {
        // No suggestion is the honest answer when we cannot read the plans.
      }
      if (!cancelled) setState({ loading: false, week, schemes, suggestion: null })
    })()

    return () => {
      cancelled = true
    }
  }, [uid])

  return state
}

const EMPTY = { loading: false, week: null, schemes: [], suggestion: null }

async function fromForecast(forecast, week) {
  if (!forecast) return null
  const header = forecast.output.header || {}
  const days = namedForecastDays(forecast.output.days)
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' })
  const day = pickForecastDay(days, todayName)
  return resolveSuggestion({
    source: 'forecast',
    curriculumMode: 'cbc',
    grade: header.grade,
    subject: header.subject,
    topic: day?.topic,
    subtopic: day?.subtopic,
    date: day ? forecastDayDate(week.beginning, day.day) : week.beginning,
    weekNumber: week.weekNumber,
  })
}

async function fromScheme(scheme, week) {
  if (!scheme) return null
  const row = schemeRow(scheme, week.weekNumber)
  return resolveSuggestion({
    source: 'scheme',
    curriculumMode: scheme.curriculumMode,
    grade: scheme.grade,
    subject: scheme.subject,
    topic: row?.topic,
    subtopic: row?.subtopic,
    // A scheme names the week, not the day. In the holidays that is still the
    // week to plan for; in term the date already on the form is better.
    date: week.inTerm ? '' : week.beginning,
    weekNumber: row ? week.weekNumber : null,
  })
}

/** Match the words of a saved plan to real syllabus options, or null. */
async function resolveSuggestion(raw) {
  const grade = gradeOf(raw.grade)
  if (!grade) return null
  // Only when this grade has subjects in the studio (CBC ships none for some
  // grades): the form would clear the grade anyway.
  const subjectKeys = await getSubjectsForGrade(grade, raw.curriculumMode).catch(() => [])
  if (!Array.isArray(subjectKeys) || subjectKeys.length === 0) return null
  const subject = matchSubjectKey(raw.subject, subjectKeys, cleanSubjectName)
  let topic = ''
  let subtopic = ''
  if (subject && raw.topic) {
    const topics = await getTopicsForSubject(subject, grade, raw.curriculumMode).catch(() => [])
    const topicHit = matchTopicLabel(raw.topic, topics)
    if (topicHit) {
      topic = topicHit.label
      subtopic = matchSubtopicLabel(raw.subtopic, topicHit.subtopics)
    }
  }
  return {
    source: raw.source,
    curriculumMode: raw.curriculumMode,
    grade,
    subject,
    subjectLabel: subject ? cleanSubjectName(subject) : (raw.subject || ''),
    topic,
    subtopic,
    date: raw.date || '',
    weekNumber: raw.weekNumber,
  }
}
