/**
 * Spelling Bee challenge — pure client helpers (no Firebase, node-tested by
 * spellingBeeCore.test.js).
 *
 * The rules themselves live on the server (functions/spellingBee/
 * spellingBeeCore.js): who may be challenged, the words, the marking, the
 * points. This module only turns the server's views into what a screen says,
 * and mirrors ONE rule so the play screen can say "right" before the round is
 * sent: `normaliseAnswer`, which must match the server's or a learner would
 * be told "right" and marked wrong. The test pins the two together.
 */

/**
 * The one grade Spelling Bee challenges serve: the spelling bank is Grade 7
 * (src/data/spellingBank.js SPELLING_GRADE). Kept here, not imported from the
 * bank, so the games hub can check it without loading 879 words. The server's
 * copy is functions/spellingBee/beeWords.js BEE_WORDS_GRADE; the test pins
 * all three together.
 */
export const BEE_GRADE = 7

/** May this learner see the Spelling Bee entry? Only in the grade it serves. */
export function beeOpenForGrade(grade) {
  return Number(grade) === BEE_GRADE
}

/** Lower-case letters only — the same tidy the server marks with. */
export function normaliseAnswer(raw) {
  return String(raw == null ? '' : raw).toLowerCase().replace(/[^a-z]/g, '').slice(0, 40)
}

/** Is this typed answer the word? */
export function isRight(word, typed) {
  const a = normaliseAnswer(typed)
  return a.length > 0 && a === normaliseAnswer(word)
}

/** A typed friend code, tidied for the box: upper case, no spaces or dashes, 5 at most. */
export function tidyCode(raw) {
  return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
}

const DAY_FMT = (() => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lusaka',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
  } catch {
    return null
  }
})()

/**
 * "Sat 19 Dec, 18:00" on the Lusaka clock, 24-hour.
 *
 * @param {number} ms
 * @return {string}
 */
export function formatBeeTime(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0 || !DAY_FMT) return ''
  const parts = Object.fromEntries(DAY_FMT.formatToParts(new Date(n)).map((p) => [p.type, p.value]))
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute}`
}

/** The two letters on a race-name avatar: "Swift Kudu" → "SK". */
export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?'
}

/**
 * Which screen a challenge view belongs on.
 *
 * @param {object|null} view  a server view (functions/spellingBee buildView)
 * @return {'invite'|'myTurn'|'waiting'|'result'|'closed'|'missing'}
 */
export function screenFor(view) {
  if (!view) return 'missing'
  if (view.state === 'done' && view.result) return 'result'
  if (view.state !== 'open') return 'closed'
  if (view.iPlayed) return 'waiting'
  return view.sentByMe ? 'myTurn' : 'invite'
}

/**
 * The learner's challenges, sorted onto the hub's lists.
 *
 * @param {object[]} views
 * @return {{invites:object[], myTurn:object[], waiting:object[], finished:object[]}}
 */
export function groupChallenges(views) {
  const out = { invites: [], myTurn: [], waiting: [], finished: [] }
  for (const v of views || []) {
    const s = screenFor(v)
    if (s === 'invite') out.invites.push(v)
    else if (s === 'myTurn') out.myTurn.push(v)
    else if (s === 'waiting') out.waiting.push(v)
    else if (s === 'result' || (s === 'closed' && v.iPlayed)) out.finished.push(v)
  }
  return out
}

/** The result screen's headline. */
export function resultHeadline(result) {
  if (!result) return ''
  if (result.outcome === 'won') return 'You won the bee!'
  if (result.outcome === 'draw') return 'It’s a draw!'
  return 'Good try!'
}

/** One short line for a finished challenge on the hub list. */
export function finishedLine(view) {
  if (view?.result) {
    const r = view.result
    const score = `${r.myCorrect} to ${r.theirCorrect}`
    if (r.outcome === 'won') return `You won, ${score}`
    if (r.outcome === 'draw') return `A draw, ${score}`
    return `${view.theirName} won, ${r.theirCorrect} to ${r.myCorrect}`
  }
  return `${view?.theirName || 'They'} did not play this one`
}

/**
 * What to tell a learner when the server says no. Keys are the `reason`s the
 * callable sends (functions/spellingBee/index.js and its core).
 */
const REASON_TEXT = {
  bad_code: 'A code is 5 letters and numbers. Check it with your friend.',
  not_found: 'No learner has that code. Check it with your friend.',
  own_code: 'That is your own code. Ask your friend for theirs.',
  unavailable: 'That learner can’t take challenges right now.',
  other_grade: 'That learner is in another grade. Spelling Bee challenges are for learners in the same grade.',
  too_many_today: 'You have sent 5 challenges today. You can send more tomorrow.',
  already_open: 'You already have a challenge open with this learner.',
  nobody_free: 'Nobody in your grade is free for a challenge right now. Try a friend’s code, or try again later.',
  guardian_off: 'Challenges are switched off for this account. A parent or guardian can switch them on in Settings.',
  grade_not_open: 'Spelling Bee challenges are for Grade 7 for now.',
  not_learner: 'Spelling Bee challenges are for learners.',
  no_grade: 'Choose your grade in Settings first.',
  no_profile: 'Your profile is still loading. Please try again.',
  closed: 'This challenge has closed.',
  expired: 'This challenge has closed. Each challenge is open for 2 days.',
  already_played: 'You have already played this challenge.',
}

export function reasonText(reason) {
  return REASON_TEXT[reason] || 'Something went wrong. Please try again.'
}

/** The gap sentence, split around the `___` so a screen can draw the blank. */
export function splitSentence(sentence) {
  const text = String(sentence || '')
  const at = text.indexOf('___')
  if (at < 0) return { before: text, after: '', hasGap: false }
  return { before: text.slice(0, at), after: text.slice(at + 3), hasGap: true }
}
