/**
 * The Papers list's rows (2026-12-20) — the pure half: what a paper row is
 * called, the time it shows, the line under it, and whether a subject row
 * opens its one paper directly.
 *
 * Beside `papersListCore.js` rather than in it, so the label rules there
 * (`paperStatus`, `summarizeMyPapers`) stay in one place for the PR that owns
 * them.
 *
 *   - A row is named by where it comes from and when: "ECZ 2018",
 *     "ECZ 2018 · Paper 2", "PRISCA mock 2026" — never a bare "Paper".
 *   - The time is the paper's own, from the shared resolver the quiz cover and
 *     the exam clock use (functions/shared/paperQuiz/examSpec.js), so the list
 *     and the paper page cannot disagree. A time the paper does not state
 *     itself says "about".
 *
 * Pure: no React, no Firebase. `test:papers-rows` runs it under node.
 */
import { paperSourceLabel, paperNumberLabel, normalizeSourceId } from '../../../config/paperSources.js'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'
import { EXAM_SPEC_SOURCE, resolveExamSpec } from '../../../utils/paperExamSpec.js'

/** What the line says for a paper whose quiz is not ready. Said once per row. */
export const READ_ONLY_LINE = 'Read only, quiz coming soon'

/**
 * The paper's time for the list: `{ minutes, exact }`, or null.
 *
 * The rungs that describe THIS paper (recorded, printed) are exact; the ECZ
 * length for the subject is a fair "about". The 90-minute default is not a
 * fact about anything, so the list shows no time rather than print it.
 */
export function paperMinutes(paper) {
  const spec = resolveExamSpec({ paper, questionCount: paper?.questionCount })
  if (spec.durationSource === EXAM_SPEC_SOURCE.DEFAULT) return null
  const minutes = Math.round(Number(spec.durationMinutes))
  if (!Number.isFinite(minutes) || minutes <= 0) return null
  return { minutes, exact: spec.exact === true }
}

/** "60 min" or "about 75 min". */
export function minutesText(time) {
  if (!time || !Number.isFinite(Number(time.minutes))) return ''
  return time.exact ? `${time.minutes} min` : `about ${time.minutes} min`
}

/** The sitting a paper names ("October"), else its year, as text. */
function whenOf(paper) {
  const session = typeof paper?.session === 'string' ? paper.session.trim() : ''
  if (session) return session.charAt(0).toUpperCase() + session.slice(1).toLowerCase()
  const y = Number(paper?.year)
  return Number.isFinite(y) && paper?.year != null ? String(y) : ''
}

/**
 * The parts of a row's name: the source ("ECZ", "PRISCA mock") and the rest
 * ("2018 · Paper 2"). "Mock paper" is left out of the rest: the source already
 * says it is a mock.
 */
export function paperRowParts(paper) {
  const source = paperSourceLabel(normalizeSourceId(paper?.source)) || 'Paper'
  const number = paperNumberLabel(paper?.paperNumber)
  const tail = [whenOf(paper), number && number !== 'Mock paper' ? number : ''].filter(Boolean).join(' · ')
  return { source, tail }
}

/** "ECZ 2018", "ECZ 2018 · Paper 2", "PRISCA mock 2026". */
export function paperRowName(paper) {
  const { source, tail } = paperRowParts(paper)
  return tail ? `${source} ${tail}` : source
}

/**
 * The line under a paper: "50 questions · 60 min", "about 75 min", or that it
 * is read only. Counts the archive does not hold are left out, not guessed.
 */
export function paperLine(paper) {
  if (!paperQuizIsAttached(paper)) return READ_ONLY_LINE
  const parts = []
  const q = Number(paper?.questionCount)
  if (Number.isFinite(q) && q > 0) parts.push(`${q} questions`)
  const time = minutesText(paperMinutes(paper))
  if (time) parts.push(time)
  return parts.length ? parts.join(' · ') : 'Quiz ready'
}

/** A subject row with exactly one paper opens it directly, with no expand step. */
export function opensDirectly(group) {
  return Array.isArray(group?.papers) && group.papers.length === 1
}

/**
 * The pill is drawn for a record ("Best 68%", "Question 12", "New"), never to
 * repeat "read only": the line under the name already says it.
 */
export function showsPill(status) {
  return Boolean(status?.text) && status.kind !== 'read'
}

/**
 * The row the list opens by itself on first paint: the newest year's first
 * subject that holds more than one paper. A one-paper row shows its paper
 * already, so opening it would show nothing new.
 */
export function firstOpenKey(groups, keyOf = (y, s) => `${y}|${s}`) {
  const first = Array.isArray(groups) ? groups[0] : null
  const hit = first?.subjects?.find((s) => !opensDirectly(s))
  return hit ? keyOf(first.year, hit.subject) : null
}

/**
 * Is this subject row open? A row the learner tapped keeps their choice,
 * whatever filter is on; otherwise a search, a subject chip or Saved opens
 * every row, and on first paint only `firstKey` is open.
 */
export function rowIsOpen({ key, open = {}, openAll = false, firstKey = null }) {
  if (Object.prototype.hasOwnProperty.call(open, key)) return open[key] === true
  if (openAll) return true
  return Object.keys(open).length === 0 && key === firstKey
}
