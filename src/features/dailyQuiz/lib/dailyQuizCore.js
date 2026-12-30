/**
 * src/features/dailyQuiz/lib/dailyQuizCore.js
 *
 * Pure view logic for the Daily Quiz. No React, no Firebase — so it tests
 * under plain node (`test:daily-quiz-view`) and the screens stay thin.
 *
 * The server owns every decision that matters (which five questions, whether
 * they count, what the score is). What is left here is what the learner is
 * TOLD, and the rules about that are real ones:
 *
 *   - a card that cannot say what state it is in renders nothing rather
 *     than rendering a guess;
 *   - "no quiz today" with nothing to tap is never one of the states.
 */
import { daysUntilWeekReset, lusakaDayString, shiftDayKey } from '../../../shared/utils/lusakaWeek.js'

/** The states Home's card can be in. There is no "missing" — see below. */
export const DAILY_CARD_STATE = Object.freeze({
  LOADING: 'loading',
  READY: 'ready',
  PRACTICE: 'practice',
  DONE: 'done',
  UNAVAILABLE: 'unavailable',
})

/**
 * Where a half-finished quiz picks up, or null when there is nothing to
 * resume.
 *
 * The server files an attempt on the FIRST answer and finalises it on the
 * last, so between the two `alreadyPlayed` is true and `result` holds a
 * partial record with no `submittedAt`. Reading that as "played" was the
 * bug: a learner who answered two questions and left — back button, refresh,
 * a phone call — came back to "0 out of 5 · practice" and could never finish
 * the day's quiz. The answers already given are final (the server will not
 * re-mark them), so resuming means starting at the first question with no
 * recorded answer, with the earlier marks and choices restored.
 *
 * `marks` and `chosen` follow the order the questions are SHOWN in, not the
 * order they were answered in.
 *
 * @returns {{index:number, answered:number, total:number,
 *            marks:Array<0|1|undefined>, chosen:Record<string, number>}|null}
 */
export function resumePoint(payload) {
  if (!payload?.ranked || !payload.alreadyPlayed) return null
  const result = payload.result
  if (!result || result.submittedAt) return null
  const questions = payload.questions || []
  const rows = new Map((result.perQuestion || []).map((r) => [String(r.questionId), r]))
  const marks = []
  const chosen = {}
  let index = -1
  let answered = 0
  questions.forEach((q, i) => {
    const row = rows.get(String(q.id))
    if (!row) {
      if (index === -1) index = i
      return
    }
    answered += 1
    marks[i] = row.correct ? 1 : 0
    if (row.chosen != null) chosen[q.id] = row.chosen
  })
  // Every question shown has an answer: that attempt is finished (or is
  // about to be) and belongs to the result screen, not to a resume.
  if (index === -1 || answered === 0) return null
  return { index, answered, total: questions.length, marks, chosen }
}

/**
 * What Home's Today's Quiz card says.
 *
 * `UNAVAILABLE` is the honest failure state — the call failed, so we do not
 * know whether there is a quiz. It offers the archive, which is a real place,
 * rather than a Play button that would be refused.
 *
 * What this deliberately CANNOT produce is the old bug: a card reading "No
 * quiz today" with nothing behind it. A thin bank becomes PRACTICE (five
 * questions that do not count, clearly labelled) and a failed read becomes
 * UNAVAILABLE (an honest "we could not load it"). Neither is a dead end.
 *
 * `friend` is Zing's move on the card and `say` what is in its speech bubble,
 * `{ lead?, rest }`. The states with no `say` show `sub` as a plain line, and
 * with no `friend` Zing stands still.
 */
export function buildDailyCard(payload, { loading = false, slow = false, error = null } = {}) {
  if (loading) {
    // `slow` is set by the card after a few seconds. The first call of the
    // day can wait on a server start in another region, and a bare
    // "Loading…" that sits there for twenty seconds reads as a frozen page.
    return {
      state: DAILY_CARD_STATE.LOADING,
      title: 'Today’s Quiz',
      sub: slow ? 'Still loading, nearly there…' : 'Loading…',
      cta: null,
    }
  }
  if (error || !payload) {
    return {
      state: DAILY_CARD_STATE.UNAVAILABLE,
      title: 'Today’s Quiz',
      sub: 'We could not load it just now — tap to try again',
      cta: 'Open',
    }
  }

  const total = payload.questions?.length || 0

  // Part-way through: still playable, and the card says how far along.
  const resume = resumePoint(payload)
  if (resume) {
    return {
      state: DAILY_CARD_STATE.READY,
      title: 'Today’s Quiz',
      sub: `${resume.answered} of ${resume.total} answered · tap to finish`,
      cta: 'Continue',
      ranked: true,
      total,
      resume: true,
      friend: 'hello',
    }
  }

  if (payload.alreadyPlayed && payload.result) {
    const r = payload.result
    return {
      state: DAILY_CARD_STATE.DONE,
      title: 'Today’s Quiz',
      sub: r.ranked
        ? `${r.credited} out of ${r.total} · +${r.points} points`
        : `${r.credited} out of ${r.total} · practice`,
      cta: r.ranked ? 'Ranks' : 'Review',
      done: true,
      ...scoreSaid(r),
    }
  }

  if (!payload.ranked) {
    return {
      state: DAILY_CARD_STATE.PRACTICE,
      title: 'Practise five',
      sub: 'No ranked quiz today — these don’t count towards the board',
      cta: 'Play',
      ranked: false,
      total,
    }
  }

  return {
    state: DAILY_CARD_STATE.READY,
    title: 'Today’s Quiz',
    sub: `${total} questions · once a day`,
    cta: 'Play',
    ranked: true,
    total,
    friend: 'hello',
    say: { rest: total === 1 ? '1 question. Ready?' : `${total} questions. Ready?` },
  }
}

/**
 * What Zing does and says about today's score: a cheer from half marks up, a
 * wave below that, and never a cheerful "+0 points".
 */
function scoreSaid(r) {
  const well = r.total > 0 && r.credited * 2 >= r.total
  const earned = !r.ranked ? 'Practice' : r.points > 0 ? `+${r.points} points` : 'A new quiz comes tomorrow.'
  return {
    friend: well ? 'right' : 'hello',
    say: { lead: `${r.credited} out of ${r.total}${well ? '!' : '.'}`, rest: earned },
  }
}

/**
 * Progress pips: one per question, coloured once answered.
 *
 * `marks` is sparse on purpose — a question not yet reached has no entry, and
 * that is different from one answered wrong. Collapsing the two would show a
 * learner five red pips before they had answered anything.
 */
export function buildPips(total, marks, currentIndex) {
  const out = []
  for (let i = 0; i < total; i += 1) {
    if (marks[i] === 1) out.push('good')
    else if (marks[i] === 0) out.push('bad')
    else if (i === currentIndex) out.push('on')
    else out.push('idle')
  }
  return out
}

/**
 * Was this attempt marked? A learner still waiting for a guardian gets
 * `ranked: false` too, but their quiz WAS marked: only the board row is held
 * back. Calling it "practice" hid a real score from them.
 */
export function wasMarked(result) {
  return Boolean(result && (result.ranked || result.rankHidden || result.submittedAt))
}

/**
 * The result screen's words. Reads the server's numbers rather than
 * recomputing them — a client that re-derives a score will eventually
 * disagree with the board, and the learner believes the screen.
 *
 * `offBoard`: the learner chose to be hidden from leaderboards, so no line may
 * say their points went on one.
 */
export function buildResultSummary(result, { offBoard = false } = {}) {
  if (!result) return null
  const { credited = 0, total = 0, points = 0, allCorrect = false, ranked = false } = result
  // Practice is never marked, so "0 out of 5" would tell a child they got
  // every one wrong. Count what they answered instead, and show no score.
  if (!wasMarked(result)) {
    const answered = (result.perQuestion || []).filter((r) => r?.chosen != null).length
    return {
      marked: false,
      percent: null,
      headline: `${answered} of ${total} answered`,
      points: 0,
      line: 'Practice — this one doesn’t count towards the board',
      bonus: false,
      onBoard: false,
    }
  }
  const onBoard = Boolean(ranked) && !offBoard
  let line = 'Your score is saved.'
  if (onBoard && points > 0) line = `+${points} points added to this week`
  // The /child-safety promise, said warmly rather than as a refusal.
  else if (!ranked) line = 'Your score is saved. You’ll appear on the leaderboard once your parent or guardian says it’s OK.'
  return {
    marked: true,
    percent: total > 0 ? Math.round((credited / total) * 100) : null,
    headline: `${credited} out of ${total}`,
    points,
    line,
    bonus: onBoard && Boolean(allCorrect),
    onBoard,
  }
}

const list = (names) => (names.length < 2
  ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/**
 * The one place to start after a FIRST quiz, or null when nothing was missed.
 *
 * `rows` are the result's questions as { correct, voided, subject, topic, to }:
 * `topic` only where an admin has tagged the question, and `to` where Practise
 * on it goes. The place with the most to put right wins; a named topic beats a
 * whole subject on equal counts, and then whichever came first.
 */
export function firstQuizStart(rows) {
  const places = new Map()
  for (const row of rows || []) {
    const label = row?.topic || row?.subject
    if (!label || row.correct || row.voided) continue
    const place = places.get(row.to) || { label, to: row.to, named: Boolean(row.topic), misses: 0 }
    place.misses += 1
    places.set(row.to, place)
  }
  const [best] = [...places.values()].sort((a, b) => b.misses - a.misses || b.named - a.named)
  return best ? { label: best.label, to: best.to, misses: best.misses } : null
}

/**
 * The first result's one line. Five questions cannot show that a child is weak
 * at anything, so it says what went right and where to begin, and no more.
 */
export function firstQuizLine(rows, start) {
  if (!start) return 'You got every one right. A past paper is a good next step.'
  const missed = new Set((rows || []).filter((r) => !r.correct && !r.voided).map((r) => r.subject))
  const right = [...new Set((rows || []).filter((r) => r.correct && !r.voided).map((r) => r.subject))]
    .filter((s) => s && !missed.has(s)).slice(0, 3)
  const begin = `Start with ${start.label}: ${start.misses} ${start.misses === 1 ? 'question' : 'questions'} to put right.`
  return right.length ? `You did well in ${list(right)}. ${begin}` : begin
}

/**
 * Whether the learner may still answer. The server refuses a second attempt
 * regardless; this stops the client offering one.
 */
export function canPlay(payload) {
  if (!payload) return false
  if (payload.alreadyPlayed && !resumePoint(payload)) return false
  return (payload.questions?.length || 0) > 0
}

/**
 * Days played this week, out of seven — NOT a burning streak.
 *
 * A streak that resets to zero tells a child they have ruined something for
 * missing one day. Missing a day here costs that day's points and nothing
 * else, so the number never goes down.
 */
export function buildWeekSummary(entry) {
  const daysPlayed = Number(entry?.daysPlayed) || 0
  return {
    daysPlayed: Math.min(daysPlayed, 7),
    outOf: 7,
    points: Number(entry?.points) || 0,
    label: `${Math.min(daysPlayed, 7)}/7`,
  }
}

/**
 * Rank rows for the weekly board, plus the viewer's own row.
 *
 * Ties break on total elapsed time — recorded quietly, never shown as a
 * countdown, per the games rule. A learner with no time recorded sorts last
 * among equals rather than first: absence of evidence is not speed.
 */
export function rankEntries(entries, viewerUid) {
  const rows = [...(entries || [])]
    .filter((e) => e && e.uid)
    .sort((a, b) => {
      const byPoints = (Number(b.points) || 0) - (Number(a.points) || 0)
      if (byPoints !== 0) return byPoints
      const at = Number(a.totalElapsedMs)
      const bt = Number(b.totalElapsedMs)
      const av = Number.isFinite(at) && at > 0 ? at : Number.POSITIVE_INFINITY
      const bv = Number.isFinite(bt) && bt > 0 ? bt : Number.POSITIVE_INFINITY
      if (av !== bv) return av - bv
      return String(a.uid).localeCompare(String(b.uid))
    })
    .map((e, i) => ({ ...e, position: i + 1, isViewer: e.uid === viewerUid }))

  return { rows, viewer: rows.find((r) => r.isViewer) || null }
}

/**
 * The board with the viewer on it, even when only the top rows were fetched.
 *
 * `mine` is the learner's own entry and `ahead` is how many learners in the
 * whole grade have more points (null when unknown). Their place is where they
 * fall among the fetched rows plus everyone ahead who was not fetched; with no
 * count it stays null and the page prints a dash.
 */
export function rankWithViewer(entries, viewerUid, { mine = null, ahead = null } = {}) {
  const list = (entries || []).filter((e) => e && e.uid)
  if (!mine?.uid || list.some((e) => e.uid === mine.uid)) return rankEntries(list, viewerUid)
  const { rows, viewer } = rankEntries([...list, mine], mine.uid)
  const points = Number(mine.points) || 0
  const fetchedAhead = list.filter((e) => (Number(e.points) || 0) > points).length
  const position = Number.isInteger(ahead) ? viewer.position + Math.max(0, ahead - fetchedAhead) : null
  const own = { ...viewer, position }
  return { rows: rows.map((r) => (r.isViewer ? own : r)), viewer: own }
}

/**
 * ISO week id, `YYYY-Www` — re-exported, not re-implemented.
 *
 * It used to be three lines copied here from
 * `functions/dailyQuiz/dailyQuizService.js`. A SECOND weekly board (the games
 * board) then needed the same rule, and two copies inside `src/` is one more
 * than the constraint requires: the ESM/CommonJS split is between `src/` and
 * `functions/`, not between two features. The one client copy now lives in
 * `src/shared/utils/lusakaWeek.js`, which both features read.
 *
 * `test:daily-quiz-week` still compares this export against the server's,
 * unchanged — it walks several years day by day, because ISO weeks disagree
 * only in the last week of December.
 *
 * One behaviour moved with it, and it is a fix: a `Date` is now resolved
 * through the LUSAKA calendar day rather than the UTC one. The server writes
 * points against `lusakaDayString()`, so between 00:00 and 01:59 Lusaka on a
 * Monday the old UTC reading put the client on the week that had just ended —
 * an empty board on a morning the learner had played.
 */
export { weekIdFor } from '../../../shared/utils/lusakaWeek.js'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']

/** "21 to 27 December", the Monday to Sunday the board covers now. */
export function weekDates(now = new Date()) {
  const today = lusakaDayString(now)
  const monday = shiftDayKey(today, daysUntilWeekReset(now) - 7)
  const [, fromMonth, fromDay] = monday.split('-').map(Number)
  const [, toMonth, toDay] = shiftDayKey(monday, 6).split('-').map(Number)
  const from = fromMonth === toMonth ? `${fromDay}` : `${fromDay} ${MONTHS[fromMonth - 1]}`
  return `${from} to ${toDay} ${MONTHS[toMonth - 1]}`
}
