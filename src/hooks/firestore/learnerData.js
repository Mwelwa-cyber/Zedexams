/**
 * The learner read path — everything a learner surface needs from Firestore,
 * and nothing an author or an admin does.
 *
 * ## Why this boundary exists
 *
 * These nine functions used to sit in the same module as the quiz/assessment
 * write path and the admin payment mutations. Nothing forced a learner page to
 * ship the authoring schemas — the bundler splits on static edges — but every
 * learner page that wanted `getUserResults` had to reason about a 1,144-line
 * surface to find it, and each new write helper landed in the same file because
 * that is where its neighbours were.
 *
 * Splitting on ROLE rather than on entity is deliberate. Quizzes appear in both
 * this module (published, read-only, learner-visible) and `authoringData.js`
 * (drafts, writes, question subcollections); those are two different
 * capabilities over one collection, and grouping by collection is what let the
 * write helpers drift into the read path in the first place.
 *
 * Every function body is unchanged from `useFirestore`. This module is reached
 * through `useFirestore()` (unchanged, whole surface) or `useLearnerFirestore()`
 * (this module only) — see `../useFirestore.js`.
 */
import {
  collection, doc, getDoc, getDocs, getDocFromCache, getDocsFromCache, setDoc, getDocFromServer, waitForPendingWrites,
  query, where, orderBy, limit, serverTimestamp, Timestamp,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { getDocPreferCache } from './fastRead.js'
import {
  addToOutbox, removeFromOutbox, noteOutboxFailure, listOutbox,
  trackResultSync, settleWithin, OUTBOX_RETRY_LIMIT,
} from './resultOutbox.js'
import { capture as captureAnalytics } from '../../utils/analytics.js'
import { recordLearning } from '../../utils/learningDay.js'
import { coerceQuiz } from '../../shared/schemas/quiz.js'
import { coerceResult } from '../../shared/schemas/result.js'
import { isMockPaperRecord } from '../../utils/paperProvenance.js'
import {
  LEARNER_QUIZ_LIMIT, LEARNER_LESSON_LIMIT,
  reportRead, shouldUseQuizSummaries, rememberedQuizSummaries, canIssueUserRead,
} from './internal.js'

// `fromCache`: only what is already on this phone, never the network. A cached
// list can be incomplete, so the caller decides whether it is enough
// (learnerHome's savedHomeCore). Nothing to find is not an error worth filing.
//
// `throwOnError`: for a page that must tell "the read failed" from "there are
// none". A failure is reported either way; offline with nothing saved counts as
// one, because the SDK answers it with an empty list.
export async function getQuizzes(filters = {}, { fromCache = false, throwOnError = false } = {}) {
  // Build the constraint list fresh per source so the mirror query and the
  // source-of-truth query stay byte-for-byte identical.
  //
  // Only quizzes explicitly assigned as practice by admin are visible to
  // students. `isPublished == true` is required to stay inside
  // firestore.rules: without it, a single orphan (practice but unpublished —
  // e.g. after EditQuizV2's handleTogglePublish) would cause Firestore to
  // deny the whole query and blank the library for every learner.
  const constraints = () => {
    const c = [
      where('isPublished', '==', true),
      where('quizType', '==', 'practice'),
    ]
    if (filters.grade)    c.push(where('grade',   '==', filters.grade))
    if (filters.subject)  c.push(where('subject', '==', filters.subject))
    if (filters.term)     c.push(where('term',    '==', filters.term))
    if (filters.isDemoOnly) c.push(where('isDemo', '==', true))
    c.push(orderBy('createdAt', 'desc'))
    c.push(limit(LEARNER_QUIZ_LIMIT))
    return c
  }
  if (fromCache) {
    const source = rememberedQuizSummaries() ? 'quizSummaries' : 'quizzes'
    const snap = await getDocsFromCache(query(collection(db, source), ...constraints()))
    return snap.docs.map(d => coerceQuiz({ id: d.id, ...d.data() })).filter(Boolean)
  }
  const read = async (source) => {
    const snap = await getDocs(query(collection(db, source), ...constraints()))
    if (throwOnError && !snap.docs.length && snap.metadata?.fromCache) {
      throw Object.assign(new Error('Quizzes could not be read offline'), { code: 'unavailable' })
    }
    return snap.docs.map(d => coerceQuiz({ id: d.id, ...d.data() })).filter(Boolean)
  }
  // Prefer the lightweight mirror once cut over. coerceQuiz still defaults a
  // missing passages[] to [], so a runner that somehow received a summary
  // object would degrade gracefully — but the runner reads quizzes/{id}
  // directly via getQuizById, so it always gets the full doc.
  if (await shouldUseQuizSummaries()) {
    try {
      return await read('quizSummaries')
    } catch (e) {
      // Index still building, rules race, etc. — fall through to the full
      // collection so the library is never empty because of the mirror.
      console.warn('getQuizzes: quizSummaries read failed, using quizzes', e)
    }
  }
  try {
    return await read('quizzes')
  } catch (e) {
    reportRead('getQuizzes', e)
    if (throwOnError) throw e
    return []
  }
}

// `preferCache` (learner screens only — see fastRead.js): once the server has
// taken a few seconds, use the copy already on this phone.
// `strict`: reject when the quiz could not be read. Otherwise null means
// "missing" and "could not read" alike, which is not enough to act on.
export async function getQuizById(quizId, { preferCache = false, fromCache = false, strict = false } = {}) {
  try {
    const ref = doc(db, 'quizzes', quizId)
    if (fromCache) {
      const saved = await getDocFromCache(ref).catch(() => null)
      return saved?.exists() ? coerceQuiz({ id: saved.id, ...saved.data() }) : null
    }
    const snap = await (preferCache ? getDocPreferCache(ref) : getDoc(ref))
    return snap.exists() ? coerceQuiz({ id: snap.id, ...snap.data() }) : null
  } catch (e) { reportRead('getQuizById', e); if (strict) throw e; return null }
}

export async function getLessons(filters = {}) {
  try {
    const c = [where('isPublished', '==', true)]
    if (filters.grade)   c.push(where('grade',   '==', filters.grade))
    if (filters.subject) c.push(where('subject', '==', filters.subject))
    c.push(orderBy('createdAt', 'desc'))
    c.push(limit(LEARNER_LESSON_LIMIT))
    const snap = await getDocs(query(collection(db, 'lessons'), ...c))
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { reportRead('getLessons', e); return [] }
}

/**
 * null means the lesson does not exist. A read that FAILED also gives null,
 * unless the caller asks for `throwOnError` so it can say "try again" instead.
 */
export async function getLessonById(lessonId, { throwOnError = false } = {}) {
  try {
    const snap = await getDoc(doc(db, 'lessons', lessonId))
    return snap.exists() ? { id: snap.id, ...snap.data() } : null
  } catch (e) {
    reportRead('getLessonById', e)
    if (throwOnError) throw e
    return null
  }
}

/**
 * How long submit waits for the server to acknowledge a result before showing
 * the score anyway. A normal connection acknowledges well inside this, so the
 * common path is unchanged; past it the write stays queued (Firestore's
 * persistent queue, plus the localStorage copy in resultOutbox.js) and goes
 * out when the network allows.
 */
export const RESULT_ACK_WAIT_MS = 3000

/**
 * Firestore refuses `undefined` anywhere in a document. In a list it becomes
 * null, so later rows keep their place; on an object the key is left out.
 */
function withoutUndefined(value) {
  if (Array.isArray(value)) return Array.from(value, (v) => (v === undefined ? null : withoutUndefined(v)))
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, withoutUndefined(v)]),
  )
}

/**
 * Save a finished quiz and return its id — quickly, whatever the network.
 *
 * The id is chosen on the phone (`doc(collection(...))`), so the result page
 * can open before the server has replied. The write is a CREATE either way,
 * which is all firestore.rules lets a learner do to `results`.
 *
 * Throws only when the server REFUSES the write inside the wait (the caller
 * then shows "Failed to save" and lets the learner retry, as before). A slow
 * or absent acknowledgement is not a failure: see RESULT_ACK_WAIT_MS.
 */
export async function saveResult(rawData, { ackWaitMs = RESULT_ACK_WAIT_MS } = {}) {
  const ref = doc(collection(db, 'results'))
  const data = withoutUndefined(rawData)
  const uid = data?.userId
  // The copy goes in BEFORE the write starts, so there is no moment when the
  // result exists only in memory.
  addToOutbox(uid, ref.id, data)
  let write
  try {
    write = setDoc(ref, { ...data, completedAt: serverTimestamp() })
  } catch (e) {
    // The SDK throws straight away on data it cannot store. Nothing was sent,
    // and a copy left behind would be re-sent as an extra result.
    removeFromOutbox(uid, ref.id)
    throw e
  }
  write
    .then(
      () => removeFromOutbox(uid, ref.id),
      (e) => noteOutboxFailure(uid, ref.id, e?.code || e?.message),
    )
    .catch(() => {})
  trackResultSync(ref.id, write)

  // A refusal inside the wait reaches the caller exactly like the old
  // `await addDoc` did. The copy is dropped then, because the learner is still
  // on the quiz and will retry (a retry writes a NEW id).
  try {
    await settleWithin(write, ackWaitMs, null)
  } catch (e) {
    removeFromOutbox(uid, ref.id)
    throw e
  }

  // A finished quiz counts today towards the streak and earns XP. Never
  // awaited, never throws. A provisional result (short answers still being
  // marked) carries a partial percentage, so it earns the base XP only.
  recordLearning({
    kind: 'quiz',
    id: data?.quizId ?? ref.id,
    percentage: data?.scoreStatus === 'provisional' ? null : data?.percentage ?? null,
  })
  // Audit B2 — capture quiz_completed. Aggregate fields only; no
  // student answer text, no question content. Funnels around
  // "completion → second attempt" use percentage + grade.
  captureAnalytics('quiz_completed', {
    grade: data.grade ?? null,
    subject: data.subject ?? null,
    percentage: typeof data.percentage === 'number' ? data.percentage : null,
    score: typeof data.score === 'number' ? data.score : null,
    totalMarks: typeof data.totalMarks === 'number' ? data.totalMarks : null,
    isDailyExam: data.quizType === 'daily_exam',
  })
  return ref.id
}

/**
 * Re-send results that a previous session saved on this phone but the server
 * never confirmed. Safe to call on every start: it does nothing when the
 * outbox is empty, and it never creates a second copy of a result.
 *
 * Order matters. `waitForPendingWrites` first lets Firestore's own queue (the
 * original write, replayed from IndexedDB) land; only then is the server asked
 * whether each result exists. A result the server has is forgotten; one it
 * does not have is created again under the SAME id with its original
 * completion time. Re-sending before the queue drained would race the
 * original write, and the loser — an update — is refused by the rules.
 */
export async function drainResultOutbox(uid) {
  const waiting = listOutbox(uid).filter((e) => e.attempts < OUTBOX_RETRY_LIMIT)
  if (!waiting.length) return { resent: 0, confirmed: 0 }
  await waitForPendingWrites(db)
  let resent = 0
  let confirmed = 0
  for (const entry of waiting) {
    const ref = doc(db, 'results', entry.resultId)
    try {
      let exists = false
      try {
        exists = (await getDocFromServer(ref)).exists()
      } catch (readErr) {
        // The read rule checks `resource.data.userId`, so reading a result
        // that does not exist is answered permission-denied rather than
        // "missing". That answer means "not there yet" here.
        if (readErr?.code !== 'permission-denied') throw readErr
      }
      if (exists) {
        removeFromOutbox(uid, entry.resultId)
        confirmed++
        continue
      }
      const completedAt = entry.savedAtMs ? Timestamp.fromMillis(entry.savedAtMs) : serverTimestamp()
      await setDoc(ref, { ...entry.payload, completedAt })
      removeFromOutbox(uid, entry.resultId)
      resent++
    } catch (e) {
      // Offline again: leave it for next time without counting it against the
      // retry limit. Anything else (a rules refusal) counts.
      if (e?.code !== 'unavailable') noteOutboxFailure(uid, entry.resultId, e?.code || e?.message)
    }
  }
  return { resent, confirmed }
}

// `strict` as in getQuizById.
export async function getResultById(resultId, { preferCache = false, strict = false } = {}) {
  try {
    const ref = doc(db, 'results', resultId)
    const snap = await (preferCache ? getDocPreferCache(ref) : getDoc(ref))
    return snap.exists() ? coerceResult({ id: snap.id, ...snap.data() }) : null
  } catch (e) { reportRead('getResultById', e); if (strict) throw e; return null }
}

export async function getUserResults(userId, limitCount = 20, { fromCache = false } = {}) {
  // Never issue this before auth resolves — the denial it earns is invisible
  // (the catch below returns []) and shows the learner an empty history for a
  // full account. See `canIssueUserRead`.
  if (!await canIssueUserRead(userId)) return []
  try {
    const read = fromCache ? getDocsFromCache : getDocs
    const snap = await read(query(collection(db, 'results'), where('userId', '==', userId), orderBy('completedAt', 'desc'), limit(limitCount)))
    return snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean)
  } catch (e) { reportRead('getUserResults', e); return [] }
}

export async function getWeaknessAnalysis(userId) {
  if (!await canIssueUserRead(userId)) return []
  try {
    const results = await getUserResults(userId, 50)
    const map = {}
    results.forEach(r => {
      // Same rule as extractWeakTopics: a result that states it came from a
      // mock paper is not evidence about the real examination, so it is not
      // pooled into topic weighting. A result with no paper behind it (the
      // ordinary CBC practice quiz) is unaffected.
      if (isMockPaperRecord(r)) return
      if (!r.topicScores) return
      Object.entries(r.topicScores).forEach(([topic, data]) => {
        map[topic] ??= { correct: 0, total: 0, subject: r.subject }
        map[topic].correct += data.correct ?? 0
        map[topic].total   += data.total   ?? 0
      })
    })
    return Object.entries(map)
      .map(([topic, d]) => ({ topic, subject: d.subject, percentage: d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0, correct: d.correct, total: d.total }))
      .sort((a, b) => a.percentage - b.percentage)
  } catch (e) { reportRead('getWeaknessAnalysis', e); return [] }
}

// Customer-scoped payment history. Firestore rule for /payments
// already permits read where userId == auth.uid, so this works
// straight from the client without a callable.
export async function getMyPayments(uid, { limit: limitCount = 20 } = {}) {
  if (!await canIssueUserRead(uid)) return []
  try {
    const snap = await getDocs(query(
      collection(db, 'payments'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(limitCount),
    ))
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch (e) {
    reportRead('getMyPayments', e)
    return []
  }
}
