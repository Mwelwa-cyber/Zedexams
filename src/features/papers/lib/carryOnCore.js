/**
 * The Papers list's "Carry on" card (2026-12-20) — the pure half.
 *
 * It used to show the last paper OPENED on this device, finished or not, with
 * its quiz on or off, and it opened the PDF. It now shows only a run the
 * learner can actually continue:
 *
 *   - an exam attempt still under way (its clock has not run out), or
 *   - a practice run with answers in it and questions still to go,
 *
 * on a paper whose quiz is ready. It opens the PAPER first (owner,
 * 2026-12-20: Carry on should open the paper, like Open), with `?carryOn=`
 * naming the run's mode, so the paper's quiz card offers "Carry on quiz" in
 * that mode; there Start picks the run up at the first question not yet
 * answered. With nothing to continue there is no card — never a guess.
 *
 * Reads the same three lists the list's pills come from
 * (`listMyPaperRecord`: finished attempts, live attempts, practice cursors).
 *
 * Pure: no React, no Firebase. `test:papers-rows` runs it under node.
 */
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'
import { resolveFreeSet } from '../../../services/entitlements/freeSet.js'
import { quizPath, viewPath } from './paperNav.js'

export const RUN_MODE = Object.freeze({ EXAM: 'exam', PRACTICE: 'practice' })

/** Milliseconds from a Firestore Timestamp, a Date, a number, or null. */
export function toMillis(value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value?.toMillis === 'function') {
    const n = value.toMillis()
    return Number.isFinite(n) ? n : null
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null
  if (Number.isFinite(Number(value?.seconds))) return Number(value.seconds) * 1000
  return null
}

function countOf(map) {
  return map && typeof map === 'object' ? Object.keys(map).length : 0
}

/** The quiz route in a run's mode, so the cover opens on the right card. */
export function carryOnHref(paperId, mode) {
  const m = mode === RUN_MODE.PRACTICE ? RUN_MODE.PRACTICE : RUN_MODE.EXAM
  return `${quizPath(paperId)}?mode=${m}`
}

function runMode(mode) {
  return mode === RUN_MODE.PRACTICE ? RUN_MODE.PRACTICE : RUN_MODE.EXAM
}

/**
 * Where a Carry on button goes: the paper's own page, carrying the run's mode
 * so its quiz card can lead back into the run (`carryOnModeFromSearch`).
 */
export function carryOnPaperHref(paper, mode) {
  return `${viewPath(paper)}?carryOn=${runMode(mode)}`
}

/**
 * The run a paper page was opened to carry on, from its `?carryOn=` query:
 * 'exam', 'practice', or null when the page was opened any other way.
 */
export function carryOnModeFromSearch(search) {
  try {
    const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || ''))
    const v = params.get('carryOn')
    return v === RUN_MODE.PRACTICE || v === RUN_MODE.EXAM ? v : null
  } catch {
    return null
  }
}

/**
 * The mode a quiz cover opens on, from its `?mode=` query. Exam unless the
 * link asks for practice — the cover's own default.
 */
export function modeFromSearch(search) {
  try {
    const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || ''))
    return params.get('mode') === RUN_MODE.PRACTICE ? RUN_MODE.PRACTICE : RUN_MODE.EXAM
  } catch {
    return RUN_MODE.EXAM
  }
}

/**
 * How many questions a practice run on this paper has for this learner: the
 * whole paper with premium, its free questions without. `total` is the run's
 * own count when it states one; else the paper's. Null when neither is known
 * and nothing bounds the run.
 */
export function practiceLength(paper, { unlocked = false, total = null } = {}) {
  const count = Math.max(0, Math.floor(Number(total) || Number(paper?.questionCount) || 0))
  if (unlocked) return count || null
  return resolveFreeSet(paper, count).toQuestion
}

/** Newest first; on a tie a running exam clock wins, because it is the one that cannot wait. */
function newestFirst(x, y) {
  return (y.at - x.at) || (x.mode === y.mode ? 0 : x.mode === RUN_MODE.EXAM ? -1 : 1)
}

/**
 * Every run the learner can carry on, at most one per paper (the newest),
 * as a Map keyed by paper id. The Papers list puts a Carry on button on each
 * of these papers' rows (2026-12-20, Look A and Look B); nothing else gets one.
 *
 * @param {{submitted?:Array, live?:Array, practice?:Array}} record
 * @param {Array} papers the list's papers (only quiz-ready ones qualify)
 * @param {{unlocked?: boolean}} [who] `unlocked` when the learner has premium;
 *   without it practice ends with the free questions, so a run that answered
 *   them all has nothing left to carry on
 * @returns {Map<string, {paper, mode, question, answered, total, href, quizHref, at}>}
 *   `href` opens the paper page (where the learner carries on); `quizHref`
 *   is the quiz in the run's mode.
 */
export function carryOnRuns(record, papers, nowMs = Date.now(), { unlocked = false } = {}) {
  const byId = new Map((Array.isArray(papers) ? papers : []).filter((p) => p?.id).map((p) => [p.id, p]))
  const ready = (id) => {
    const paper = byId.get(id)
    return paper && paperQuizIsAttached(paper) ? paper : null
  }

  const submitted = Array.isArray(record?.submitted) ? record.submitted : []
  const live = Array.isArray(record?.live) ? record.live : []
  const practice = Array.isArray(record?.practice) ? record.practice : []

  // When each paper was last finished, and which papers have a run under way.
  const finishedAt = new Map()
  for (const a of submitted) {
    const at = toMillis(a?.submittedAtMs) ?? toMillis(a?.submittedAt) ?? toMillis(a?.startedAtMs) ?? 0
    if (a?.paperId && at >= (finishedAt.get(a.paperId) ?? -1)) finishedAt.set(a.paperId, at)
  }

  const candidates = []
  const livePapers = new Set()
  for (const a of live) {
    const paper = ready(a?.paperId)
    if (!paper || (a?.status && a.status !== 'in_progress')) continue
    const mode = a?.mode === RUN_MODE.PRACTICE ? RUN_MODE.PRACTICE : RUN_MODE.EXAM
    const answered = countOf(a?.answers)
    const total = Number(a?.score?.total) > 0 ? Math.floor(Number(a.score.total)) : null
    if (mode === RUN_MODE.EXAM) {
      // An exam whose clock ran out is over; one with every answer given can
      // still be handed in, so it stays.
      const expires = Number(a?.expiresAtMs)
      if (Number.isFinite(expires) && expires <= nowMs) continue
    } else {
      const end = practiceLength(paper, { unlocked, total })
      if (answered === 0 || (end != null && answered >= end)) continue
    }
    livePapers.add(paper.id)
    const at = toMillis(a?.updatedAt) ?? toMillis(a?.startedAtMs) ?? 0
    const question = total != null ? Math.min(answered + 1, total) : answered + 1
    candidates.push({ paper, mode, question, answered, total, at })
  }

  for (const p of practice) {
    // The learner reached the end of this run: the server has closed it.
    if (p?.finished === true) continue
    const paper = ready(p?.paperId)
    if (!paper || livePapers.has(paper.id)) continue
    const answered = countOf(p?.answered)
    if (answered === 0) continue
    // Every question this learner has is answered: nothing left to carry on.
    const end = practiceLength(paper, { unlocked })
    if (end != null && answered >= end) continue
    const at = toMillis(p?.updatedAt)
    // Finished since: nothing to carry on. A cursor with no time of its own is
    // trusted only when the paper was never finished.
    const done = finishedAt.get(paper.id)
    if (done != null && (at == null || done >= at)) continue
    const cursor = Number(p?.lastQuestionN)
    const question = Number.isFinite(cursor) && cursor > 0 ? Math.floor(cursor) : answered + 1
    candidates.push({ paper, mode: RUN_MODE.PRACTICE, question, answered, total: null, at: at ?? 0 })
  }

  candidates.sort(newestFirst)
  const runs = new Map()
  for (const c of candidates) {
    if (!runs.has(c.paper.id)) {
      runs.set(c.paper.id, { ...c, href: carryOnPaperHref(c.paper, c.mode), quizHref: carryOnHref(c.paper.id, c.mode) })
    }
  }
  return runs
}

/**
 * The run to carry on with, or null: the newest of `carryOnRuns`.
 *
 * @param {{submitted?:Array, live?:Array, practice?:Array}} record
 * @param {Array} papers the list's papers (only quiz-ready ones qualify)
 * @param {{unlocked?: boolean}} [who] as for `carryOnRuns`
 * @returns {null | {paper, mode, question, answered, total, href, quizHref, at}}
 */
export function carryOnRun(record, papers, nowMs = Date.now(), who = {}) {
  const runs = [...carryOnRuns(record, papers, nowMs, who).values()]
  if (runs.length === 0) return null
  runs.sort(newestFirst)
  return runs[0]
}

/**
 * "5 of 50 answered", for an exam. An exam lets a learner answer in any order,
 * so the number answered is known and "question 6" would be a guess.
 */
export function answeredText(run, total = run?.total) {
  const answered = Math.max(0, Math.floor(Number(run?.answered) || 0))
  return total ? `${Math.min(answered, total)} of ${total} answered` : `${answered} answered`
}

/** "Exam · 11 of 50 answered", "Practice · question 4". */
export function carryOnLine(run) {
  if (!run) return ''
  if (run.mode !== RUN_MODE.PRACTICE) return `Exam · ${answeredText(run)}`
  const of = run.total ? ` of ${run.total}` : ''
  return `Practice · question ${run.question}${of}`
}
