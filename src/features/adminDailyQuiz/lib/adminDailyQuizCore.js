/**
 * src/features/adminDailyQuiz/lib/adminDailyQuizCore.js
 *
 * Pure copy + status logic for the Daily Quiz page. No React, no Firebase, so
 * it tests under plain node (`test:admin-daily-quiz`).
 *
 * The person reading this page is not a programmer. Everything here turns a
 * stored value into an ordinary sentence, and absence of information is its own
 * sentence: a state we could not read is never shown as a healthy one.
 */

const DAY = { timeZone: 'UTC', day: 'numeric', month: 'long' }

/** "2026-12-24" → "24 December"; with the weekday → "Thursday 24 December". */
export function dayName(date, { weekday = false } = {}) {
  const at = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(at.getTime())) return String(date || '')
  return at.toLocaleDateString('en-GB', weekday ? { ...DAY, weekday: 'long' } : DAY).replace(',', '')
}

/** When something happened, on the Lusaka clock: "24 Dec 09:10". */
export function timeOf(iso) {
  const at = new Date(iso || '')
  if (Number.isNaN(at.getTime())) return ''
  return at.toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).replace(',', '')
}

/**
 * The status chip for one grade's day.
 *
 * `thin` is not a failure of the RUN: the questions ran short, which only new
 * questions can fix. And a day that does not exist yet is "Not made yet", never
 * "missing", because before midnight that is simply true.
 */
export function runStatusChip(row) {
  if (!row || !row.exists) return { key: 'queued', label: 'Not made yet', tone: 'plain' }
  if (row.status === 'thin') return { key: 'thin', label: 'Not enough questions', tone: 'bad' }
  if (row.createdBy === 'selfheal') return { key: 'selfheal', label: 'Made when a learner opened it', tone: 'info' }
  if (row.createdBy === 'monitor') return { key: 'monitor', label: 'Made by the hourly check', tone: 'info' }
  if (row.createdBy === 'admin') return { key: 'admin', label: 'Made by an admin', tone: 'warn' }
  return { key: 'ok', label: 'Made automatically', tone: 'ok' }
}

/** "3 learners have played", and nothing at all when the count was not read. */
export function playedLine(played) {
  if (played == null || !Number.isFinite(Number(played))) return ''
  if (Number(played) === 0) return 'Nobody has played yet.'
  return Number(played) === 1 ? '1 learner has played.' : `${played} learners have played.`
}

/**
 * What an admin can do about a wrong question, in words. Questions cannot be
 * swapped on this page, so it must never say they can.
 */
export function describeFixing(day) {
  return day === 'tomorrow'
    ? 'You cannot swap a question here. If one is wrong, remove it: learners still see it, but it is not marked and everyone gets its 10 points.'
    : 'You cannot change a question once the day has started. If one is wrong, remove it: everyone who plays gets its 10 points.'
}

/** The question asked before a question is removed. */
export function removeConfirmCopy({ day = 'today', grade = '', text = '' } = {}) {
  const who = day === 'tomorrow'
    ? 'It will not be marked, and every learner who plays gets its 10 points.'
    : 'Every learner who played gets its 10 points, and so does everyone who plays later today.'
  return {
    title: `Remove this question from ${day === 'tomorrow' ? 'tomorrow’s' : 'today’s'} Grade ${grade} quiz?`,
    question: text,
    body: `${who} This cannot be undone.`,
  }
}

/** What happened after a question was removed. */
export function removedNotice({ recredited = 0, failed = 0 } = {}) {
  const got = recredited === 1 ? '1 learner got the 10 points.' : `${recredited} learners got the 10 points.`
  if (failed) {
    return {
      ok: false,
      text: `The question is removed. ${got} ${failed} did not get them yet: press “Give the points again”.`,
    }
  }
  return { ok: true, text: recredited ? `The question is removed. ${got}` : 'The question is removed.' }
}

/**
 * What pressing "Make the quiz" did, in words. A failed grade is named first:
 * `ok: false` comes back inside a call that itself succeeded.
 */
export function buildNotice(results, day = 'tomorrow') {
  const quiz = day === 'tomorrow' ? 'Tomorrow’s quiz' : 'Today’s quiz'
  const rows = Array.isArray(results) ? results : []
  const grades = (list) => list.map((r) => `Grade ${r.grade}`).join(', ')
  const failed = rows.filter((r) => !r.ok)
  if (failed.length) return { ok: false, text: `${quiz} could not be made for ${grades(failed)}. Try again.` }
  const thin = rows.filter((r) => r.status === 'thin')
  if (thin.length) {
    return { ok: false, text: `There are not enough questions for ${quiz[0].toLowerCase()}${quiz.slice(1)}: ${grades(thin)}. Learners will get a practice set.` }
  }
  if (rows.some((r) => r.created)) return { ok: true, text: `${quiz} is made. Check the questions below.` }
  return { ok: true, text: `${quiz} was already made.` }
}

const RULE_WORDS = {
  difficulty: 'the mix of easy, middle and hard questions',
  subject: 'the spread over subjects',
  freshness: 'no question twice in 30 days',
}

/**
 * Which picking rules could not be kept. "Every rule was kept" is stated rather
 * than left blank: a blank line reads as missing data.
 */
export function formatRelaxed(rulesRelaxed) {
  const rules = Array.isArray(rulesRelaxed) ? rulesRelaxed : []
  if (rules.length === 0) return 'Every picking rule was kept.'
  const listed = rules.map((r) => RULE_WORDS[r] || r)
  const tail = listed.length === 1
    ? listed[0]
    : `${listed.slice(0, -1).join(', ')} and ${listed[listed.length - 1]}`
  return `There were not enough questions to keep every rule. Not kept: ${tail}.`
}

/** The steps of the pick, in the order the server sends them. */
const STEP_WORDS = {
  approved: 'Questions we can use',
  fresh: 'Not used in the last 30 days',
  slots: 'Spread over the subjects',
  mix: 'Easy, middle and hard',
  picked: 'Picked',
}
export const stepLabel = (step) => STEP_WORDS[step?.key] || step?.label || ''

/** How long the questions last, or that we could not count them. */
export function runwayLine(row) {
  if (row?.eligible == null) return 'We could not count the questions just now.'
  const days = Number(row.runwayDays) || 0
  return `${row.eligible} questions ready, enough for about ${days} ${days === 1 ? 'day' : 'days'}.`
}

/** One line of the history, as a sentence. */
export function eventSentence(event) {
  const e = event || {}
  const quiz = `${e.grade ? `Grade ${e.grade} quiz` : 'quiz'}${e.date ? ` for ${dayName(e.date)}` : ''}`
  const start = `${quiz[0].toUpperCase()}${quiz.slice(1)}`
  switch (e.type) {
    case 'cron_write':
    case 'selfheal_write': {
      const how = {
        admin: 'made by an admin',
        monitor: 'made by the hourly check',
        selfheal: 'made when the first learner opened it',
      }[e.type === 'cron_write' ? 'cron' : e.createdBy] || 'made automatically'
      return `${start} was ${how}.${e.status === 'thin' ? ' There were not enough questions.' : ''}`
    }
    case 'build_failed':
      return `${start} could not be made.`
    case 'runway_alert':
      return `Grade ${e.grade}: questions are running low (${e.runwayDays ?? 0} days left). The team was emailed.`
    case 'admin_run':
      return `An admin pressed the button to make the quiz${e.date ? ` for ${dayName(e.date)}` : ''}.`
    case 'admin_swap':
      return `An admin changed a question in the ${quiz}.`
    case 'admin_void': {
      const n = Number(e.recredited) || 0
      return `An admin removed a question from the ${quiz}.${n ? ` ${n} ${n === 1 ? 'learner' : 'learners'} got the points.` : ''}`
    }
    default:
      return `${start}: ${String(e.type || 'something was recorded').replace(/_/g, ' ')}.`
  }
}

/**
 * How many approved bank questions the day's pool left out because the daily
 * runner cannot draw them. `bankSkipped` is `{reason: count}` from the server;
 * anything else counts as none.
 */
export function skippedBankCount(bankSkipped) {
  if (!bankSkipped || typeof bankSkipped !== 'object') return 0
  return Object.values(bankSkipped).reduce((sum, n) => sum + (Number(n) > 0 ? Number(n) : 0), 0)
}

/** The skip reasons in plain words, biggest first: "12 point to a figure, 3 have a picture". */
export function formatSkipped(bankSkipped) {
  if (!bankSkipped || typeof bankSkipped !== 'object') return ''
  const words = {
    figure_reference: 'point to a figure, diagram or map',
    image: 'have a picture',
    option_media: 'have picture options',
    table: 'have a table',
    passage: 'belong to a passage',
    stimulus: 'need shared text',
    sub_parts: 'have sub-parts',
    tick_page: 'are answered on a page',
    unreadable: 'could not be read',
  }
  return Object.entries(bankSkipped)
    .filter(([, n]) => Number(n) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([reason, n]) => `${n} ${words[reason] || reason}`)
    .join(', ')
}
