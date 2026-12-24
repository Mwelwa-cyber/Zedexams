/**
 * learningDay — records that the learner FINISHED something: a quiz
 * (`saveResult`), a note (`recordNoteCompleted`), a game round (`saveScore`),
 * the Daily Quiz, a past-paper exam (shared/utils/paperExamMarked) or a Focus
 * room study session (features/focusRoom). One transaction on `learnerStats/{uid}` counts the day
 * towards the streak (one missed day a week is forgiven) AND awards the XP.
 * The rules are `computeLearning` in gamificationCore (pure, node-tested).
 *
 * It is fire-and-forget by contract: it never throws and never rejects, so a
 * failed write can not break the save that called it.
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
import { lusakaDayString } from '../shared/utils/lusakaWeek'
import { publishLearningMoment } from '../shared/utils/learningMoments'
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
  try {
    const uid = auth?.currentUser?.uid
    if (!uid) return { ok: false, skipped: 'signed_out' }
    if (expected && expected !== uid) return { ok: false, skipped: 'other_account' }
    if (!LEARNING_KINDS.includes(kind)) return { ok: false, skipped: 'unknown_kind' }
    const todayKey = lusakaDayString(now)
    const key = learningKey(kind, id, todayKey)

    const ref = doc(db, 'learnerStats', uid)
    const computed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const out = computeLearning(snap.exists() ? snap.data() : null, {
        kind, key, percentage, todayKey, nowMs: now.getTime(),
      })
      if (out.changed) {
        tx.set(ref, { userId: uid, ...out.next, updatedAt: serverTimestamp() }, { merge: true })
      }
      return out
    })
    publishLearningMoment(learningMoment(computed.envelope))
    publishLearnerWin(winFromLearning(computed.envelope))
    return { ok: true, envelope: computed.envelope }
  } catch (err) {
    console.warn('recordLearning skipped', err?.code || err?.message)
    return { ok: false, skipped: 'failed' }
  }
}
