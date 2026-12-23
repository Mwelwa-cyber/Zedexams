/**
 * src/features/dailyQuiz/services/dailyQuizService.js
 *
 * THE ONE CLIENT READ PATH for the daily quiz.
 *
 * Every surface that shows the daily quiz — Home's card, the runner, the
 * weekly board — comes through here, and nothing anywhere reads the
 * `dailyQuizzes` collection directly. It could not, in fact:
 * `firestore.rules` denies every client read of it, so this module and the
 * `getTodaysQuiz` callable behind it are the only way in.
 *
 * That closure is the whole point. The bug this feature replaces was two
 * readers of one daily quiz, one of them not grade-filtered — Home reported
 * "no quiz today" while another surface served a Grade 4 quiz to a Grade 6
 * learner. Two readers of one collection will always drift; the fix is not
 * to make the second one careful, it is to delete it.
 *
 * The learner's GRADE is never sent. The server reads it from their profile,
 * because a client-supplied grade is exactly how a learner ends up on
 * another grade's quiz.
 */
import { getFunctions, httpsCallable } from 'firebase/functions'
import {
  collection, doc, getCountFromServer, getDoc, getDocs, query, orderBy, limit, where,
} from 'firebase/firestore'
import app, { auth, db } from '../../../firebase/config'
// Re-exported, never re-implemented — see the mirror note on weekIdFor.
export { weekIdFor } from '../lib/dailyQuizCore'

// Same region as every other callable in the project (functions/index.js).
const fns = getFunctions(app, 'us-central1')

// A bounded wait. The SDK's default is 70 seconds, and Home's card shows
// "Loading…" for every one of them; a learner on a slow phone line has given
// up long before that. Twenty seconds covers a cold server start, and the
// card retries once on its own before it says it could not load.
export const TODAYS_QUIZ_TIMEOUT_MS = 20_000
const getTodaysQuizCallable = httpsCallable(fns, 'getTodaysQuiz', { timeout: TODAYS_QUIZ_TIMEOUT_MS })
const answerCallable = httpsCallable(fns, 'answerDailyQuizQuestion')
const issueWidgetKeyCallable = httpsCallable(fns, 'issueQuizWidgetKey')

/**
 * The last `getTodaysQuiz` call, kept so the quiz page can open on what
 * Home's card has just loaded instead of asking the server again. Only a
 * caller that passes `maxAgeMs` reuses a finished one; any recorded answer
 * clears it, so a copy taken before an answer is never shown after it.
 */
let recent = null

/** Forget the kept copy (an answer was recorded, or the user changed). */
export function forgetTodaysQuiz() {
  recent = null
}

/**
 * Today's quiz for the signed-in learner.
 *
 * Returns `{ date, grade, ranked, questions, alreadyPlayed, result, ... }`.
 * The questions carry NO answer key — correct answers stay on the server
 * until the attempt has been marked.
 *
 * The server self-heals a missing document, so a successful call always
 * carries either a ranked quiz or a labelled practice set. A THROW here
 * means the call itself failed, which the card renders as "we could not
 * load it" — never as "there is no quiz".
 *
 * `maxAgeMs` lets a caller reuse a result fetched in the last few moments
 * (the quiz page, opened from Home's card). The default, 0, always asks the
 * server, except that a call already on its way is joined rather than doubled.
 */
export async function getTodaysQuiz({ maxAgeMs = 0 } = {}) {
  const uid = auth?.currentUser?.uid || null
  const now = Date.now()
  const last = recent
  if (last && last.uid === uid) {
    // A call already on its way is always worth joining: Home's card asks as
    // the learner taps through to the quiz, and a second call would make
    // them wait for the server twice for the same five questions.
    if (!last.settled) return last.promise
    if (maxAgeMs > 0 && now - last.at <= maxAgeMs) return last.promise
  }
  const entry = { uid, at: now, settled: false, promise: null }
  entry.promise = getTodaysQuizCallable()
    .then((res) => {
      entry.settled = true
      entry.at = Date.now()
      return res?.data || null
    })
    .catch((err) => {
      // A failure is never reused — the next ask goes to the server.
      if (recent === entry) recent = null
      throw err
    })
  recent = entry
  return entry.promise
}

/**
 * Wake the marking function while the learner reads the intro.
 *
 * Each callable is its own server, and one that has been idle starts cold —
 * several seconds the learner would otherwise spend on "Marking…" after
 * their first tap. This sends an empty request: the server checks who is
 * asking and refuses it for having no question, which is enough to have it
 * running. Nothing is recorded and the refusal is ignored.
 */
export function warmDailyQuizMarker() {
  answerCallable({}).catch(() => {})
}

/**
 * Record ONE answer and get the feedback for it.
 *
 * A SCORE IS NEVER SENT — only the chosen option. The server marks it
 * against a key this client has never seen, so there is nothing here to
 * forge, and it returns the verdict plus the one-line explanation for that
 * question alone. Nothing about the other four comes back until they are
 * answered too.
 *
 * The attempt FINALISES on the last answer: the response then also carries
 * `finalised: true` and the whole `result`, so there is no separate submit
 * call to lose halfway through.
 */
export async function answerDailyQuizQuestion({ questionId, chosen, elapsedMs }) {
  // Whatever happens next, a copy of today's quiz taken before this answer
  // is out of date: Home must not show "not played" from it.
  forgetTodaysQuiz()
  const res = await answerCallable({ questionId, chosen, elapsedMs })
  return res?.data || null
}

/**
 * The weekly leaderboard for a grade.
 *
 * This one IS a direct Firestore read, and deliberately: leaderboard entries
 * are a public ranking carrying only a display name and a score, the rules
 * scope them to the learner's own grade, and routing a board refresh through
 * a callable would cost a cold start for data that is already safe to read.
 * The daily quiz DOCUMENT is what must never be client-readable — not the
 * board derived from attempts against it.
 */
export async function getWeeklyBoard({ grade, weekId, max = 50 }) {
  if (!grade || !weekId) return []
  const snap = await getDocs(query(
    collection(db, 'leaderboards', String(grade), 'weeks', String(weekId), 'entries'),
    orderBy('points', 'desc'),
    limit(max),
  ))
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
}

/** The signed-in learner's own row, for the "you" line under the top five. */
export async function getMyWeekEntry({ grade, weekId, uid }) {
  if (!grade || !weekId || !uid) return null
  const snap = await getDoc(
    doc(db, 'leaderboards', String(grade), 'weeks', String(weekId), 'entries', String(uid)),
  )
  return snap.exists() ? { uid: snap.id, ...snap.data() } : null
}

/**
 * How many learners have more points this week, for a learner outside the
 * fetched rows. Null when the count fails: an unknown place is not a place.
 */
export async function countAheadOnBoard({ grade, weekId, points }) {
  if (!grade || !weekId) return null
  try {
    const snap = await getCountFromServer(query(
      collection(db, 'leaderboards', String(grade), 'weeks', String(weekId), 'entries'),
      where('points', '>', Number(points) || 0),
    ))
    return snap.data().count || 0
  } catch (err) {
    console.warn('daily quiz rank count failed', err?.code || err?.message)
    return null
  }
}

/**
 * A key for the Android "Question of the day" widget, which reads and answers
 * Today's Quiz while the app is closed and so cannot use this app's sign-in.
 * Returns `{ key, expiresAt, reissueAfterDays }`. The server keeps only the
 * key's hash; the key itself goes straight to the widget and nowhere else.
 */
export async function issueQuizWidgetKey() {
  const res = await issueWidgetKeyCallable()
  return res?.data || null
}
