/**
 * The past papers weekly board, client side (Z-Study mockup "Past papers
 * leaderboard", 2026-12). Pure: ranking, the podium split, the week's dates
 * and every sentence the page and the Papers card print.
 *
 * The points themselves are the server's (functions/papersLeaderboard): 20
 * for finishing a paper plus 1 per percent, first full go only, one board per
 * grade per Lusaka week.
 */

import { LUSAKA_UTC_OFFSET_MS, lusakaParts, shiftDayKey, lusakaDayString } from '../../../shared/utils/lusakaWeek.js'

export const BOARD_SIZE = 50
export const TOP_LIST = 10

/** Most points first; on a tie, whoever got there first; then a stable id. */
export function compareEntries(a, b) {
  const pa = Number(a?.points) || 0
  const pb = Number(b?.points) || 0
  if (pb !== pa) return pb - pa
  const ta = Number(a?.lastPaperAt) || Number.MAX_SAFE_INTEGER
  const tb = Number(b?.lastPaperAt) || Number.MAX_SAFE_INTEGER
  if (ta !== tb) return ta - tb
  return String(a?.uid || '').localeCompare(String(b?.uid || ''))
}

/**
 * Rows in board order with COMPETITION ranks (1, 2, 2, 4): equal points share
 * a rank, the same rule as `1 + count(points > mine)` for a learner below the
 * fetched page, so the list and the pinned row agree.
 */
export function rankEntries(entries, viewerUid = null) {
  const rows = (Array.isArray(entries) ? entries : []).filter((e) => e && e.uid).slice().sort(compareEntries)
  let rank = 0
  let prevPoints = null
  return rows.map((e, i) => {
    const points = Number(e.points) || 0
    if (points !== prevPoints) { rank = i + 1; prevPoints = points }
    return { ...e, points, papers: Number(e.papers) || 0, rank, isMe: Boolean(viewerUid) && e.uid === viewerUid }
  })
}

/** Podium (up to 3), the rest of the top ten, and the viewer's row if it sits below. */
export function splitBoard(rows, viewerEntry = null, viewerRank = null) {
  const list = Array.isArray(rows) ? rows : []
  const podium = list.slice(0, 3)
  const rest = list.slice(3, TOP_LIST)
  const shown = list.slice(0, TOP_LIST).some((r) => r.isMe)
  let pinned = null
  if (!shown && viewerEntry) {
    const fromList = list.find((r) => r.isMe)
    pinned = fromList || { ...viewerEntry, points: Number(viewerEntry.points) || 0, papers: Number(viewerEntry.papers) || 0, rank: viewerRank, isMe: true }
  }
  return { podium, rest, pinned }
}

/** Second, first, third: the podium's drawing order, gold in the middle. */
export function podiumOrder(podium) {
  const [first, second, third] = Array.isArray(podium) ? podium : []
  return [second, first, third].filter(Boolean)
}

export function papersText(n) {
  const k = Math.max(0, Number(n) || 0)
  return `${k} ${k === 1 ? 'paper' : 'papers'}`
}

export function pointsText(n) {
  return `${Math.max(0, Math.round(Number(n) || 0))} pts`
}

export function ordinal(n) {
  const k = Math.round(Number(n))
  if (!Number.isFinite(k) || k < 1) return ''
  const mod100 = k % 100
  if (mod100 >= 11 && mod100 <= 13) return `${k}th`
  return `${k}${{ 1: 'st', 2: 'nd', 3: 'rd' }[k % 10] || 'th'}`
}

export function initialOf(name) {
  const ch = String(name || '').trim().charAt(0)
  return ch ? ch.toUpperCase() : '?'
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function dayLabel(key) {
  const [, m, d] = key.split('-').map(Number)
  return { day: d, month: MONTHS[m - 1] }
}

/**
 * "14 to 20 December" (or "28 December to 3 January") for the Lusaka week
 * `weeksBack` weeks before the one `now` falls in.
 */
export function weekRange(now = new Date(), weeksBack = 0) {
  const { weekday } = lusakaParts(now)
  const today = lusakaDayString(now)
  const monday = shiftDayKey(today, -(weekday - 1) - 7 * weeksBack)
  const sunday = shiftDayKey(monday, 6)
  const a = dayLabel(monday)
  const b = dayLabel(sunday)
  return a.month === b.month ? `${a.day} to ${b.day} ${b.month}` : `${a.day} ${a.month} to ${b.day} ${b.month}`
}

/** The line under the title. */
export function weekLine({ grade, lastWeek = false, now = new Date() }) {
  const g = grade ? `Grade ${grade} · ` : ''
  return lastWeek
    ? `${g}Last week, ${weekRange(now, 1)}. Final scores.`
    : `${g}This week, ${weekRange(now, 0)}`
}

/** "Ends Sunday at 23:59 · 3 days left" (Monday reads 7 days; Sunday, 1 day). */
export function endsLine(daysLeft) {
  const d = Math.max(1, Math.round(Number(daysLeft) || 1))
  return `Ends Sunday at 23:59 · ${d} ${d === 1 ? 'day' : 'days'} left`
}

/** Add a full stop unless the text already ends in one ("Natasha B."). */
function endSentence(text) {
  return /[.!?]$/.test(text) ? text : `${text}.`
}

/** A paper earns at most 120 points, so a gap up to that is "one more paper". */
export const MAX_PAPER_POINTS = 120

/**
 * The "Your week" card: a heading, where they stand, and what next. Never a
 * guessed rank: an unknown rank says so plainly.
 */
export function youCard({ lastWeek = false, entry = null, rank = null, ranked = [], winner = null }) {
  const head = lastWeek ? 'Your last week' : 'Your week so far'
  if (!entry) {
    return {
      head,
      line: lastWeek ? 'You did not finish a paper last week.' : 'You have not finished a paper this week yet.',
      next: lastWeek
        ? 'A new week means a fresh start for everyone.'
        : 'Finish a past paper in exam mode to join the board.',
    }
  }
  const pts = Math.round(Number(entry.points) || 0)
  const place = rank ? ordinal(rank) : null
  const line = place
    ? (lastWeek ? `You came ${place} with ${pts} points` : `You are ${place} with ${pts} points`)
    : `You have ${pts} points`
  let next = ''
  if (lastWeek) {
    next = winner && winner.uid !== entry.uid
      ? `${winner.displayName || 'Learner'} came 1st. A new week means a fresh start for everyone.`
      : 'A new week means a fresh start for everyone.'
  } else if (rank === 1) {
    next = 'You are top of the board. Keep going.'
  } else {
    const ahead = ranked.filter((r) => r.points > pts).sort((a, b) => a.points - b.points)[0]
    if (ahead) {
      const gap = ahead.points - pts + 1
      next = gap <= MAX_PAPER_POINTS
        ? endSentence(`One more paper could take you past ${ahead.displayName || 'the learner ahead'}`)
        : `${ahead.displayName || 'The learner ahead'} is ${gap - 1} points ahead.`
    } else {
      next = 'Finish another paper to climb the board.'
    }
  }
  return { head, line, next }
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Milliseconds until the next Lusaka midnight, at least 1. The board page
 * re-reads "now" then, so a page left open over Sunday night moves to the new
 * week (and its "days left" ticks down) without a reload.
 */
export function msUntilLusakaMidnight(now = new Date()) {
  const t = now instanceof Date ? now.getTime() : Number(now)
  if (!Number.isFinite(t)) return DAY_MS
  const into = ((t + LUSAKA_UTC_OFFSET_MS) % DAY_MS + DAY_MS) % DAY_MS
  return Math.max(1, DAY_MS - into)
}

/**
 * How points are earned, in one plain line for the page: a whole paper in
 * exam mode, which a free plan cannot sit (it practises a paper's free part).
 * The rule is the server's (functions/papersLeaderboard); this only says it.
 */
export const EXAM_POINTS_LINE =
  'Points come only from finishing a whole paper in exam mode. On the free plan you can practise the free part of a paper; sitting the whole paper as an exam needs a paid plan.'

/** The Papers card's line. */
export function cardLine({ grade, entry = null, rank = null }) {
  const g = grade ? `Grade ${grade}` : 'your grade'
  if (!entry) return `Finish a whole paper in exam mode to join ${g} this week`
  return rank ? `You are ${ordinal(rank)} in ${g} this week` : `You have ${Math.round(Number(entry.points) || 0)} points this week`
}
