/**
 * My attempts (/my-papers) — the pure half: turning the learner's own records
 * into one card per paper. Three kinds of record, kept apart because
 * they measure different things:
 *
 *   quiz      paperQuizAttempts that count as a result (countsForHistory):
 *             a score in percent. Best = highest percent.
 *   practice  timed practice runs (paperAttempts, status submitted): a time,
 *             no score, because that runner does not mark the paper.
 *             Best = shortest time.
 *
 *   finished  untimed quiz practice they reached the end of (practiceProgress,
 *             finished: true): how many questions, no score, because practice
 *             is never recorded. One per paper: the last run.
 *
 * The page used to list only the second kind, so the quiz cover's "Best"
 * button, which opens this page, landed on a list that never held the score
 * it had just shown.
 */
import { countsForHistory } from '../quiz/lib/attemptHistory.js'

function toMs(v) {
  if (v == null) return 0
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v?.toMillis === 'function') return v.toMillis()
  const ms = new Date(v).getTime()
  return Number.isFinite(ms) ? ms : 0
}

/** Quiz results, one group per paper, newest first. */
export function groupQuizAttempts(attempts = []) {
  const byPaper = new Map()
  for (const a of Array.isArray(attempts) ? attempts : []) {
    if (!a?.paperId || !countsForHistory(a)) continue
    const pct = Math.round(Number(a.score.percent))
    const when = toMs(a.submittedAtMs) || toMs(a.submittedAt) || toMs(a.startedAtMs)
    const g = byPaper.get(a.paperId)
    if (!g) {
      byPaper.set(a.paperId, { paperId: a.paperId, tries: 1, bestPercent: pct, lastMs: when })
    } else {
      g.tries += 1
      if (pct > g.bestPercent) g.bestPercent = pct
      if (when > g.lastMs) g.lastMs = when
    }
  }
  return [...byPaper.values()].sort((x, y) => y.lastMs - x.lastMs)
}

/** Papers whose quiz practice was finished, newest first. */
export function finishedPractice(cursors = []) {
  return (Array.isArray(cursors) ? cursors : [])
    .filter((c) => c?.paperId && c.finished === true)
    .map((c) => ({
      paperId: c.paperId,
      answered: c.answered && typeof c.answered === 'object' ? Object.keys(c.answered).length : 0,
      lastMs: toMs(c.updatedAt),
    }))
    .filter((c) => c.answered > 0)
    .sort((x, y) => y.lastMs - x.lastMs)
}

/** Timed practice runs, one group per paper, newest first. */
export function groupPracticeRuns(runs = []) {
  const byPaper = new Map()
  for (const r of Array.isArray(runs) ? runs : []) {
    if (!r?.paperId || r.status !== 'submitted') continue
    const secs = Number(r.elapsedSeconds) || 0
    const when = toMs(r.submittedAt)
    const g = byPaper.get(r.paperId)
    if (!g) {
      byPaper.set(r.paperId, {
        paperId: r.paperId,
        title: r.paperTitle || '',
        grade: r.paperGrade ?? null,
        subject: r.paperSubject ?? null,
        year: r.paperYear ?? null,
        tries: 1,
        bestSeconds: secs,
        lastMs: when,
      })
    } else {
      g.tries += 1
      if (secs > 0 && (g.bestSeconds === 0 || secs < g.bestSeconds)) g.bestSeconds = secs
      if (when > g.lastMs) {
        g.lastMs = when
        if (r.paperTitle) g.title = r.paperTitle
      }
    }
  }
  return [...byPaper.values()].sort((x, y) => y.lastMs - x.lastMs)
}

/** "1 h 05 min", "42 min", "3 min 08 s"; an empty time reads "No time". */
export function formatRunTime(seconds) {
  const s = Math.round(Number(seconds) || 0)
  if (s <= 0) return 'No time'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m >= 10) return `${m} min`
  return `${m} min ${String(s % 60).padStart(2, '0')} s`
}

/** "Sun 14 Dec, 16:40" in Lusaka time, 24-hour; nothing for no date. */
export function formatWhen(ms) {
  if (!ms) return ''
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Lusaka' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lusaka' })
  return `${day.replace(/,/g, '')}, ${time}`
}

export function triesLine(n) {
  return `${n} ${n === 1 ? 'try' : 'tries'}`
}
