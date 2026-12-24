/**
 * Mark Schedule maths + comment suggestions — the deterministic core of
 * the Mark Schedule studio. No AI, no network: totals, dense-ranked
 * positions (ties share a place, next distinct total takes the next
 * number) and teacher-voice report comments derived from the entered
 * marks.
 *
 * Kept dependency-free so scripts/test-mark-schedule.mjs can unit-test it
 * with plain node, per repo convention.
 */

/**
 * Display label for the schedule's class, e.g. "Grade 4" or "Form 1".
 *
 * New artifacts carry header.gradeLabel — the human label from the
 * standardized curriculum selector — which is preferred verbatim (it
 * already reads "Form 1" / "Reception"). Old saved schedules only have
 * the wire code in header.grade ('G4'), which historically rendered by
 * stripping a leading 'G' and prefixing "Grade"; that exact fallback is
 * kept so legacy documents render unchanged (including the 'F1' →
 * "Grade F1" quirk this label fixes going forward).
 */
export function scheduleClassLabel(header) {
  const label = String(header?.gradeLabel || '').trim()
  if (label) return label
  return `Grade ${String(header?.grade ?? '').replace(/^G/i, '')}`
}

/** The number in "Term 3", "3" or 3. The headings below print the word TERM. */
export function termNumber(term) {
  return String(term ?? '').replace(/^\s*term\b\s*/i, '').trim()
}

const saysTerm = (title) => /\bterm\s*\d/i.test(title)

/**
 * What a schedule or report card is headed. A schedule from the studio has no
 * title and is the end of term one; a class record says what it is ("Mid-term
 * test November"), so its own title is printed instead of claiming to be the
 * end of term. The term and the year are left out when there is none, and when
 * the title already gives them.
 */
export function scheduleHeading(header) {
  const h = header || {}
  const title = String(h.title || '').trim()
  const term = termNumber(h.term)
  const name = `${title}${term && !saysTerm(title) ? `${title ? ' · ' : ''}Term ${term}` : ''}`
  const kind = /mark schedule/i.test(title) ? '' : `${name ? ' ' : ''}mark schedule`
  return `${scheduleClassLabel(h)} · ${name}${kind}${yearTail(h.year, title)}`.toUpperCase()
}

/** "END OF TERM 3 PROGRESS REPORT — 2026", or the record's own title. */
export function reportCardHeading(header) {
  const h = header || {}
  const title = String(h.title || '').trim()
  const term = termNumber(h.term)
  const tail = yearTail(h.year, title)
  if (!title || h.assessmentType === 'end_of_term' || /\bend[\s-]+of[\s-]+term\b/i.test(title)) {
    return `End of term ${term ? `${term} ` : ''}progress report${yearTail(h.year, '')}`.toUpperCase()
  }
  // "Term 2 Mark Schedule" names the sheet the marks came from, not the card.
  const own = title.replace(/\bmark schedule\b/i, '').replace(/^[\s\-–—·:,]+|[\s\-–—·:,]+$/g, '')
  const withTerm = `${own}${term && !saysTerm(own) ? `${own ? ' · ' : ''}Term ${term}` : ''}`
  if (/^(term\s*\d)?$/i.test(withTerm)) return `${withTerm} progress report${tail}`.trim().toUpperCase()
  return `${withTerm}${/report$/i.test(withTerm) ? '' : ' report'}${tail}`.toUpperCase()
}

function yearTail(year, title) {
  const y = String(year ?? '').trim()
  return y && !title.includes(y) ? ` — ${y}` : ''
}

/** Is there a mark here at all? 0 is a mark; a blank is not. */
export function hasMark(value) {
  return value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))
}

/**
 * Does this learner have a mark for any of these subjects? One with none was
 * absent, or has not been marked yet: never a 0, and never in an average, a
 * pass rate or the positions. (The same rule as learnerSat in the register's
 * results analysis.)
 */
export function hasAnyMark(marks, subjects) {
  return (subjects || []).some((s) => hasMark(marks?.[s.key]))
}

/** What a printed document puts where a learner with no marks has no figure. */
export const NO_MARK = '–'

/** The line under a printed table that has a learner with no marks, or ''. */
export function noMarkNote(pupils, subjects) {
  const n = (pupils || []).filter((p) => !hasAnyMark(p.marks, subjects)).length
  return n ? `${NO_MARK} means absent or not marked (${n} learner${n === 1 ? '' : 's'}).` : ''
}

/**
 * Read what a teacher typed in a mark box.
 *
 * Returns { value, error }. A mark that cannot be right is never changed into
 * one that can: 50 typed out of 40 is far more often a slip for 30 or 40 than
 * a wish for full marks, so the box keeps what was typed and says why.
 * An empty box is no mark, which is not an error.
 */
export function readMark(raw, max) {
  const text = String(raw ?? '').trim().replace(',', '.')
  if (text === '') return { value: undefined, error: '' }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return { value: undefined, error: 'Type a number' }
  const n = Number(text)
  const top = Number(max)
  if (n < 0) return { value: undefined, error: 'The lowest is 0' }
  if (Number.isFinite(top) && n > top) return { value: undefined, error: `The highest is ${top}` }
  return { value: n, error: '' }
}

/** Sum a pupil's marks across the schedule's subjects (missing = 0). */
export function computeTotal(marks, subjects) {
  return subjects.reduce((sum, s) => sum + (Number(marks?.[s.key]) || 0), 0)
}

/**
 * Marks that are higher than their subject's maximum: what is left behind when
 * a maximum is lowered after the marks were typed. The studio points at them
 * rather than changing a mark by itself.
 */
export function marksAboveMax(pupils, subjects) {
  return pupils.flatMap((p) => subjects
    .filter((s) => Number(p.marks?.[s.key]) > Number(s.max))
    .map((s) => ({ pupilId: p.id, subjectKey: s.key, mark: Number(p.marks[s.key]), max: Number(s.max) })))
}

/** A mark as a whole percentage of its subject maximum. */
export function percentFor(mark, max) {
  const m = Number(max)
  if (!m || m <= 0) return 0
  return Math.round(((Number(mark) || 0) / m) * 100)
}

/** Whole-number average of a pupil's per-subject percentages. */
export function averagePercent(marks, subjects) {
  if (!subjects.length) return 0
  const sum = subjects.reduce((acc, s) => acc + percentFor(marks?.[s.key], s.max), 0)
  return Math.round(sum / subjects.length)
}

/**
 * Rank pupils by total (descending) with dense ranking — the convention
 * on school schedules: equal totals share a position, and the next
 * distinct total takes the next position number (104, 104 → 3, 3 then
 * 100 → 4).
 *
 * A pupil with no marks at all is not ranked: total and position are null and
 * they are listed last. Read the last place with lastPositionOf().
 *
 * Returns NEW pupil objects ({ ...pupil, total, position }) sorted by
 * position; input order and objects are untouched.
 */
export function rankPupils(pupils, subjects) {
  const withTotals = pupils.map((p) => ({
    ...p,
    total: hasAnyMark(p.marks, subjects) ? computeTotal(p.marks, subjects) : null,
  }))
  withTotals.sort((a, b) => {
    if (a.total === null || b.total === null) return (a.total === null) - (b.total === null)
    return b.total - a.total
  })
  let position = 0
  let prevTotal = null
  return withTotals.map((p) => {
    if (p.total === null) return { ...p, position: null }
    if (p.total !== prevTotal) {
      position += 1
      prevTotal = p.total
    }
    return { ...p, position }
  })
}

/** The last place given in a ranked list (0 when nobody has marks). */
export function lastPositionOf(ranked) {
  return (ranked || []).reduce((last, p) => Math.max(last, p.position || 0), 0)
}

/** The subject (object) where the pupil scored the lowest percentage. A subject with no mark is not a weak one. */
export function weakestSubject(marks, subjects) {
  let weakest = null
  let weakestPct = Infinity
  for (const s of subjects) {
    if (!hasMark(marks?.[s.key])) continue
    const p = percentFor(marks?.[s.key], s.max)
    if (p < weakestPct) { weakestPct = p; weakest = s }
  }
  return weakest
}

// Comment bank — written the way Zambian teachers write on schedules and
// report books: short, warm, direct, pupil addressed by first name.
// Several variants per band so a whole class doesn't read identically;
// picked deterministically from the pupil's name so re-renders are stable.
const FIRST = (name) => String(name || '').trim().split(/\s+/)[0] || 'this pupil'
const pick = (list, seedText) => {
  let seed = 0
  const s = String(seedText || '')
  for (let i = 0; i < s.length; i += 1) seed = (seed + s.charCodeAt(i)) % 997
  return list[seed % list.length]
}

const BAND_TEMPLATES = {
  top: [
    (n) => `Excellent results! Keep it up, ${n}.`,
    (n) => `Excellent work, ${n}. Well done — maintain the standard.`,
  ],
  upper: [
    (n) => `Very good work. Aim for number one next term, ${n}.`,
    (n) => `Very good performance. Keep working hard, ${n}.`,
  ],
  middle: [
    (n, subj) => subj
      ? `Good work, but put more effort in ${subj}, ${n}.`
      : `Good work, ${n}. Keep it up.`,
    (n, subj) => subj
      ? `Good effort. With more practice in ${subj} you will do even better.`
      : `Good effort, ${n}. Aim higher next term.`,
  ],
  lower: [
    (n, subj) => subj
      ? `A fair result. Pull up your socks in ${subj}, ${n}.`
      : `A fair result. Pull up your socks, ${n}.`,
    (n, subj) => subj
      ? `Fair work. More effort is needed in ${subj}.`
      : `Fair work, ${n}. More effort is needed next term.`,
  ],
  bottom: [
    (n) => `Work extra hard next term, ${n}. Please see me for remedial lessons.`,
    (n) => `Below average. Do not give up, ${n} — keep practising every day.`,
  ],
}

/** Which comment band a position falls in, given the number of distinct positions. */
export function bandFor(position, lastPosition) {
  if (position === 1) return 'top'
  if (!lastPosition) return 'middle'
  if (lastPosition <= 3) return position === lastPosition ? 'bottom' : 'upper'
  const fraction = (position - 1) / (lastPosition - 1)
  if (fraction <= 0.25) return 'upper'
  if (fraction <= 0.55) return 'middle'
  if (fraction <= 0.85) return 'lower'
  return 'bottom'
}

/**
 * Teacher-voice comment for a ranked pupil. Deterministic for a given
 * name + position so the schedule doesn't reshuffle wording on every
 * keystroke. A pupil with no marks gets none: there is nothing to say yet.
 */
export function suggestComment(pupil, subjects, lastPosition) {
  if (!hasAnyMark(pupil.marks, subjects)) return ''
  const band = bandFor(pupil.position, lastPosition)
  const name = FIRST(pupil.name)
  const weakest = (band === 'middle' || band === 'lower') ? weakestSubject(pupil.marks, subjects) : null
  const subjectLabel = weakest ? titleCase(weakest.label) : null
  const template = pick(BAND_TEMPLATES[band], `${pupil.name}|${pupil.position}`)
  return template(name, subjectLabel)
}

/**
 * The comment to print for a pupil. Schedules saved before pupils with no
 * marks were left out of the ranking hold a comment we wrote for them ("Below
 * average…"); that one is not printed, and the teacher's own words always are.
 */
export function commentToPrint(pupil, subjects) {
  const comment = pupil?.comment || ''
  if (!comment || hasAnyMark(pupil.marks, subjects)) return comment
  const ours = Object.values(BAND_TEMPLATES).flat().map((template) => template(FIRST(pupil.name), null))
  return ours.includes(comment) ? '' : comment
}

function titleCase(label) {
  const s = String(label || '').trim()
  // Schedule headers are CAPS (MATHS, SOCIAL STUDIES) — comments read as
  // prose, so bring them down to title case but keep short acronyms.
  if (s.length <= 5 && s === s.toUpperCase() && s.includes('.')) return s // e.g. C.T.S
  return s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}

/**
 * One call for the studio: pupils in, fully ranked rows out — total,
 * position and a suggested comment on every pupil (existing non-empty
 * pupil.comment values are kept; they're the teacher's own words).
 */
export function buildSchedule(pupils, subjects) {
  const ranked = rankPupils(pupils, subjects)
  const lastPosition = lastPositionOf(ranked)
  return ranked.map((p) => ({
    ...p,
    comment: p.comment?.trim() ? p.comment : suggestComment(p, subjects, lastPosition),
  }))
}

/**
 * Per-pupil report cards from a completed schedule artifact (the
 * destination the schedule's comments were always headed for — the
 * comments sheet exists because cards, not the A4 schedule, carry
 * them home). One card per pupil: every subject's mark, out-of and
 * percentage, the total, average % and class position, plus the class
 * teacher's comment. Pure data — reportCardsToDocx.js does the layout.
 *
 * `hasMarks` false = absent or not marked: position, total and average are
 * null. `classSize` counts the pupils who have marks, the ones a position is
 * "out of".
 */
export function buildReportCards(schedule) {
  const subjects = schedule?.subjects || []
  const pupils = schedule?.pupils || []
  const classSize = pupils.filter((p) => hasAnyMark(p.marks, subjects)).length
  const maxTotal = subjects.reduce((sum, s) => sum + (Number(s.max) || 0), 0)
  return pupils.map((p) => {
    const hasMarks = hasAnyMark(p.marks, subjects)
    return {
      sn: p.sn,
      name: p.name || '',
      hasMarks,
      position: hasMarks ? p.position : null,
      classSize,
      rows: subjects.map((s) => {
        const mark = p.marks?.[s.key]
        return {
          subject: s.label,
          mark: mark == null || mark === '' ? '' : Number(mark),
          max: Number(s.max) || 0,
          percent: percentFor(mark, s.max),
        }
      }),
      total: hasMarks ? p.total : null,
      maxTotal,
      averagePercent: hasMarks ? averagePercent(p.marks, subjects) : null,
      comment: commentToPrint(p, subjects),
    }
  })
}
