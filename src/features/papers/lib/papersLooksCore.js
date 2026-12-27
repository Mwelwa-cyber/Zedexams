/**
 * The Papers list's two looks (2026-12-20) — the pure half.
 *
 * The owner looked at three mockups ("Past papers screen: three new looks")
 * and chose two of them, one per screen:
 *
 *   - On a phone, Look A, "clear list": the papers grouped by year, one row
 *     per paper ("Mathematics 2025", its source badge, "50 questions · 60
 *     min", the learner's record) with an Open, Carry on or Try again button
 *     at the end of the row.
 *   - On a computer, Look B, "paper covers": the same papers as covers, the
 *     subject's colour on top with the year written large, the record as a
 *     bar, and the same button across the foot.
 *
 * Both looks draw the same card, built here, so the phone and the computer
 * cannot disagree about a paper. The switch is the learner shell's own
 * phone/computer line, 1000px (`COMPUTER_QUERY`): below it the shell has the
 * bottom bar, from it the sidebar.
 *
 * What a card says is the real record only:
 *   - Carry on, only for a run `carryOnRuns` (./carryOnCore.js) finds the
 *     learner can actually continue, opening the paper first, where its quiz
 *     card leads back into the run (owner, 2026-12-20);
 *   - else their best finished score, with Try again;
 *   - else Practised, when they finished a practice run, with Practise again;
 *   - else Not started, with Open, which opens the paper itself (not its
 *     quiz: the quiz starts from the paper's own quiz card, so a learner
 *     sees the paper first — owner, 2026-12-20);
 *   - and a paper whose quiz is not ready says so and offers the paper to
 *     read.
 * A teacher (`papersOnly`, 2026-12-26) gets the paper alone on every card: its
 * facts and Open, with no word about a quiz, a score or a run.
 *
 * Pure: no React, no Firebase. `test:papers-looks` runs it under node.
 */
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'
import { isOfficialSource, paperNumberLabel } from '../../../config/paperSources.js'
import { READ_ONLY_LINE, minutesText, paperMinutes, paperRowParts } from './papersRowCore.js'
import { quizPath, viewPath } from './paperNav.js'
import { RUN_MODE, answeredText, carryOnHref, practiceLength } from './carryOnCore.js'
import { sourceKey, paperCount } from './papersListCore.js'

/** The learner shell's phone/computer line (sidebar from 1000px). */
export const COMPUTER_QUERY = '(min-width: 1000px)'

export const CARD_KIND = Object.freeze({
  RUN: 'run',
  BEST: 'best',
  PRACTISED: 'practised',
  NEW: 'new',
  READ: 'read',
})

function yearOf(paper) {
  const y = Number(paper?.year)
  return paper?.year != null && Number.isFinite(y) ? y : null
}

/**
 * One year's papers in list order (the subjects' curriculum order, official
 * before mock inside a subject, as `groupPapers` sorted them), each marked
 * with whether its paper number has to be shown: only when the same subject
 * and source has another paper that year ("Paper 1" beside "Paper 2"). A
 * lone "Paper 1" on every row says nothing.
 *
 * @param {{subjects?: Array<{subject, label, papers}>}} group from groupPapers
 * @returns {Array<{paper, subject, label, showNumber}>}
 */
export function yearPapers(group) {
  const out = []
  for (const s of Array.isArray(group?.subjects) ? group.subjects : []) {
    const papers = Array.isArray(s?.papers) ? s.papers : []
    const perSource = new Map()
    for (const p of papers) {
      const k = sourceKey(p)
      perSource.set(k, (perSource.get(k) || 0) + 1)
    }
    for (const p of papers) {
      out.push({ paper: p, subject: s.subject, label: s.label, showNumber: perSource.get(sourceKey(p)) > 1 })
    }
  }
  return out
}

/** A year's heading: "2025" (or "Other papers") and its "6 papers" note. */
export function yearHeading(group) {
  const count = Math.max(0, Number(group?.count) || 0)
  return {
    title: group?.year != null ? String(group.year) : 'Other papers',
    count,
    note: paperCount(count),
  }
}

/** "Mathematics 2025": the subject, and the year when the paper has one. */
export function cardTitle(subjectLabel, paper) {
  const y = yearOf(paper)
  return [subjectLabel || 'Paper', y].filter((x) => x != null && x !== '').join(' ')
}

/** The source badge's words and whether it is the official one. */
export function cardSource(paper) {
  return { text: paperRowParts(paper).source, official: isOfficialSource(paper?.source) }
}

/**
 * The line under the title: "Paper 2 · 50 questions · 60 min", "about 75
 * min", or that the paper is read only. Counts the archive does not hold are
 * left out, never guessed.
 */
export function cardDetail(paper, { showNumber = false, papersOnly = false } = {}) {
  const number = showNumber ? paperNumberLabel(paper?.paperNumber) : null
  const lead = number && number !== 'Mock paper' ? [number] : []
  if (!papersOnly && !paperQuizIsAttached(paper)) return [...lead, READ_ONLY_LINE].join(' · ')
  const parts = [...lead]
  const q = Number(paper?.questionCount)
  if (Number.isFinite(q) && q > 0) parts.push(`${q} questions`)
  const time = minutesText(paperMinutes(paper))
  if (time) parts.push(time)
  if (parts.length) return parts.join(' · ')
  return papersOnly ? 'Question paper' : 'Quiz ready'
}

/**
 * The cover picture a computer card shows in place of its coloured band: the
 * top of the paper's own front page, cut once by an admin (2026-12-20). The
 * published index carries it as `coverUrl`; a paper read directly has
 * `coverTop.url`. Only a Firebase Storage download URL is used, or ''.
 */
export function cardCoverUrl(paper) {
  const url = typeof paper?.coverUrl === 'string' ? paper.coverUrl
    : (typeof paper?.coverTop?.url === 'string' ? paper.coverTop.url : '')
  return url.startsWith('https://firebasestorage.googleapis.com/') && url.length <= 1000 ? url : ''
}

function clampPercent(n) {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

/**
 * "Practised", or "Free part practised" for a learner without premium who
 * finished only the paper's free questions: the rest is still to do. The list
 * may not hold the paper's question count (an entry built before it was
 * carried); then a run that stopped exactly where the free questions do is
 * read as the free part. Practice cannot skip a question, so `answered` is
 * how long the run was.
 */
function freePartOnly(paper, practised, unlocked) {
  if (unlocked) return false
  const total = Number(paper?.questionCount)
  const answered = Number(practised?.answered)
  const free = practiceLength(paper)
  return total > 0 ? answered < total && free < total : answered === free
}

/** How much of the paper that practice covered, for the bar; null when unknown. */
function practisedPercent(paper, practised, partOnly) {
  const total = Number(paper?.questionCount)
  const answered = Number(practised?.answered)
  if (total > 0 && answered >= 0) return Math.min(100, Math.round((answered / total) * 100))
  return partOnly ? null : 100
}

/**
 * Where the learner stands on a paper, and the one button for it.
 *
 * @param {object} paper
 * @param {object} [mine]
 * @param {number} [mine.best]  their best finished score on it, 0–100
 * @param {object} [mine.run]   their run to carry on (from carryOnRuns)
 * @param {object} [mine.practised]  a finished practice run ({answered})
 * @param {boolean} [mine.unlocked]  the learner has premium
 * @param {boolean} [mine.papersOnly]  a teacher: Open, and no record
 * @returns {{kind, text, percent, action: {label, href, primary}}}
 *   `text` is '' for a read-only paper: the detail line already says it.
 *   `percent` fills the cover's bar (Look B): the score, or how far the run is.
 *   Null when that is not known, and then no bar is drawn.
 */
export function cardState(paper, { best = null, run = null, practised = null, unlocked = false, papersOnly = false } = {}) {
  if (papersOnly) {
    return { kind: CARD_KIND.NEW, text: '', percent: null, action: { label: 'Open', href: viewPath(paper), primary: false } }
  }
  if (!paperQuizIsAttached(paper)) {
    return { kind: CARD_KIND.READ, text: '', percent: 0, action: { label: 'Read paper', href: viewPath(paper), primary: false } }
  }
  if (run && run.href) {
    const count = Number(paper?.questionCount)
    const total = Number(run.total) > 0 ? Math.floor(Number(run.total)) : (Number.isFinite(count) && count > 0 ? Math.floor(count) : null)
    const q = Math.max(1, Math.floor(Number(run.question) || 1))
    const at = total ? Math.min(q, total) : q
    const exam = run.mode === RUN_MODE.EXAM
    return {
      kind: CARD_KIND.RUN,
      text: exam ? answeredText(run, total) : (total ? `Question ${at} of ${total}` : `Question ${at}`),
      percent: total ? clampPercent(((exam ? Number(run.answered) || 0 : at - 1) / total) * 100) : 0,
      action: { label: 'Carry on', href: run.href, primary: true },
    }
  }
  const score = Number(best)
  if (best != null && Number.isFinite(score)) {
    const pct = clampPercent(score)
    return { kind: CARD_KIND.BEST, text: `Best ${pct}%`, percent: pct, action: { label: 'Try again', href: quizPath(paper.id), primary: false } }
  }
  // Practice keeps no score, so the label says only that it was done.
  if (practised) {
    const partOnly = freePartOnly(paper, practised, unlocked)
    return {
      kind: CARD_KIND.PRACTISED,
      text: partOnly ? 'Free part practised' : 'Practised',
      percent: practisedPercent(paper, practised, partOnly),
      action: { label: 'Practise again', href: carryOnHref(paper.id, RUN_MODE.PRACTICE), primary: false },
    }
  }
  // Not started: Open, which opens the paper itself. The quiz is started from
  // the paper's own quiz card (owner, 2026-12-20: Start on the list went
  // straight into the quiz; "it's supposed to open the past paper").
  return { kind: CARD_KIND.NEW, text: 'Not started', percent: 0, action: { label: 'Open', href: viewPath(paper), primary: false } }
}

/**
 * Everything one card (a phone row or a computer cover) shows.
 *
 * @param {{paper, label, showNumber}} entry from yearPapers
 * @param {{best?: object, practised?: object, runs?: Map, practising?: object, unlocked?: boolean}} mine `best` keyed by paper id,
 *   `practised` and `practising` (summarizeMyPapers), `runs` from carryOnRuns, `unlocked`
 *   when the learner has premium, `papersOnly` for a teacher
 */
export function paperCard(entry, { best = {}, practised = {}, practising = {}, runs = null, unlocked = false, papersOnly = false } = {}) {
  const paper = entry?.paper || {}
  const run = runs instanceof Map ? runs.get(paper.id) || null : null
  // Every question they have is answered but the run was never closed with "See
  // how you did": there is nothing to carry on, and it is not "Not started".
  const open = practising?.[paper.id]
  const end = open ? practiceLength(paper, { unlocked }) : null
  const allAnswered = end != null && open.answered >= end ? open : null
  const state = cardState(paper, {
    best: best?.[paper.id] ?? null, run, practised: practised?.[paper.id] ?? allAnswered, unlocked, papersOnly,
  })
  const title = cardTitle(entry?.label, paper)
  const source = cardSource(paper)
  const number = entry?.showNumber === true ? paperNumberLabel(paper?.paperNumber) : null
  return {
    id: paper.id,
    paper,
    subject: entry?.subject ?? paper.subject,
    title,
    // What the card is called to a screen reader, for its button ("Open:
    // Mathematics 2025, ECZ, Paper 2"): many rows share the word Open.
    name: [title, source.text, number && number !== 'Mock paper' ? number : ''].filter(Boolean).join(', '),
    subjectName: entry?.label || 'Paper',
    year: yearOf(paper),
    source,
    detail: cardDetail(paper, { showNumber: entry?.showNumber === true, papersOnly }),
    readHref: viewPath(paper),
    coverUrl: cardCoverUrl(paper),
    ...state,
  }
}

function two(n) {
  return String(n).padStart(2, '0')
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * "today 19:42", "yesterday 08:05", "14 Dec 19:42" — on the device's clock,
 * 24-hour. '' when the time is unknown (a run with no time of its own) or in
 * the future.
 */
export function lastOpenedText(atMs, nowMs = Date.now()) {
  const at = Number(atMs)
  const now = Number(nowMs)
  if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(now) || at > now + 60_000) return ''
  const d = new Date(at)
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}`
  const today = new Date(now)
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (sameDay(d, today)) return `today ${clock}`
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (sameDay(d, yesterday)) return `yesterday ${clock}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${clock}`
}

/** "Exam · question 3 of 50 · last opened today 19:42" for the Carry on card. */
export function carryOnSubline(runLine, atMs, nowMs = Date.now()) {
  const when = lastOpenedText(atMs, nowMs)
  return [runLine, when ? `last opened ${when}` : ''].filter(Boolean).join(' · ')
}
