// "Report a mistake" on quiz questions — the vocabulary, the ids, the quota
// and the admin grouping, pure so the plain-node suite can hold them.
//
// A learner's report is written straight to `questionReports/{reportId}` in
// the same batch as a bump of `questionReportQuota/{uid}`; firestore.rules is
// what enforces both. Every constant the rules also check is mirrored there
// and pinned by scripts/test-question-report-core.mjs:
//
//   • REPORT_REASONS          ↔ the `reason in [...]` allowlist
//   • REPORT_SURFACES         ↔ the `surface in [...]` allowlist
//   • REPORT_NOTE_MAX & co.   ↔ the size checks
//   • DAILY_REPORT_LIMIT      ↔ the quota's `count <= …`
//   • reportIdFor()           ↔ `reportId == uid + '__' + questionPath.replace('/', '|')`
//
// The id is derived from the reporter and the question, so a second report of
// the same question by the same learner lands on the same document — and the
// create-only rule refuses it. That, plus the daily quota, is the rate limit.

export const REPORT_REASONS = Object.freeze([
  'wrong_answer',
  'spelling',
  'unclear',
  'picture',
  'other',
])

export const REPORT_REASON_LABELS = Object.freeze({
  wrong_answer: 'Wrong answer',
  spelling: 'Spelling or typing',
  unclear: 'Question not clear',
  picture: 'Picture missing or wrong',
  other: 'Something else',
})

/** Which quiz screen the report was sent from. */
export const REPORT_SURFACES = Object.freeze([
  'past_paper',
  'topic_quiz',
  'quiz',
  'daily_quiz',
  'game',
])

export const REPORT_SURFACE_LABELS = Object.freeze({
  past_paper: 'Past-paper quiz',
  topic_quiz: 'Topic quiz',
  quiz: 'Quiz',
  daily_quiz: 'Daily quiz',
  game: 'Game',
})

export const REPORT_STATUSES = Object.freeze(['open', 'fixed', 'dismissed'])

export const REPORT_STATUS_LABELS = Object.freeze({
  open: 'Open',
  fixed: 'Fixed',
  dismissed: 'Dismissed',
})

export const REPORT_NOTE_MAX = 300
export const REPORT_TEXT_MAX = 600
export const REPORT_OPTIONS_MAX = 1200
export const REPORT_CONTEXT_MAX = 120
export const REPORT_ID_PART_MAX = 200
export const DAILY_REPORT_LIMIT = 20
export const DAY_MS = 86400000

const PAST_PAPER_DAILY_ID = /^pp~([^~/]+)~([^~/]+)$/

function cleanId(value) {
  const s = String(value ?? '').trim()
  // `/` would split the path and `|` is what the report id turns `/` into.
  if (!s || s.includes('/') || s.includes('|') || s.length > REPORT_ID_PART_MAX) return ''
  return s
}

/**
 * Where the question lives in Firestore, as a document path the admin page can
 * read back — or '' when it cannot be resolved (then no flag is shown).
 *
 *   • a topic-quiz question carries `sourceQuizId` / `sourceQuestionId`
 *   • a Daily Quiz past-paper question is `pp~{quizId}~{questionId}`
 *   • a Daily Quiz bank question (`bank: true`) lives in questionBank
 *   • everything else is `quizzes/{quizId}/questions/{question.id}`
 */
export function questionPathFor({ quizId, question, bank = false } = {}) {
  if (!question) return ''
  const srcQuiz = cleanId(question.sourceQuizId)
  const srcQuestion = cleanId(question.sourceQuestionId)
  if (srcQuiz && srcQuestion) return `quizzes/${srcQuiz}/questions/${srcQuestion}`

  const rawId = String(question.id ?? question._id ?? '').trim()
  const pp = PAST_PAPER_DAILY_ID.exec(rawId)
  if (pp) {
    const a = cleanId(pp[1])
    const b = cleanId(pp[2])
    return a && b ? `quizzes/${a}/questions/${b}` : ''
  }

  const id = cleanId(rawId)
  if (!id) return ''
  if (bank) return `questionBank/${id}`
  const quiz = cleanId(quizId)
  return quiz ? `quizzes/${quiz}/questions/${id}` : ''
}

export const GAME_QUESTION_KEY_MAX = 80

/**
 * A game question's key, as a path part: lower case, a to z, 0 to 9, dashes.
 * A game's questions live in its pack, not each in a Firestore document, so
 * the key is whatever names the question inside that game (a word, a stage
 * and question number, a sentence). '' when nothing is left to name it.
 */
export function gameQuestionKey(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, GAME_QUESTION_KEY_MAX)
    .replace(/-+$/, '')
}

/**
 * Where a GAME question is filed: `games/{gameId}/questions/{key}`. No such
 * document exists; the path only groups reports of one question together and
 * tells the admin page which game it came from. '' when either half is
 * missing, and then no report button is shown.
 */
export function gameQuestionPathFor({ gameId, key } = {}) {
  const game = cleanId(gameId)
  const question = gameQuestionKey(key)
  return game && question ? `games/${game}/questions/${question}` : ''
}

/** Read a path written by questionPathFor back into its parts. */
export function parseQuestionPath(path) {
  const s = String(path || '')
  let m = /^quizzes\/([^/]+)\/questions\/([^/]+)$/.exec(s)
  if (m) return { kind: 'quiz', quizId: m[1], questionId: m[2] }
  m = /^questionBank\/([^/]+)$/.exec(s)
  if (m) return { kind: 'bank', quizId: '', questionId: m[1] }
  m = /^games\/([^/]+)\/questions\/([^/]+)$/.exec(s)
  if (m) return { kind: 'game', quizId: '', gameId: m[1], questionId: m[2] }
  return null
}

/** One report per learner per question — see the header. */
export function reportIdFor(uid, questionPath) {
  return `${uid}__${String(questionPath).split('/').join('|')}`
}

/** Days since the epoch, UTC — the rules' `math.floor(request.time.toMillis() / 86400000)`. */
export function reportDay(nowMs) {
  return Math.floor(Number(nowMs) / DAY_MS)
}

/**
 * The quota document after one more report, or null when today's limit is
 * already spent. A stored day in the future (clock skew; the rules allow a
 * day either side) is kept rather than moved back, because the rules refuse a
 * day that goes backwards.
 */
export function nextQuota(prev, nowMs) {
  const today = reportDay(nowMs)
  const prevDay = Number.isInteger(prev?.day) ? prev.day : null
  const prevCount = Number.isInteger(prev?.count) ? prev.count : 0
  if (prevDay !== null && prevDay >= today) {
    if (prevCount >= DAILY_REPORT_LIMIT) return null
    return { day: prevDay, count: prevCount + 1 }
  }
  return { day: today, count: 1 }
}

function clip(value, max) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/**
 * The document a learner's report creates. `createdAt` is left to the caller,
 * which sets it to serverTimestamp() (the rules pin it to request.time).
 */
export function buildReport({
  uid,
  surface,
  questionPath,
  reason,
  note = '',
  questionNumber,
  questionText = '',
  options = [],
  chosenIndex = null,
  context = '',
} = {}) {
  const doc = {
    reporterUid: String(uid || ''),
    surface: REPORT_SURFACES.includes(surface) ? surface : 'quiz',
    questionPath: String(questionPath || ''),
    reason: REPORT_REASONS.includes(reason) ? reason : 'other',
    status: 'open',
    questionText: clip(questionText, REPORT_TEXT_MAX),
    // One option per line, in order, so line N is option N and `chosenIndex`
    // still points at the right one. `clip` collapses whitespace, so it runs
    // per option and the newline is added after. A picture-only option has no
    // text and reads as a dash.
    optionsText: (Array.isArray(options) ? options : [])
      .slice(0, 10)
      .map((o) => clip(o, 200) || '—')
      .join('\n')
      .slice(0, REPORT_OPTIONS_MAX),
  }

  const n = Number(questionNumber)
  if (Number.isInteger(n) && n >= 1 && n <= 500) doc.questionNumber = n
  const trimmedNote = clip(note, REPORT_NOTE_MAX)
  if (trimmedNote) doc.note = trimmedNote
  const c = Number(chosenIndex)
  if (chosenIndex !== null && chosenIndex !== undefined && Number.isInteger(c) && c >= 0 && c <= 9) {
    doc.chosenIndex = c
  }
  const ctx = clip(context, REPORT_CONTEXT_MAX)
  if (ctx) doc.context = ctx
  return doc
}

function millis(ts) {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000
  const n = new Date(ts).getTime()
  return Number.isFinite(n) ? n : 0
}

export function reportStatus(report) {
  return REPORT_STATUSES.includes(report?.status) ? report.status : 'open'
}

/**
 * Reports grouped by question for the admin page: one card per question, the
 * reports newest first inside it, and the cards ordered by how many learners
 * are still waiting on it, then by the newest report.
 */
export function groupReports(reports, { status = 'open' } = {}) {
  const groups = new Map()
  for (const r of Array.isArray(reports) ? reports : []) {
    if (!r?.questionPath) continue
    if (status !== 'all' && reportStatus(r) !== status) continue
    let g = groups.get(r.questionPath)
    if (!g) {
      g = { questionPath: r.questionPath, reports: [], reasons: {}, latestMs: 0 }
      groups.set(r.questionPath, g)
    }
    g.reports.push(r)
    g.reasons[r.reason] = (g.reasons[r.reason] || 0) + 1
    g.latestMs = Math.max(g.latestMs, millis(r.createdAt))
  }
  const list = [...groups.values()]
  for (const g of list) {
    g.reports.sort((a, b) => millis(b.createdAt) - millis(a.createdAt))
    g.count = g.reports.length
    // The newest snapshot is the one learners saw most recently.
    const head = g.reports[0]
    g.questionText = head.questionText || ''
    g.optionsText = head.optionsText || ''
    g.context = head.context || ''
    g.surface = head.surface || ''
    g.questionNumber = head.questionNumber ?? null
    g.reasonList = Object.entries(g.reasons)
      .sort((a, b) => b[1] - a[1])
      .map(([reason, n]) => ({ reason, n, label: REPORT_REASON_LABELS[reason] || 'Something else' }))
  }
  list.sort((a, b) => (b.count - a.count) || (b.latestMs - a.latestMs))
  return list
}

/** How many reports in each status — the admin page's tab counts. */
export function countByStatus(reports) {
  const out = { open: 0, fixed: 0, dismissed: 0 }
  for (const r of Array.isArray(reports) ? reports : []) out[reportStatus(r)] += 1
  return out
}

/**
 * Where an admin goes to fix the question, or '' when there is no editor for
 * it. `question` tells the editor which one to open at.
 */
export function editHrefFor(questionPath) {
  const parsed = parseQuestionPath(questionPath)
  if (!parsed) return ''
  if (parsed.kind === 'quiz') return `/admin/quizzes/${encodeURIComponent(parsed.quizId)}/edit?question=${encodeURIComponent(parsed.questionId)}`
  return ''
}
