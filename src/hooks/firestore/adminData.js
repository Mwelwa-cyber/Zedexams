/**
 * The admin and content-workflow path — every learner and teacher listing an
 * admin reads, the payment mutations, the grant/revoke tools and the approval
 * queue.
 *
 * ## Why the payment mutations live here and not with the payment engine
 *
 * They are Firestore writes an ADMIN performs (confirm, grant, revoke), not
 * plan arithmetic — `src/engines/payment-engine/` owns the plan table and this
 * module reads it. Keeping them beside the other admin queries is what stops a
 * learner-facing module from acquiring `PLANS` and the grant path by proximity,
 * which is how they ended up in the shared surface originally.
 *
 * Every function body is unchanged from `useFirestore`.
 */
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, writeBatch,
  query, where, orderBy, limit, startAfter, serverTimestamp, Timestamp,
  getCountFromServer, increment, runTransaction,
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { deleteLessonDoc } from '../../utils/deleteLessonDoc'
import { classifyOnPublish } from '../../utils/quizClassification.js'
import { coerceQuiz } from '../../shared/schemas/quiz.js'
import { coerceResult } from '../../shared/schemas/result.js'
import { normalizeSubject } from '../../config/curriculum.js'
import { PLANS } from '../../engines/payment-engine/subscriptionConfig.js'
import { resolveTermEnd } from '../../engines/payment-engine/subscriptionUpgrade.js'
import { seenOrThrow } from '../../shared/utils/liveRead.js'
import {
  ADMIN_QUERY_LIMIT, ADMIN_RECENT_WINDOW_DAYS, TEACHER_QUERY_LIMIT, reportRead,
} from './internal.js'

// Map a granted/confirmed plan id onto the teacher studio tier the usage
// meter reads (users.teacherPlan — see functions/teacherTools/usageMeter.js),
// which is a SEPARATE axis from subscriptionPlan/premium. Mirrors the
// server-side Lenco activation (functions/subscriptionActivation.js) so an
// admin-granted Pro/Max teacher gets studio quotas, not just premium content
// access. Returns {} for learner plans (which carry no `tier`).
function teacherTierFields(planId, expiryDate) {
  const tier = PLANS[planId]?.tier
  if (tier !== 'pro' && tier !== 'max') return {}
  return {
    teacherPlan: tier,
    teacherPlanExpiresAt: expiryDate ? Timestamp.fromDate(expiryDate) : null,
    teacherPlanActivatedAt: serverTimestamp(),
  }
}

// The payments page must tell "nothing there" from "could not read it", or an
// admin offline is told there is nobody waiting. A caller that can show a
// failure passes `{ throwOnError: true }`; every other caller keeps the empty
// fallback. Offline, Firestore answers a query from the device's own cache
// instead of failing, so for a strict caller a cached answer is a failure too.
function liveOnly(snap, { throwOnError = false } = {}) {
  if (throwOnError && snap.metadata?.fromCache) throw new Error('No connection to the server.')
  return snap
}

function readFailed(label, e, fallback, { throwOnError = false } = {}) {
  reportRead(label, e)
  if (throwOnError) throw e
  return fallback
}

export async function getAllQuizzes(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'quizzes'), orderBy('createdAt', 'desc'), limit(limitCount))), options)
    return snap.docs.map(d => coerceQuiz({ id: d.id, ...d.data() })).filter(Boolean)
  } catch (e) { return readFailed('getAllQuizzes', e, [], options) }
}

export async function getQuizzesByTeacher(teacherId, limitCount = TEACHER_QUERY_LIMIT) {
  try {
    const snap = await getDocs(query(collection(db, 'quizzes'), where('createdBy', '==', teacherId), orderBy('createdAt', 'desc'), limit(limitCount)))
    return snap.docs.map(d => coerceQuiz({ id: d.id, ...d.data() })).filter(Boolean)
  } catch (e) { reportRead('getQuizzesByTeacher', e); return [] }
}

export async function getAllLessons(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'lessons'), orderBy('createdAt', 'desc'), limit(limitCount))), options)
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { return readFailed('getAllLessons', e, [], options) }
}

// Repair a stray curriculum slug ("mathematics") to its display label on
// the way in. The lesson editor only offers labels today, so this is
// defensive against a future importer writing a slug — and keeps lessons
// consistent with the same normalization quizzes and notes apply.
function withNormalizedSubject(data) {
  if (data && typeof data === 'object' && 'subject' in data) {
    return { ...data, subject: normalizeSubject(data.subject) }
  }
  return data
}

export async function createLesson(data) {
  const ref = await addDoc(collection(db, 'lessons'), { ...withNormalizedSubject(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  return ref.id
}

export async function updateLesson(lessonId, data) {
  await updateDoc(doc(db, 'lessons', lessonId), { ...withNormalizedSubject(data), updatedAt: serverTimestamp() })
}

export async function deleteLesson(lessonId) {
  await deleteLessonDoc(lessonId)
}

export async function getResultsForQuiz(quizId, limitCount = ADMIN_QUERY_LIMIT) {
  try {
    const snap = await getDocs(query(collection(db, 'results'), where('quizId', '==', quizId), orderBy('completedAt', 'desc'), limit(limitCount)))
    return snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean)
  } catch (e) { reportRead('getResultsForQuiz', e); return [] }
}

/**
 * One learner's results, for an ADMIN looking at someone else's account.
 *
 * The learner-side `getUserResults` refuses any uid but the signed-in one
 * (`canIssueUserRead`) and returns [] — which on the admin learner profile
 * read as "No tests yet" for every learner on the platform. The rules allow
 * an admin this read. It THROWS on failure so the page can say the load
 * failed instead of showing an empty history.
 */
export async function getLearnerResultsForAdmin(userId, limitCount = ADMIN_QUERY_LIMIT) {
  const snap = liveOnly(await getDocs(query(collection(db, 'results'), where('userId', '==', userId), orderBy('completedAt', 'desc'), limit(limitCount))), { throwOnError: true })
  return snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean)
}

// { uid: profile } for these accounts, reading each person once. A profile that
// cannot be read is left out, never an error: a name is a detail on the row.
async function profilesFor(uids) {
  const profiles = {}
  await Promise.all([...new Set(uids.filter(Boolean))].map(async uid => {
    try {
      const snap = await getDoc(doc(db, 'users', uid))
      if (snap.exists()) profiles[uid] = snap.data()
    } catch (err) {
      console.warn('profilesFor: profile read failed for', uid, err)
    }
  }))
  return profiles
}

// Put the learner's name on results saved without one (older rows, and every
// Take a quiz run).
async function withLearnerNames(results) {
  const profiles = await profilesFor(results.filter(r => !r.userName).map(r => r.userId))
  return results.map(r => (r.userName || !profiles[r.userId])
    ? r
    : { ...r, userName: profiles[r.userId].displayName || profiles[r.userId].email || 'Learner' })
}

export async function getAllResults(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'results'), orderBy('completedAt', 'desc'), limit(limitCount))), options)
    return await withLearnerNames(snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean))
  } catch (e) { return readFailed('getAllResults', e, [], options) }
}

// Admin-page variant of getAllResults that filters server-side to the last
// ADMIN_RECENT_WINDOW_DAYS days. Reading 90 days of activity instead of the
// whole collection is the single biggest read-volume win on the admin
// dashboard; older results are still reachable via the reports section.
//
// It THROWS on failure (after reporting it), so the learners page can say the
// load failed instead of labelling everyone "No tests".
export async function getResultsInWindow(limitCount = ADMIN_QUERY_LIMIT, windowDays = ADMIN_RECENT_WINDOW_DAYS) {
  try {
    const since = Timestamp.fromMillis(Date.now() - windowDays * 24 * 60 * 60 * 1000)
    const snap = liveOnly(await getDocs(query(
      collection(db, 'results'),
      where('completedAt', '>=', since),
      orderBy('completedAt', 'desc'),
      limit(limitCount),
    )), { throwOnError: true })
    return snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean)
  } catch (e) { reportRead('getResultsInWindow', e); throw e }
}

// The one learner count: every admin page that says how many learners there
// are calls this. Suspended and deleted accounts are not in it, so it matches
// the rows on /admin/learners. THROWS on failure.
export async function countLearners() {
  const users = collection(db, 'users')
  const roles = USER_ROLE_SETS.learner
  const [learners, students, suspended, deleted] = (await Promise.all([
    getCountFromServer(query(users, where('role', '==', 'learner'))),
    getCountFromServer(query(users, where('role', '==', 'student'))),
    getCountFromServer(query(users, where('role', 'in', roles), where('status', '==', 'suspended'))),
    getCountFromServer(query(users, where('role', 'in', roles), where('status', '==', 'deleted'))),
  ])).map((agg) => agg.data().count)
  return Math.max(0, learners + students - suspended - deleted)
}

// The last 7 days against the 7 before: new accounts and payments of real
// money (free access an admin gave is not a payment). Null = could not load.
export async function getWeekOnWeek(now = Date.now()) {
  const week = 7 * 24 * 60 * 60 * 1000
  const at = (ms) => Timestamp.fromMillis(ms)
  const newAccounts = (from, to) => getCountFromServer(query(
    collection(db, 'users'), where('createdAt', '>=', at(from)), where('createdAt', '<', at(to)),
  )).then((agg) => agg.data().count)
  const failed = (e) => { reportRead('getWeekOnWeek', e); return [null, null] }
  const [accounts, payments] = await Promise.all([
    Promise.all([newAccounts(now - week, now), newAccounts(now - 2 * week, now - week)]).catch(failed),
    getDocs(query(
      collection(db, 'payments'),
      where('status', 'in', ['confirmed', 'successful']),
      where('confirmedAt', '>=', at(now - 2 * week)),
    )).then((snap) => {
      const paid = liveOnly(snap, { throwOnError: true }).docs.map((d) => d.data())
        .filter((p) => paymentMoneyZMW(p) > 0)
      const recent = paid.filter((p) => (p.confirmedAt?.toMillis?.() ?? 0) >= now - week).length
      return [recent, paid.length - recent]
    }).catch(failed),
  ])
  return { accounts, payments }
}

// Cheap dashboard counts via Firestore aggregation. Each call costs
// ~1 read regardless of collection size — use this instead of
// getAll*().length when you only need totals.
export async function getDashboardCounts() {
  try {
    const [lessonsAgg, quizzesAgg, learners, resultsAgg] = await Promise.all([
      getCountFromServer(collection(db, 'lessons')),
      getCountFromServer(collection(db, 'quizzes')),
      countLearners(),
      getCountFromServer(collection(db, 'results')),
    ])
    return {
      lessons: lessonsAgg.data().count,
      quizzes: quizzesAgg.data().count,
      learners,
      results: resultsAgg.data().count,
    }
  } catch (e) {
    reportRead('getDashboardCounts', e)
    // null, not 0: a failed read must not be shown as "no learners".
    return { lessons: null, quizzes: null, learners: null, results: null, failed: true }
  }
}

// It THROWS on failure, so the dashboard can say so instead of "No results yet".
export async function getRecentResults(limitCount = 8) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'results'), orderBy('completedAt', 'desc'), limit(limitCount))), { throwOnError: true })
    return await withLearnerNames(snap.docs.map(d => coerceResult({ id: d.id, ...d.data() })).filter(Boolean))
  } catch (e) { reportRead('getRecentResults', e); throw e }
}

export async function getAllUsers(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'users'), limit(limitCount))), options)
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { return readFailed('getAllUsers', e, [], options) }
}

// Role-scoped variant of getAllUsers. The Admin Learners page only renders
// learner/student rows but was pulling every user (admins, teachers,
// pending sign-ups …) and filtering client-side, which doubled the read
// count on a teacher-heavy tenant. Firestore's `in` accepts up to 30
// values so two roles fit comfortably.
export async function getAllLearners(limitCount = ADMIN_QUERY_LIMIT) {
  try {
    const snap = await getDocs(query(
      collection(db, 'users'),
      where('role', 'in', ['learner', 'student']),
      limit(limitCount),
    ))
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { reportRead('getAllLearners', e); return [] }
}

// ── Paged user listings ─────────────────────────────────────────────────────
// `getAllUsers` / `getAllLearners` above read ONE page of 200 in document-id
// order and stop, so on a platform with more accounts than that the admin
// lists showed an arbitrary 200 and called it everyone. These two let a page
// say how many accounts there are and fetch the rest on request.
//
// The cursor is the last document SNAPSHOT and the query carries no explicit
// orderBy: it pages in Firestore's implicit document-id order, which needs
// exactly the index the unpaged query already used. Ordering by `createdAt`
// instead would need a composite index per role filter and would silently
// drop every account that has no `createdAt`.
export const USER_ROLE_SETS = {
  learner: ['learner', 'student'],
  teacher: ['teacher'],
  admin: ['admin', 'superAdmin'],
}

function userRoleConstraints(roleSet) {
  const roles = USER_ROLE_SETS[roleSet]
  return roles ? [where('role', 'in', roles)] : []
}

/** One page of users. THROWS on failure — an empty list must mean empty. */
export async function getUsersPage({ roleSet = 'all', after = null, pageSize = ADMIN_QUERY_LIMIT } = {}) {
  const constraints = userRoleConstraints(roleSet)
  if (after) constraints.push(startAfter(after))
  constraints.push(limit(pageSize))
  const snap = seenOrThrow(await getDocs(query(collection(db, 'users'), ...constraints)))
  return {
    rows: snap.docs.map(d => ({ id: d.id, ...d.data() })),
    cursor: snap.docs.length ? snap.docs[snap.docs.length - 1] : after,
    // A short page read from this device is not the end of the list.
    done: snap.docs.length < pageSize && !snap.metadata?.fromCache,
    // Only what this device happens to hold: people in between are missing.
    fromDevice: Boolean(snap.metadata?.fromCache),
  }
}

/** How many accounts match. `null` when the count could not be read. */
export async function countUsers(roleSet = 'all') {
  try {
    const agg = await getCountFromServer(query(collection(db, 'users'), ...userRoleConstraints(roleSet)))
    return agg.data().count
  } catch (e) { reportRead('countUsers', e); return null }
}

// ── One learner's Daily Quiz and games activity ─────────────────────────────
// Quiz `results` are only one of the three things a learner does. Both of
// these THROW so the profile can say a section failed to load rather than
// reporting "never played".
export async function getLearnerDailyAttemptsForAdmin(uid, limitCount = 60) {
  const snap = await getDocs(query(collection(db, 'dailyAttempts'), where('uid', '==', uid), orderBy('date', 'desc'), limit(limitCount)))
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

// One learner's notes reading records (noteProgress), for the admin profile's
// day-by-day view. The rules let an admin `list` these when filtered on uid.
// Equality only, no orderBy, so no composite index is needed; the caller
// sorts. One doc per note, so the cap counts notes, not visits.
export async function getLearnerNoteProgressForAdmin(uid, limitCount = 200) {
  const snap = await getDocs(query(collection(db, 'noteProgress'), where('uid', '==', uid), limit(limitCount)))
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

export async function getLearnerGameScoresForAdmin(uid, limitCount = 60) {
  const snap = await getDocs(query(collection(db, 'scores'), where('userId', '==', uid), orderBy('playedAt', 'desc'), limit(limitCount)))
  const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
  // A score row carries only the game's id. The title is looked up once per
  // distinct game, best effort: a deleted game simply keeps its id.
  const titles = {}
  await Promise.all([...new Set(rows.map(r => r.gameId).filter(Boolean))].map(async (gameId) => {
    try {
      const g = await getDoc(doc(db, 'games', gameId))
      if (g.exists()) titles[gameId] = g.data().title || ''
    } catch { /* title is decoration */ }
  }))
  return rows.map(r => ({ ...r, gameTitle: titles[r.gameId] || '' }))
}

export async function updateUserRole(userId, role) {
  await updateDoc(doc(db, 'users', userId), { role })
}

export async function submitPaymentRequest(userId, displayName, email, plan, amountZMW, method, phoneNumber, transactionRef = '') {
  const ref = await addDoc(collection(db, 'payments'), {
    userId, displayName, email, plan, amountZMW, method, phoneNumber, transactionRef,
    status: 'pending', confirmedBy: null, confirmedAt: null, createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function getPendingPayments(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    // Oldest-first so the admin works the queue FIFO; the cap bounds the read
    // if a backlog builds. A backlog beyond ADMIN_QUERY_LIMIT is cleared by
    // processing the oldest and reloading. A payment held for a wrong amount is
    // here too: only an admin can finish it, and the buyer is told to wait.
    const snap = liveOnly(await getDocs(query(collection(db, 'payments'), where('status', 'in', ['pending', 'amount_mismatch']), orderBy('createdAt', 'asc'), limit(limitCount))), options)
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { return readFailed('getPendingPayments', e, [], options) }
}

export async function getAllPayments(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const snap = liveOnly(await getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(limitCount))), options)
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { return readFailed('getAllPayments', e, [], options) }
}

/** The next page of the same list. `after` is the row it stopped at. Throws. */
export async function getOlderPayments(after, limitCount = ADMIN_QUERY_LIMIT) {
  const from = await getDoc(doc(db, 'payments', after.id))
  const snap = liveOnly(await getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'), startAfter(from), limit(limitCount))), { throwOnError: true })
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

/**
 * Every payment of one person, by the email on it: the list above holds only the
 * newest, and somebody's payment may be older than that. One equality filter,
 * so it needs no composite index. Throws.
 */
export async function getPaymentsByEmail(email, limitCount = 100) {
  const snap = liveOnly(await getDocs(query(collection(db, 'payments'), where('email', '==', String(email).trim().toLowerCase()), limit(limitCount))), { throwOnError: true })
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
}

/**
 * The money a payment brought in. `amountZMW` is the price; an admin who
 * confirms a payment of the wrong amount records what really arrived.
 */
export function paymentMoneyZMW(payment) {
  return Number(payment?.amountReceivedZMW ?? payment?.amountZMW) || 0
}

function toDateValue(value) {
  if (!value) return null
  const d = value.toDate?.() ?? new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

const TOPUP_PLAN_ID = 'topup_generation'

// Mirrors preserveLifetime in functions/adminPaymentsCore.js: a lifetime
// account has no end date, so a dated grant or payment must not write one.
const TIER_RANK = { pro: 1, max: 2 }
function preserveLifetime(user, fields) {
  if (user?.subscriptionLifetime !== true || user.subscriptionExpiry) return fields
  const out = { ...fields, subscriptionExpiry: null, subscriptionLifetime: true }
  const endlessTier = user.teacherPlanExpiresAt ? 0 : TIER_RANK[user.teacherPlan] || 0
  if (fields.teacherPlan && endlessTier >= TIER_RANK[fields.teacherPlan]) {
    delete out.teacherPlan
    delete out.teacherPlanExpiresAt
    delete out.teacherPlanActivatedAt
  }
  return out
}

// The client twin of adminConfirmPayment (functions/adminPayments.js), used
// only when that function is not deployed. Same rules, and one transaction for
// the same reason: two confirms at once must not both add a paid period.
export async function confirmPayment(paymentId, userId, plan, durationDays, adminId, amountReceivedZMW = null) {
  const payRef = doc(db, 'payments', paymentId)
  await runTransaction(db, async (tx) => {
    const paySnap = await tx.get(payRef)
    const pay = paySnap.data() || {}
    if (pay.status === 'successful' || pay.status === 'confirmed') return
    // Credit the child on a payment a guardian made for one, else the payer.
    const userRef = doc(db, 'users', String(pay.beneficiaryUid || '').trim() || userId)
    const userSnap = await tx.get(userRef)
    const user = userSnap.data() || {}

    if (plan === TOPUP_PLAN_ID) {
      // A top-up buys one generation, never a plan (functions/plans.js).
      tx.update(userRef, {
        generationCredits: increment(1),
        generationCreditsUpdatedAt: serverTimestamp(),
        lastTopUpAt: serverTimestamp(),
      })
    } else {
      // Same expiry rule as resolveConfirmExpiry in functions/adminPaymentsCore.js.
      const current = toDateValue(user.subscriptionExpiry) || toDateValue(user.teacherPlanExpiresAt)
      const expiry = toDateValue(pay.grantExpiryAt) ||
        (pay.isUpgrade === true
          ? toDateValue(pay.intendedExpiry) || current || new Date()
          : resolveTermEnd({ user, planId: plan, days: durationDays }))
      tx.update(userRef, preserveLifetime(user, {
        plan: 'premium',
        premium: true,
        isPremium: true,
        paymentStatus: 'active',
        subscriptionStatus: 'active',
        premiumActivatedAt: serverTimestamp(),
        subscriptionPlan: plan,
        subscriptionExpiry: Timestamp.fromDate(expiry),
        subscriptionActivatedBy: adminId,
        subscriptionActivatedAt: serverTimestamp(),
        subscriptionProvider: 'manual_override',
        subscriptionPaymentId: paymentId,
        ...teacherTierFields(plan, expiry),
      }))
    }
    tx.update(payRef, {
      status: 'confirmed',
      mtnStatus: 'MANUAL_OVERRIDE',
      reason: '',
      confirmedBy: adminId,
      confirmedAt: serverTimestamp(),
      ...(amountReceivedZMW == null ? {} : { amountReceivedZMW }),
    })
  })
}

export async function rejectPayment(paymentId, adminId, reason = '') {
  await updateDoc(doc(db, 'payments', paymentId), {
    status: 'rejected',
    mtnStatus: 'MANUAL_REJECTED',
    reason: String(reason || '').trim() || 'Rejected by admin.',
    confirmedBy: adminId,
    confirmedAt: serverTimestamp(),
  })
}

export async function grantPremium(userId, plan, durationDays, adminId) {
  const userRef = doc(db, 'users', userId)
  const user = (await getDoc(userRef)).data() || {}
  // Granted days go on top of the days already held, as on the server.
  const expiry = durationDays === 0 ? null : resolveTermEnd({ user, planId: plan, days: durationDays })
  const fields = {
    plan: 'premium',
    premium: true,
    isPremium: true,
    paymentStatus: 'active',
    subscriptionStatus: 'active',
    premiumActivatedAt: serverTimestamp(),
    subscriptionPlan: plan,
    subscriptionExpiry: expiry ? Timestamp.fromDate(expiry) : null,
    // Explicit lifetime/comp grant marker. hasPremiumAccess() now fails
    // closed on a missing expiry UNLESS this is true, so durationDays === 0
    // (no expiry) must record the intent rather than rely on null meaning
    // "forever".
    subscriptionLifetime: durationDays === 0,
    subscriptionActivatedBy: adminId,
    subscriptionActivatedAt: serverTimestamp(),
    subscriptionProvider: 'manual_grant',
    ...teacherTierFields(plan, expiry),
  }
  await updateDoc(userRef, durationDays === 0 ? fields : preserveLifetime(user, fields))
}

// Admin "Grant access" flow — looks up a user by email, then activates
// their subscription AND writes a payment doc in one batch so the
// dashboard's today's-revenue / activations / CSV-export queries have a
// row to aggregate. Returns { ok, userId, displayName } or throws.
// Quick admin-side email → user lookup. Returns the matched user
// doc (with id), or null when the server says there is none. A failed read
// THROWS: "no account" and "could not check" are different answers. Used by the Grant Access form to preview
// the customer's current subscription / phone-on-file before the
// admin commits to a grant, so they catch "wrong email" / "user
// hasn't signed up yet" before filling out the rest of the form.
export async function findUserByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail) return null
  try {
    const snap = seenOrThrow(await getDocs(query(
      collection(db, 'users'),
      where('email', '==', cleanEmail),
      limit(1),
    )))
    if (snap.empty) return null
    const userDoc = snap.docs[0]
    return { id: userDoc.id, ...userDoc.data() }
  } catch (e) {
    reportRead('findUserByEmail', e)
    throw e
  }
}

/** The same preview for a link that already names the person. Throws on a failed read. */
export async function findUserById(uid) {
  const snap = await getDoc(doc(db, 'users', uid))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

// The client twin of adminGrantPremium with `payment` (functions/adminPayments.js),
// used only when that function is not deployed. `free` files the record at K0.
export async function grantAccessByEmail({ email, planId, durationDays, paymentReference = '', phoneNumber = '', adminId, free = false, amountZMW = null }) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail) throw new Error('Email is required.')
  const plan = PLANS[planId]
  if (!plan) throw new Error(`Unknown plan: ${planId}`)
  const days = Number(durationDays || plan.durationDays || 30)
  const cleanPhone = String(phoneNumber || '').trim()

  const userSnap = await getDocs(
    query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1))
  )
  if (userSnap.empty) {
    throw new Error(`No account found for ${cleanEmail}. Ask the customer to sign up first.`)
  }
  const userDoc = userSnap.docs[0]
  const userId = userDoc.id
  const userData = userDoc.data() || {}
  // Mirrors grantPlanProblem in functions/adminPaymentsCore.js: the studios
  // read teacherPlan, which only a Pro or Max plan sets.
  if (userData.role === 'teacher' && !plan.tier) {
    throw new Error('This is a teacher account. Choose a Teacher Pro or Max plan.')
  }

  // Stack onto an existing active subscription. A customer who renews
  // early shouldn't lose the days they've already paid for; the old
  // MoMo `markPaymentSuccessful` flow did the same thing. When the
  // current expiry is in the past (or absent), start fresh from
  // today. A change of teacher tier carries the unused days over at their
  // value (resolveTermEnd), the same rule a normal payment follows.
  const expiry = resolveTermEnd({ user: userData, planId, days })

  // The payment and the plan it pays for are written together: a receipt with no
  // access, or a retry that files the payment twice, must not be possible.
  const batch = writeBatch(db)
  const paymentRef = doc(collection(db, 'payments'))
  batch.set(paymentRef, {
    userId,
    displayName: userData.displayName || '',
    email: cleanEmail,
    userRole: userData.role || 'learner',
    planId,
    planName: plan.name,
    amountZMW: free ? 0 : amountZMW ?? plan.priceZMW ?? 0,
    planPriceZMW: plan.priceZMW || 0,
    durationDays: days,
    currency: 'ZMW',
    provider: 'manual_grant',
    source: free ? 'admin_grant' : 'paid_outside',
    method: free ? 'free' : 'outside_the_site',
    paymentReference: String(paymentReference || '').trim(),
    status: 'confirmed',
    confirmedBy: adminId,
    confirmedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  })

  const userUpdate = {
    plan: 'premium',
    premium: true,
    isPremium: true,
    paymentStatus: 'active',
    subscriptionStatus: 'active',
    premiumActivatedAt: serverTimestamp(),
    subscriptionPlan: planId,
    subscriptionExpiry: Timestamp.fromDate(expiry),
    subscriptionActivatedBy: adminId,
    subscriptionActivatedAt: serverTimestamp(),
    subscriptionProvider: 'manual_grant',
    subscriptionPaymentId: paymentRef.id,
    // Reset the reminder cooldown so the next near-expiry window is
    // eligible to send a renewal nudge to this customer.
    expiryReminderSentAt: null,
    ...teacherTierFields(planId, expiry),
  }
  if (cleanPhone) {
    userUpdate.subscriptionPhoneNumber = cleanPhone
  }
  batch.update(doc(db, 'users', userId), preserveLifetime(userData, userUpdate))
  await batch.commit()

  return {
    ok: true,
    userId,
    displayName: userData.displayName || cleanEmail,
    expiry,
  }
}

// Today's revenue + activation count. Counts manual grants and any
// legacy MoMo successes confirmed since 00:00 local time. Two reads
// (count + small doc fetch) keeps the dashboard cheap.
function todayPaymentsQuery() {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  return query(
    collection(db, 'payments'),
    where('status', 'in', ['confirmed', 'successful']),
    where('confirmedAt', '>=', Timestamp.fromDate(startOfToday)),
  )
}

export async function getTodayPaymentStats(options) {
  try {
    const snap = liveOnly(await getDocs(todayPaymentsQuery()), options)
    let revenue = 0
    snap.docs.forEach((d) => {
      revenue += paymentMoneyZMW(d.data())
    })
    return { activations: snap.size, revenue }
  } catch (e) {
    return readFailed('getTodayPaymentStats', e, { activations: 0, revenue: 0 }, options)
  }
}

// Every payment behind today's tiles, for the sales export. Always strict: a
// CSV that is short, or empty because the read failed, is a wrong sales record.
export async function getTodayConfirmedPayments() {
  const strict = { throwOnError: true }
  try {
    const snap = liveOnly(await getDocs(todayPaymentsQuery()), strict)
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch (e) {
    return readFailed('getTodayConfirmedPayments', e, [], strict)
  }
}

/** Every payment confirmed from `from` up to (not including) `to`, for the sales export. Strict, as above. */
export async function getConfirmedPaymentsBetween(from, to) {
  const snap = liveOnly(await getDocs(query(
    collection(db, 'payments'),
    where('status', 'in', ['confirmed', 'successful']),
    where('confirmedAt', '>=', Timestamp.fromDate(from)),
    where('confirmedAt', '<', Timestamp.fromDate(to)),
  )), { throwOnError: true })
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// How many people have a plan right now: an end date still to come, or a
// lifetime account (which has none). The `premium` flag alone is not that: it
// stays on after a plan has ended. Admins are left out; they are not customers.
export async function getActivePremiumCount(options) {
  try {
    const now = new Date()
    const users = collection(db, 'users')
    const [dated, lifetime, admins] = await Promise.all([
      getCountFromServer(query(users, where('subscriptionExpiry', '>', Timestamp.fromDate(now)))),
      getCountFromServer(query(users, where('subscriptionLifetime', '==', true), where('subscriptionExpiry', '==', null))),
      getDocs(query(users, where('role', 'in', USER_ROLE_SETS.admin), limit(ADMIN_QUERY_LIMIT))),
    ])
    const adminsWithPlan = liveOnly(admins, options).docs.filter((d) => {
      const u = d.data() || {}
      const expiry = toDateValue(u.subscriptionExpiry)
      return expiry ? expiry > now : u.subscriptionLifetime === true && u.subscriptionExpiry === null
    }).length
    return Math.max(0, dated.data().count + lifetime.data().count - adminsWithPlan)
  } catch (e) {
    return readFailed('getActivePremiumCount', e, 0, options)
  }
}

/** People whose plan ends within `days`, soonest first. Admins left out. Throws. */
export async function getPlansEndingWithin(days = 7) {
  const now = new Date()
  const snap = liveOnly(await getDocs(query(
    collection(db, 'users'),
    where('subscriptionExpiry', '>', Timestamp.fromDate(now)),
    where('subscriptionExpiry', '<=', Timestamp.fromDate(new Date(now.getTime() + days * 86400000))),
    orderBy('subscriptionExpiry', 'asc'),
    limit(ADMIN_QUERY_LIMIT),
  )), { throwOnError: true })
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((u) => !USER_ROLE_SETS.admin.includes(u.role))
}

// Per-day revenue + activation count for the admin dashboard. Reads
// every confirmed/successful payment from the last `days` days and
// buckets client-side. The status-in + confirmedAt range combination
// REQUIRES the (status ASC, confirmedAt ASC) composite index in
// firestore.indexes.json — without it this query throws, the catch
// below returns zeroed buckets, and the revenue chart silently reads
// K0. Cheap at the volume we expect (~tens of payments/day); revisit
// when daily volume gets into the hundreds.
export async function getRevenueByDay(days = 7, options) {
  const buckets = []
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(startOfToday)
    d.setDate(d.getDate() - i)
    buckets.push({ date: d, revenue: 0, activations: 0 })
  }
  const windowStart = new Date(startOfToday)
  windowStart.setDate(windowStart.getDate() - (days - 1))
  try {
    const snap = liveOnly(await getDocs(query(
      collection(db, 'payments'),
      where('status', 'in', ['confirmed', 'successful']),
      where('confirmedAt', '>=', Timestamp.fromDate(windowStart)),
    )), options)
    snap.docs.forEach((doc) => {
      const data = doc.data() || {}
      const ts = data.confirmedAt?.toDate?.() ?? (data.confirmedAt ? new Date(data.confirmedAt) : null)
      if (!ts) return
      const dayKey = new Date(ts); dayKey.setHours(0, 0, 0, 0)
      const bucket = buckets.find((b) => b.date.getTime() === dayKey.getTime())
      if (!bucket) return
      bucket.revenue += paymentMoneyZMW(data)
      bucket.activations += 1
    })
    return buckets
  } catch (e) {
    return readFailed('getRevenueByDay', e, buckets, options)
  }
}

export async function getRecentConfirmedPayments(limitCount = 25, options) {
  try {
    const snap = liveOnly(await getDocs(query(
      collection(db, 'payments'),
      where('status', 'in', ['confirmed', 'successful']),
      orderBy('confirmedAt', 'desc'),
      limit(limitCount),
    )), options)
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch (e) {
    return readFailed('getRecentConfirmedPayments', e, [], options)
  }
}

export async function revokePremium(userId) {
  // Mirrors buildRevokeFields in functions/adminPaymentsCore.js exactly — see
  // there for why the lifetime and teacher-tier fields must be cleared too.
  await updateDoc(doc(db, 'users', userId), {
    subscriptionLifetime: false,
    teacherPlan: null,
    teacherPlanExpiresAt: null,
    // teacherPlanActivatedAt is kept on purpose: it is the "has paid before"
    // marker that stops a revoked teacher claiming a fresh trial.
    plan: 'free',
    premium: false,
    isPremium: false,
    paymentStatus: 'inactive',
    subscriptionStatus: 'inactive',
    premiumActivatedAt: null,
    subscriptionPlan: 'free',
    subscriptionExpiry: null,
    subscriptionActivatedBy: null,
    subscriptionActivatedAt: null,
    subscriptionProvider: null,
    subscriptionPaymentId: null,
  })
}

export async function getPendingApprovals(limitCount = ADMIN_QUERY_LIMIT, options) {
  try {
    const [qSnap, lSnap] = await Promise.all([
      getDocs(query(collection(db, 'quizzes'), where('status', '==', 'pending'), orderBy('submittedAt', 'desc'), limit(limitCount))),
      getDocs(query(collection(db, 'lessons'), where('status', '==', 'pending'), orderBy('submittedAt', 'desc'), limit(limitCount))),
    ])
    liveOnly(qSnap, options); liveOnly(lSnap, options)
    const items = [
      ...qSnap.docs.map(d => ({ id: d.id, contentType: 'quiz',   ...d.data() })),
      ...lSnap.docs.map(d => ({ id: d.id, contentType: 'lesson', ...d.data() })),
    ].sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0))
    const profiles = await profilesFor(items.map(item => item.createdBy))
    return items.map(item => ({
      ...item,
      authorName: profiles[item.createdBy]?.displayName || profiles[item.createdBy]?.email || '',
    }))
  } catch (e) { return readFailed('getPendingApprovals', e, [], options) }
}

function _approvalCol(contentType) {
  if (contentType === 'quiz')   return 'quizzes'
  if (contentType === 'lesson') return 'lessons'
  throw new Error(`Unknown contentType: ${contentType}`)
}

export async function submitForApproval(contentType, id) {
  await updateDoc(doc(db, _approvalCol(contentType), id), { status: 'pending', submittedAt: serverTimestamp() })
}

export async function withdrawFromApproval(contentType, id) {
  await updateDoc(doc(db, _approvalCol(contentType), id), { status: 'draft', submittedAt: null })
}

// `item` is the row being approved. A quiz must be given its type as it goes
// live, by the one shared rule, or it is published where no learner can find it.
export async function approveContent(contentType, id, adminId, item = {}) {
  await updateDoc(doc(db, _approvalCol(contentType), id), {
    status: 'published', isPublished: true,
    ...(contentType === 'quiz' ? classifyOnPublish({
      currentQuizType: item.quizType, examOnly: item.examOnly, questionCount: item.questionCount,
    }) : {}),
    approvedBy: adminId, approvedAt: serverTimestamp(),
  })
}

export async function rejectContent(contentType, id, adminId, reason = '') {
  await updateDoc(doc(db, _approvalCol(contentType), id), {
    status: 'rejected', isPublished: false,
    rejectionReason: reason, rejectedBy: adminId, rejectedAt: serverTimestamp(),
  })
}
