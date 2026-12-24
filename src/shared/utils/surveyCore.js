/**
 * Pure rules for in-app surveys — the short questionnaires an admin writes in
 * Admin › Inbox › Surveys and learners and/or teachers answer in a pop-up.
 * Kept free of React, Firebase and the DOM so it tests under plain `node`
 * (surveyCore.test.js → npm run test:survey-core).
 *
 *   surveys/{surveyId}                    the survey (admin-written)
 *   surveyResponses/{surveyId}_{uid}      one answer set per person per survey
 *
 * WHEN the pop-up shows was the owner's call (2026-12-14): not on opening the
 * app, but once someone has been using it for more than three minutes, and
 * at most twice per survey. "Using" means the tab was in view; a phone left
 * on the table with the app in the background does not count. A survey is
 * never put over a quiz, exam or game in progress — if the three minutes run
 * out there, it waits for the next ordinary screen.
 *
 * Many learners are children, so a survey asks about the APP, never about the
 * person: there is no name, email or phone question type, the answer stores
 * only the account's role, and the free-text box tells them not to write
 * their name or number.
 */

/** Visible time in the app before a survey may appear. */
export const SURVEY_ACTIVE_MS = 3 * 60 * 1000

/** How many times one survey may be put in front of one person. */
export const SURVEY_MAX_SHOWS = 2

/**
 * The second showing waits for a later visit, not the next minute: someone
 * who closed it once should get a day before being asked again.
 */
export const SURVEY_REPEAT_GAP_MS = 20 * 60 * 60 * 1000

export const SURVEY_MAX_QUESTIONS = 8
export const SURVEY_MAX_OPTIONS = 6
export const SURVEY_TEXT_MAX = 500
export const SURVEY_TITLE_MAX = 120
export const SURVEY_INTRO_MAX = 300
export const SURVEY_QUESTION_MAX = 200
export const SURVEY_OPTION_MAX = 80

export const SURVEY_AUDIENCES = Object.freeze(['learners', 'teachers', 'both'])
export const SURVEY_AUDIENCE_LABELS = Object.freeze({
  learners: 'Learners',
  teachers: 'Teachers',
  both: 'Learners and teachers',
})

export const SURVEY_STATUSES = Object.freeze(['active', 'closed'])

/**
 * Question types. `rating` is 1–5 (faces), `choice` picks one option, `text`
 * is a short free answer. Question ids are fixed slots q1…q8 because the
 * Firestore rules validate each answer by name.
 */
export const SURVEY_QUESTION_TYPES = Object.freeze(['rating', 'choice', 'text'])
export const SURVEY_QUESTION_TYPE_LABELS = Object.freeze({
  rating: 'Rating (1 to 5)',
  choice: 'Pick one',
  text: 'Short answer',
})
export const SURVEY_RATING_LABELS = Object.freeze([
  'Very bad', 'Bad', 'Okay', 'Good', 'Very good',
])
export const SURVEY_QUESTION_IDS = Object.freeze(
  Array.from({ length: SURVEY_MAX_QUESTIONS }, (_, i) => `q${i + 1}`),
)

/** The questions a new survey starts with — what the owner asked to learn. */
export function starterQuestions() {
  return [
    { id: 'q1', type: 'rating', text: 'How are you finding ZedExams?' },
    { id: 'q2', type: 'text', text: 'What should we improve?' },
  ]
}

/** Analytics event names. */
export const SURVEY_EVENTS = Object.freeze({
  shown: 'survey_shown',
  submitted: 'survey_submitted',
  dismissed: 'survey_dismissed',
})

/** Firestore id of one person's answer to one survey. */
export function surveyResponseId(surveyId, uid) {
  return `${surveyId}_${uid}`
}

/** The role a response is filed under, or null for accounts surveys skip. */
export function surveyRoleFor({ isLearner, isTeacher, isAdmin } = {}) {
  // Admins write surveys; they are never asked to answer one, even while
  // previewing the learner or teacher view.
  if (isAdmin) return null
  if (isTeacher) return 'teacher'
  if (isLearner) return 'learner'
  return null
}

export function audienceIncludes(audience, role) {
  if (role !== 'learner' && role !== 'teacher') return false
  if (audience === 'both') return true
  if (audience === 'learners') return role === 'learner'
  if (audience === 'teachers') return role === 'teacher'
  return false
}

// Quiz, exam and game screens, where a pop-up would cost someone their
// concentration or their timer. Admin pages are listed too: admins are
// already skipped by role, and this keeps a preview from ever landing there.
const QUIET_EXACT = new Set([
  '/', '/welcome', '/login', '/register', '/auth/action', '/daily',
  '/pricing', '/plans', '/teachers', '/privacy', '/terms', '/status',
  '/my-subscription', '/teacher/subscription', '/setup', '/verify-email',
])
const QUIET_PREFIXES = [
  '/admin', '/quiz/', '/exam/', '/exam-results', '/games/play', '/games/duel',
  '/games/daily', '/papers/', '/topics/', '/share/', '/parent/', '/guardian',
  '/for-guardians', '/ask-a-grown-up', '/auth/', '/timetable/pdf',
]
// Full-screen teacher studios (their own bottom bar; a teacher mid-paper).
const QUIET_PATTERN =
  /^\/teacher\/(assessment-papers|test-papers|assessments|exam-papers|lesson-plans)\/(new|[^/]+\/edit)\/?$/

/** True on screens where a survey must not appear. */
export function isSurveyQuietPath(pathname) {
  if (!pathname || typeof pathname !== 'string') return true
  if (QUIET_EXACT.has(pathname)) return true
  if (QUIET_PREFIXES.some((p) => pathname.startsWith(p))) return true
  return QUIET_PATTERN.test(pathname)
}

/**
 * What this device remembers about one survey for one person:
 * { shows: number, lastShownAt: ms|null, done: boolean }.
 * Anything unreadable is treated as "never shown".
 */
export function parseSeen(raw) {
  if (!raw) return { shows: 0, lastShownAt: null, done: false }
  let v = raw
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw) } catch { return { shows: 0, lastShownAt: null, done: false } }
  }
  if (!v || typeof v !== 'object') return { shows: 0, lastShownAt: null, done: false }
  const shows = Number.isInteger(v.shows) && v.shows > 0 ? v.shows : 0
  const lastShownAt = Number.isFinite(v.lastShownAt) ? v.lastShownAt : null
  return { shows, lastShownAt, done: v.done === true }
}

/** localStorage key for parseSeen's record. */
export function seenStorageKey(uid, surveyId) {
  return `zedexams:survey:${uid}:${surveyId}`
}

/** May this survey be shown to someone whose device record is `seen`? */
export function canShowAgain(seen, nowMs) {
  const s = parseSeen(seen)
  if (s.done) return false
  if (s.shows >= SURVEY_MAX_SHOWS) return false
  if (s.shows === 0) return true
  if (!Number.isFinite(nowMs)) return false
  if (s.lastShownAt == null) return true
  return nowMs - s.lastShownAt >= SURVEY_REPEAT_GAP_MS
}

/** The record after a showing. */
export function markShown(seen, nowMs) {
  const s = parseSeen(seen)
  return { ...s, shows: s.shows + 1, lastShownAt: nowMs }
}

/** The record once answered — never shown again. */
export function markDone(seen) {
  return { ...parseSeen(seen), done: true }
}

/** Has the person been in the app (tab in view) long enough? */
export function activeLongEnough(activeMs) {
  return Number.isFinite(activeMs) && activeMs >= SURVEY_ACTIVE_MS
}

/**
 * Of the active surveys, the one to show now: meant for this role, a valid
 * survey, not answered, and allowed again on this device. Oldest first, so
 * two open surveys are taken in the order they were sent.
 */
export function pickSurvey({ surveys, role, answeredIds = [], seenById = {}, nowMs } = {}) {
  if (!Array.isArray(surveys) || !role) return null
  const answered = new Set(answeredIds)
  const ordered = [...surveys].sort((a, b) => (toMs(a.createdAt) ?? 0) - (toMs(b.createdAt) ?? 0))
  for (const s of ordered) {
    if (!s || !s.id || s.status !== 'active') continue
    if (!audienceIncludes(s.audience, role)) continue
    if (answered.has(s.id)) continue
    if (!Array.isArray(s.questions) || cleanQuestions(s.questions).length === 0) continue
    if (!canShowAgain(seenById[s.id], nowMs)) continue
    return s
  }
  return null
}

/** Firestore Timestamp | Date | ms | ISO string | null → ms | null. */
export function toMs(value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isNaN(t) ? null : t
  }
  if (typeof value === 'string') {
    const t = Date.parse(value)
    return Number.isNaN(t) ? null : t
  }
  if (typeof value.toMillis === 'function') {
    try { return value.toMillis() } catch { return null }
  }
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return null
}

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Questions as they will be saved: known types only, trimmed, empty ones
 * dropped, ids renumbered q1… in order, choices de-duplicated.
 */
export function cleanQuestions(questions) {
  if (!Array.isArray(questions)) return []
  const out = []
  for (const q of questions) {
    if (out.length >= SURVEY_MAX_QUESTIONS) break
    if (!q || !SURVEY_QUESTION_TYPES.includes(q.type)) continue
    const text = clip(q.text, SURVEY_QUESTION_MAX)
    if (!text) continue
    const item = { id: SURVEY_QUESTION_IDS[out.length], type: q.type, text }
    if (q.type === 'choice') {
      const seen = new Set()
      const options = []
      for (const o of Array.isArray(q.options) ? q.options : []) {
        const t = clip(o, SURVEY_OPTION_MAX)
        if (!t || seen.has(t.toLowerCase())) continue
        seen.add(t.toLowerCase())
        options.push(t)
        if (options.length >= SURVEY_MAX_OPTIONS) break
      }
      if (options.length < 2) continue
      item.options = options
    }
    out.push(item)
  }
  return out
}

/**
 * Check an admin's draft. Returns { ok, errors, survey } where `survey` is
 * the cleaned record to save (without timestamps or status).
 */
export function validateSurveyDraft(draft = {}) {
  const errors = []
  const title = clip(draft.title, SURVEY_TITLE_MAX)
  const intro = clip(draft.intro, SURVEY_INTRO_MAX)
  if (!title) errors.push('Give the survey a title.')
  const audience = SURVEY_AUDIENCES.includes(draft.audience) ? draft.audience : null
  if (!audience) errors.push('Choose who the survey is for.')
  const raw = Array.isArray(draft.questions) ? draft.questions : []
  if (raw.length > SURVEY_MAX_QUESTIONS) errors.push(`A survey can have at most ${SURVEY_MAX_QUESTIONS} questions.`)
  raw.forEach((q, i) => {
    if (!q) return
    if (!clip(q.text, SURVEY_QUESTION_MAX)) errors.push(`Question ${i + 1} has no words.`)
    else if (q.type === 'choice') {
      const filled = (Array.isArray(q.options) ? q.options : []).filter((o) => clip(o, SURVEY_OPTION_MAX))
      if (filled.length < 2) errors.push(`Question ${i + 1} needs at least two choices.`)
    }
  })
  const questions = cleanQuestions(raw)
  if (questions.length === 0 && !errors.length) errors.push('Add at least one question.')
  return {
    ok: errors.length === 0,
    errors,
    survey: { title, intro, audience: audience || 'both', questions },
  }
}

/**
 * The answers to save: only questions the survey has, only in the shape the
 * question takes. Unanswered questions are left out (every question is
 * optional — a learner who only taps a face has still told us something).
 */
export function cleanAnswers(survey, answers = {}) {
  const out = {}
  for (const q of cleanQuestions(survey?.questions)) {
    const v = answers?.[q.id]
    if (q.type === 'rating') {
      if (Number.isInteger(v) && v >= 1 && v <= 5) out[q.id] = v
    } else if (q.type === 'choice') {
      if (typeof v === 'string' && q.options.includes(v)) out[q.id] = v
    } else if (q.type === 'text') {
      const t = clip(v, SURVEY_TEXT_MAX)
      if (t) out[q.id] = t
    }
  }
  return out
}

export function hasAnyAnswer(survey, answers) {
  return Object.keys(cleanAnswers(survey, answers)).length > 0
}

/**
 * The same written answer given by several people, once, with how many said it.
 * Capitals, spaces and the full stop at the end do not make it a different
 * answer. Most said first, then the newest.
 */
export function groupTextAnswers(answers = []) {
  const groups = new Map()
  for (const a of answers) {
    const key = a.text.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?\s]+$/, '')
    const g = groups.get(key) || { text: a.text, count: 0, learners: 0, teachers: 0, at: null }
    g.count += 1
    if (a.role === 'learner') g.learners += 1
    if (a.role === 'teacher') g.teachers += 1
    if ((a.at ?? 0) >= (g.at ?? 0)) { g.at = a.at; g.text = a.text }
    groups.set(key, g)
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || (b.at ?? 0) - (a.at ?? 0))
}

/**
 * Admin results: per question, how many answered and what they said.
 *   rating → { average, counts[1..5] }   choice → { counts: {option: n} }
 *   text   → { answers: [{ text, role, at }] } newest first
 * `byRole` counts responses from learners and teachers.
 */
export function summariseResponses(survey, responses = []) {
  const questions = cleanQuestions(survey?.questions)
  const list = Array.isArray(responses) ? responses : []
  const byRole = { learner: 0, teacher: 0 }
  for (const r of list) {
    if (r?.role === 'learner' || r?.role === 'teacher') byRole[r.role] += 1
  }
  const perQuestion = questions.map((q) => {
    const base = { id: q.id, type: q.type, text: q.text, answered: 0 }
    if (q.type === 'rating') {
      const counts = [0, 0, 0, 0, 0]
      let sum = 0
      for (const r of list) {
        const v = r?.answers?.[q.id]
        if (Number.isInteger(v) && v >= 1 && v <= 5) {
          counts[v - 1] += 1
          sum += v
          base.answered += 1
        }
      }
      return { ...base, counts, average: base.answered ? Math.round((sum / base.answered) * 10) / 10 : null }
    }
    if (q.type === 'choice') {
      const counts = Object.fromEntries(q.options.map((o) => [o, 0]))
      for (const r of list) {
        const v = r?.answers?.[q.id]
        if (typeof v === 'string' && v in counts) {
          counts[v] += 1
          base.answered += 1
        }
      }
      return { ...base, options: q.options, counts }
    }
    const answers = []
    for (const r of list) {
      const v = r?.answers?.[q.id]
      if (typeof v === 'string' && v.trim()) {
        answers.push({ text: v.trim(), role: r.role || null, at: toMs(r.createdAt) })
      }
    }
    answers.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return { ...base, answered: answers.length, answers }
  })
  return { total: list.length, byRole, questions: perQuestion }
}
