/**
 * learningDay — counts today towards the learner's streak.
 *
 * Called when a learner FINISHES something: a quiz (`saveResult`), a note
 * (`recordNoteCompleted`), a game round (`saveScore`) or the Daily Quiz. The
 * rule is `computeLearningDay` in gamificationCore (pure, node-tested): one
 * missed day a week is forgiven.
 *
 * It is fire-and-forget by contract: it never throws and never rejects, so a
 * failed streak write can not break the save that called it. A per-device memo
 * means only the FIRST finished thing each day reaches Firestore; the
 * transaction makes a second device on the same day a no-op too.
 *
 * It writes for whoever is signed in. `learnerStats/{uid}` is the account's
 * own private document, so a staff account previewing the learner side gets a
 * streak of its own and affects nobody else.
 */
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { computeLearningDay } from './gamificationCore'
import { lusakaDayString } from '../shared/utils/lusakaWeek'

const memoKey = (uid) => `zedexams:learning-day:${uid}`

function readMemo(uid) {
  try { return window.localStorage.getItem(memoKey(uid)) } catch { return null }
}
function writeMemo(uid, dayKey) {
  try { window.localStorage.setItem(memoKey(uid), dayKey) } catch { /* private mode */ }
}

/**
 * @param {{now?: Date}} [options]
 * @returns {Promise<{ok: boolean, skipped?: string, forgiven?: boolean, streak?: number}>}
 */
export async function recordLearningDay({ now = new Date() } = {}) {
  try {
    const uid = auth?.currentUser?.uid
    if (!uid) return { ok: false, skipped: 'signed_out' }
    const todayKey = lusakaDayString(now)
    if (readMemo(uid) === todayKey) return { ok: true, skipped: 'already_counted' }

    const ref = doc(db, 'learnerStats', uid)
    const outcome = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const computed = computeLearningDay(snap.exists() ? snap.data() : null, todayKey)
      if (computed.changed) {
        tx.set(ref, { userId: uid, ...computed.next, updatedAt: serverTimestamp() }, { merge: true })
      }
      return computed
    })
    writeMemo(uid, todayKey)
    return { ok: true, forgiven: outcome.forgiven, streak: outcome.next.currentStreak }
  } catch (err) {
    console.warn('recordLearningDay skipped', err?.code || err?.message)
    return { ok: false, skipped: 'failed' }
  }
}
