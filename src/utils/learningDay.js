/**
 * learningDay — records that the learner FINISHED something: a quiz
 * (`saveResult`), a note (`recordNoteCompleted`), a game round (`saveScore`),
 * the Daily Quiz, a past-paper exam (shared/utils/paperExamMarked) or a Focus
 * room study session (features/focusRoom). One transaction on `learnerStats/{uid}` counts the day
 * towards the streak (one missed day a week is forgiven) AND awards the XP.
 * The rules are `computeLearning` in gamificationCore (pure, node-tested).
 *
 * It is fire-and-forget by contract: it never throws and never rejects, so a
 * failed write can not break the save that called it. With no internet the
 * event waits on the phone (learningOutbox.js) and is counted later, on the day
 * it was done.
 *
 * What the learner is told afterwards — a forgiven day, a new level, the XP —
 * is published through shared/utils/learningMoments and shown as one toast.
 *
 * A finished quiz or a streak carried on is also published through
 * shared/utils/learnerWins, for the upgrade pop-up that may follow a win.
 *
 * It writes for whoever is signed in. `learnerStats/{uid}` is the account's
 * own private document, so a staff account previewing the learner side gets
 * numbers of its own and affects nobody else.
 */
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { computeLearning, learningMoment, LEARNING_KINDS } from './gamificationCore'
import { dropLearning, keepLearning, sameLearning, waitingLearning } from './learningOutbox'
import { lusakaDayString } from '../shared/utils/lusakaWeek'
import { publishLearningMoment } from '../shared/utils/learningMoments'
import { isNativePlatform } from './runtime'
import { publishLearnerWin, winFromLearning } from '../shared/utils/learnerWins'

/**
 * The key an activity is paid under. A quiz and a game are paid once per DAY
 * each (a retake tomorrow is real practice; ten retakes today are not), a
 * note once, the Daily Quiz once per date, a past-paper exam once per attempt.
 */
export function learningKey(kind, id, todayKey) {
  const safe = String(id ?? '').slice(0, 80)
  if (kind === 'daily_quiz') return `daily_quiz:${todayKey}`
  if (!safe) return null
  if (kind === 'note' || kind === 'paper') return `${kind}:${safe}`
  return `${kind}:${safe}:${todayKey}`
}

/**
 * @param {{kind: 'note'|'quiz'|'daily_quiz'|'game'|'focus'|'paper', id?: string|null,
 *   percentage?: number|null, now?: Date, uid?: string|null}} event  `uid`:
 *   whose activity it was, when the caller knows. Nothing is written if
 *   somebody else has signed in since.
 * @returns {Promise<{ok: boolean, skipped?: string, envelope?: object}>}
 */
export async function recordLearning({ kind, id = null, percentage = null, now = new Date(), uid: expected = null } = {}) {
  let event = null
  try {
    const uid = auth?.currentUser?.uid
    if (!uid) return { ok: false, skipped: 'signed_out' }
    if (expected && expected !== uid) return { ok: false, skipped: 'other_account' }
    if (!LEARNING_KINDS.includes(kind)) return { ok: false, skipped: 'unknown_kind' }
    event = { kind, key: learningKey(kind, id, lusakaDayString(now)), percentage, at: now.getTime() }
    // Kept before it is sent, so closing the app on a slow network loses nothing.
    keepLearning(uid, event)
    inHand.push(event)
    // Older days first, or this one would close the streak in front of them.
    await sendWaitingLearning()
    if (auth?.currentUser?.uid !== uid) return { ok: false, skipped: 'other_account' }
    const envelope = await countAndDrop(uid, event)
    publishLearningMoment(learningMoment(envelope))
    publishLearnerWin(winFromLearning(envelope))
    return { ok: true, envelope }
  } catch (err) {
    console.warn('recordLearning skipped', err?.code || err?.message)
    return { ok: false, skipped: 'failed' }
  } finally {
    inHand = inHand.filter((e) => e !== event)
  }
}

// Being counted by a `recordLearning` call right now.
let inHand = []

/** Count one event. It stops waiting once it is counted, or refused for good. */
async function countAndDrop(uid, event) {
  try {
    const envelope = await count(uid, event)
    dropLearning(uid, event)
    tellWidget(uid, event, envelope)
    return envelope
  } catch (err) {
    if (['permission-denied', 'invalid-argument'].includes(err?.code)) dropLearning(uid, event)
    throw err
  }
}

/** Android app: the home screen widget shows it too, without Home being opened. */
function tellWidget(uid, { kind, at }, { streak, firstOfDay }) {
  if (!isNativePlatform()) return
  Promise.all([import('./studyWidgetBridge'), import('./studyWidgetPatch')])
    .then(([bridge, { withLearning }]) => bridge.patchStudyWidget(uid, (last) => withLearning(last, {
      kind, streak, firstOfDay, dayKey: lusakaDayString(new Date(at)),
    })))
    .catch(() => {})
}

async function count(uid, { kind, key, percentage, at }) {
  const todayKey = lusakaDayString(new Date(at))
  const ref = doc(db, 'learnerStats', uid)
  const computed = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const out = computeLearning(snap.exists() ? snap.data() : null, {
      kind, key, percentage, todayKey, nowMs: at,
    })
    if (out.changed) {
      tx.set(ref, { userId: uid, ...out.next, updatedAt: serverTimestamp() }, { merge: true })
    }
    return out
  })
  return computed.envelope
}

let sending = null
/**
 * Count what was finished without internet, oldest first. Called when the app
 * opens, when the internet returns, and before anything new is counted. One
 * run at a time; never rejects.
 */
export function sendWaitingLearning() {
  sending ??= send()
    .catch((err) => { console.warn('waiting activities not counted yet', err?.code || err?.message) })
    .finally(() => { sending = null })
  return sending
}

async function send() {
  const uid = auth?.currentUser?.uid
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const waiting = waitingLearning(uid).filter((e) => !inHand.some((held) => sameLearning(held, e)))
  let xp = 0
  for (const event of waiting) {
    if (auth?.currentUser?.uid !== uid) break
    try {
      xp += (await countAndDrop(uid, event)).xpEarned
    } catch (err) {
      // Refused: the next one may still count. Not reached: none of them will.
      if (waitingLearning(uid).some((e) => sameLearning(e, event))) break
      console.warn('a waiting activity was refused', err?.code || err?.message)
    }
  }
  // One line for all of it, not one for each.
  if (xp > 0) publishLearningMoment({ tone: 'xp', text: `The work you did without internet is counted. +${xp} XP.` })
}
