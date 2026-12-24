/**
 * Practice a visitor did on this phone, and handing it to the account they make.
 *
 * Paper practice and topic quizzes keep their answers on the device, filed
 * under the visitor or the account. Without this, joining left the answers
 * behind under "visitor" and the new learner was told to start at question 1.
 *
 * ── Whose work is it? ────────────────────────────────────────────────────
 *
 * Phones are shared, so signing in proves nothing: Chanda signs out, her
 * brother practises, Chanda signs in again, and his answers are not hers. The
 * one thing that does point at the same person is JOINING: work is handed over
 * only to an account made after it, within a day (the same day `returnTo.js`
 * keeps the page they joined from). An account that already existed gets
 * nothing by itself, and the visitor's copy stays where it was: on that paper
 * the learner is ASKED whether those answers are theirs (`visitorWorkOn`), and
 * only their tap moves them (`claimVisitorWork`).
 *
 * It moves once, because the visitor's copy goes with it, and it never lands
 * on work the account already has for that paper or topic.
 *
 * Keys only in this file, so the learner shell can call it without importing
 * the papers feature. No React, no Firebase: node-tested with a plain store.
 */
import { resolveVisitorId } from '../../utils/visitorId.js'

/** A half-done run on a paper: `<prefix><paperId>:<owner>:practice`. */
export const PAPER_RUN_PREFIX = 'zedexams:paperQuizRun:'
/** The last practice run a paper was finished with: `<prefix><paperId>:<owner>`. */
export const PAPER_DONE_PREFIX = 'zedexams:paperQuizDone:'
/** A half-done topic quiz: `<prefix><owner>:<grade>/<subject>/<topic>`. */
export const TOPIC_RUN_PREFIX = 'zx.topicQuizRun.v1:'
/** The owner a visitor's topic quiz is filed under. */
export const TOPIC_VISITOR = 'anon'

export const PRACTICE_SUFFIX = ':practice'

const DAY_MS = 24 * 60 * 60 * 1000
/** The account's time is the server's, the work's is the phone's. */
const CLOCK_SLACK_MS = 2 * 60 * 1000

/** Was this account made after the work, and within a day of it? */
export function joinedAfter(joinedAtMs, savedAtMs) {
  const joined = Number(joinedAtMs)
  const saved = Number(savedAtMs)
  if (!(joined > 0) || !(saved > 0)) return false
  return joined >= saved - CLOCK_SLACK_MS && joined - saved <= DAY_MS
}

function parse(raw) {
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch { return null }
}

/** Where a visitor's key goes for `uid`, and what is written there; null when it is not theirs to move. */
function destination(key, value, { uid, visitorId, mayMove }) {
  if (key.startsWith(PAPER_RUN_PREFIX)) {
    const mine = `:${visitorId}${PRACTICE_SUFFIX}`
    // Practice only: an exam belongs to the server and never had a visitor.
    if (!key.endsWith(mine) || value.mode !== 'practice' || value.attemptId) return null
    if (!mayMove(value.savedAtMs)) return null
    // `savedAtMs: 0` makes it the OLDER copy in every comparison, so answers
    // the account already has win (attemptResume.js).
    return { to: `${key.slice(0, -mine.length)}:${uid}${PRACTICE_SUFFIX}`, value: { ...value, savedAtMs: 0 } }
  }
  if (key.startsWith(PAPER_DONE_PREFIX)) {
    const mine = `:${visitorId}`
    if (!key.endsWith(mine) || !mayMove(value.finishedAtMs)) return null
    return { to: `${key.slice(0, -mine.length)}:${uid}`, value }
  }
  const topicOf = `${TOPIC_RUN_PREFIX}${TOPIC_VISITOR}:`
  if (key.startsWith(topicOf)) {
    if (!mayMove(value.savedAt)) return null
    return { to: `${TOPIC_RUN_PREFIX}${uid}:${key.slice(topicOf.length)}`, value }
  }
  return null
}

/**
 * Move what a visitor left on this phone to the account they just made.
 * Safe to call on every page and render: with nothing to move it only reads.
 *
 * @param {{uid?: string, metadata?: {creationTime?: string}}|null} user the signed-in Firebase user
 * @param {Storage} [store]
 * @returns {number} how many saved runs moved
 */
export function takeVisitorWork(user, store = null, visitorId = null) {
  const joinedAtMs = Date.parse(user?.metadata?.creationTime || '')
  if (!user?.uid || !(joinedAtMs > 0)) return 0
  return move(store, [PAPER_RUN_PREFIX, PAPER_DONE_PREFIX, TOPIC_RUN_PREFIX], {
    uid: user.uid, visitorId, mayMove: (at) => joinedAfter(joinedAtMs, at),
  })
}

const onPaper = (paperId) => [`${PAPER_RUN_PREFIX}${paperId}:`, `${PAPER_DONE_PREFIX}${paperId}:`]
/** Left on this phone within the last day. */
const recent = (now) => (at) => Number(at) > 0 && now - at <= DAY_MS

/**
 * Practice on this paper done here without an account in the last day, for a
 * signed-in learner to say whether it is theirs. Reads only.
 * @returns {{answered: number, finished: boolean}|null}
 */
export function visitorWorkOn(paperId, uid, { store = null, visitorId = null, now = Date.now() } = {}) {
  if (!uid || !paperId) return null
  try {
    const ls = store || window.localStorage
    const from = { uid, visitorId: visitorId || resolveVisitorId(null), mayMove: recent(now) }
    for (const key of [`${PAPER_RUN_PREFIX}${paperId}:${from.visitorId}${PRACTICE_SUFFIX}`, `${PAPER_DONE_PREFIX}${paperId}:${from.visitorId}`]) {
      const value = parse(ls.getItem(key))
      const to = value && destination(key, value, from)?.to
      const answered = Object.keys(value?.answers || {}).length
      if (to && answered && ls.getItem(to) == null) return { answered, finished: key.startsWith(PAPER_DONE_PREFIX) }
    }
  } catch { /* storage refused: nothing to offer */ }
  return null
}

/** The learner said that practice is theirs: move it to their account. */
export function claimVisitorWork(paperId, uid, { store = null, visitorId = null, now = Date.now() } = {}) {
  return uid && paperId ? move(store, onPaper(paperId), { uid, visitorId, mayMove: recent(now) }) : 0
}

function move(store, prefixes, { visitorId, ...rest }) {
  let moved = 0
  try {
    const ls = store || window.localStorage
    const from = { ...rest, visitorId: visitorId || resolveVisitorId(null) }
    const keys = Array.from({ length: ls.length }, (_, i) => ls.key(i))
      .filter((k) => k && prefixes.some((prefix) => k.startsWith(prefix)))
    for (const key of keys) {
      const value = parse(ls.getItem(key))
      const next = value && destination(key, value, from)
      if (!next || ls.getItem(next.to) != null) continue
      ls.setItem(next.to, JSON.stringify(next.value))
      // A full phone throws above, before the only copy is removed.
      ls.removeItem(key)
      moved += 1
    }
  } catch { /* storage refused or full: the visitor's copy stays */ }
  return moved
}
