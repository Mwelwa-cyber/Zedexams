/**
 * paperOpenCheckCore — pure rules behind the "Check papers and quizzes"
 * button on /admin/papers.
 *
 * Given what was READ about one published paper (its record, its linked quiz
 * record, the real number of questions, and whether each paper file is in
 * storage), say whether a learner could open the paper and its quiz, and if
 * not, why, in plain words an admin can act on.
 *
 * Nothing here reads or writes anything: no Firebase, no React. The reads
 * live in services/paperOpenCheckService.js. Reuses the rules the learner
 * screens and the audit CLI already use rather than restating them:
 *   - pastPaperQuizStatus    (is a quiz attached, or still pending?)
 *   - publishedPaperAssets   (does the paper have a file to show?)
 *   - pastPaperQuizAccess    (missing / empty / daily exam / switched off)
 *   - quizSubjectIntegrity   (subject, grade, curriculum, back-link)
 *
 * Tested by paperOpenCheckCore.test.js (plain node).
 */

import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'
import {
  isPublishedPaper,
  isPublishedWithoutReadableSource,
  paperRoleAssets,
} from '../../../shared/utils/publishedPaperAssets.js'
import {
  PAPER_QUIZ_STATES,
  classifyPaperQuizLink,
} from '../../../utils/pastPaperQuizAccess.js'
import {
  INTEGRITY_CODES,
  validateQuizSubjectIntegrity,
} from '../../../utils/quizSubjectIntegrity.js'

/** How bad a finding is. Only FAIL means "a learner cannot open this". */
export const SEVERITY = {
  FAIL: 'fail',
  UNKNOWN: 'unknown',
  WARN: 'warn',
}

/** Stable codes, one per reason. */
export const OPEN_CHECK_CODES = {
  PAPER_NO_FILE: 'paper_no_file',
  PAPER_FILE_MISSING: 'paper_file_missing',
  PAPER_FILE_UNCHECKED: 'paper_file_unchecked',
  QUIZ_UNREADABLE: 'quiz_unreadable',
  QUIZ_MISSING: 'quiz_missing',
  QUIZ_EMPTY: 'quiz_empty',
  QUIZ_DAILY_EXAM: 'quiz_daily_exam',
  QUIZ_SWITCHED_OFF: 'quiz_switched_off',
  QUIZ_NO_SUBJECT: 'quiz_no_subject',
  QUIZ_SUBJECT_MISMATCH: 'quiz_subject_mismatch',
  QUIZ_GRADE_MISMATCH: 'quiz_grade_mismatch',
  QUIZ_CURRICULUM_MISMATCH: 'quiz_curriculum_mismatch',
  QUIZ_WRONG_PAPER: 'quiz_wrong_paper',
  QUIZ_LABELLED_DRAFT: 'quiz_labelled_draft',
  QUIZ_COUNT_STALE: 'quiz_count_stale',
}

/** What the service reports for one file it looked for in storage. */
export const FILE_STATE = {
  FOUND: 'found',
  MISSING: 'missing',
  UNKNOWN: 'unknown',
}

/** What the service reports for the linked quiz record. */
export const QUIZ_READ = {
  FOUND: 'found',
  MISSING: 'missing',
  UNKNOWN: 'unknown',
}

const RESAVE_HINT = 'Publishing the paper again in the Studio switches it back on.'

/**
 * The storage paths of the files a learner would be shown for this paper:
 * every paper-role asset (mark schemes are a separate, optional download)
 * plus the legacy single `pdfPath`. De-duplicated, in order.
 *
 * @returns {Array<{ path: string, name: string }>}
 */
export function paperFilePaths(paper) {
  const out = []
  const seen = new Set()
  const push = (path, name) => {
    if (typeof path !== 'string' || !path.trim() || seen.has(path)) return
    seen.add(path)
    out.push({ path, name: name || path.split('/').pop() || path })
  }
  for (const asset of paperRoleAssets(paper?.assets)) push(asset.path, asset.filename || asset.name)
  push(paper?.pdfPath, null)
  return out
}

/**
 * Would the quiz editor switch this quiz off on its next save?
 *
 * The editor reads the quiz's `status` label FIRST and only falls back to
 * `isPublished` when there is no label, then writes `isPublished` from that
 * label (its auto-save writes `isPublished: false` for anything not labelled
 * published). Publishing a paper in the Studio turns `isPublished` on without
 * touching the label, so a quiz can be on while still labelled "draft" — it
 * opens today and goes dark the next time someone edits it.
 */
export function quizIsOnButLabelledOff(quiz) {
  if (!quiz || quiz.isPublished !== true) return false
  if (quiz.status == null) return false
  return String(quiz.status).trim().toLowerCase() !== 'published'
}

function switchedOffReason(link) {
  const off = []
  if (!link.isPublished) off.push('not published')
  if (!link.publicAccess) off.push('not public')
  return `The quiz is switched off (${off.join(' and ')}), so learners see "Quiz not available". ${RESAVE_HINT}`
}

const INTEGRITY_TO_FINDING = {
  [INTEGRITY_CODES.MISSING_QUIZ_SUBJECT]: {
    code: OPEN_CHECK_CODES.QUIZ_NO_SUBJECT,
    reason: () => `The quiz has no subject saved, so it cannot be matched to the paper. ${RESAVE_HINT}`,
  },
  [INTEGRITY_CODES.SUBJECT_MISMATCH]: {
    code: OPEN_CHECK_CODES.QUIZ_SUBJECT_MISMATCH,
    reason: (v) => `The quiz subject (${v.detail?.quizSubject}) does not match the paper subject (${v.detail?.paperSubject}).`,
  },
  [INTEGRITY_CODES.GRADE_MISMATCH]: {
    code: OPEN_CHECK_CODES.QUIZ_GRADE_MISMATCH,
    reason: (v) => `The quiz grade (${v.detail?.quizGrade}) does not match the paper grade (${v.detail?.paperGrade}).`,
  },
  [INTEGRITY_CODES.CURRICULUM_MISMATCH]: {
    code: OPEN_CHECK_CODES.QUIZ_CURRICULUM_MISMATCH,
    reason: (v) => `The quiz curriculum (${v.detail?.quizCurr}) does not match the paper curriculum (${v.detail?.paperCurr}).`,
  },
  [INTEGRITY_CODES.WRONG_QUIZ]: {
    code: OPEN_CHECK_CODES.QUIZ_WRONG_PAPER,
    reason: () => 'The quiz is linked to a different paper, so it is refused for this one.',
  },
}

/**
 * Judge one paper.
 *
 * @param {object} input
 * @param {object} input.paper            the paper record, with `id`
 * @param {'found'|'missing'|'unknown'} [input.quizRead]  outcome of reading the quiz record
 * @param {object|null} [input.quiz]      the quiz record when found
 * @param {number|null} [input.questionCount]  REAL number of questions, or null if it could not be counted
 * @param {Record<string,'found'|'missing'|'unknown'>} [input.fileStates]  by storage path
 * @returns {{
 *   paperId: string|null, title: string, quizId: string|null,
 *   quizPending: boolean,
 *   findings: Array<{ code: string, severity: string, about: 'paper'|'quiz', reason: string }>,
 *   opens: boolean, unsure: boolean,
 * }}
 */
export function checkPaperOpens({ paper, quizRead, quiz = null, questionCount = null, fileStates = {} } = {}) {
  const findings = []
  const add = (code, severity, about, reason) => findings.push({ code, severity, about, reason })

  // ── The paper's own files ──────────────────────────────────────────
  if (isPublishedWithoutReadableSource(paper)) {
    add(OPEN_CHECK_CODES.PAPER_NO_FILE, SEVERITY.FAIL, 'paper',
      'The paper has no file attached, so it opens blank.')
  } else {
    for (const file of paperFilePaths(paper)) {
      const state = fileStates[file.path]
      if (state === FILE_STATE.MISSING) {
        add(OPEN_CHECK_CODES.PAPER_FILE_MISSING, SEVERITY.FAIL, 'paper',
          `The paper file "${file.name}" is missing from storage.`)
      } else if (state !== FILE_STATE.FOUND) {
        add(OPEN_CHECK_CODES.PAPER_FILE_UNCHECKED, SEVERITY.UNKNOWN, 'paper',
          `Could not check the paper file "${file.name}" in storage.`)
      }
    }
  }

  // ── The quiz ───────────────────────────────────────────────────────
  // A paper published without a quiz shows "Quiz coming soon" — that is by
  // design, not a failure, so it is reported separately and never listed.
  const quizPending = !paperQuizIsAttached(paper)
  if (!quizPending) {
    if (quizRead === QUIZ_READ.UNKNOWN || (quizRead !== QUIZ_READ.MISSING && !quiz)) {
      add(OPEN_CHECK_CODES.QUIZ_UNREADABLE, SEVERITY.UNKNOWN, 'quiz',
        'Could not read the quiz record, so the quiz was not checked.')
    } else if (quizRead === QUIZ_READ.MISSING) {
      add(OPEN_CHECK_CODES.QUIZ_MISSING, SEVERITY.FAIL, 'quiz',
        'The quiz this paper points to no longer exists, so learners see "Quiz not available".')
    } else {
      const counted = Number.isFinite(questionCount)
      // An uncounted quiz must not be called empty: judge the flags with a
      // stand-in count and say separately that the count is unknown.
      const link = classifyPaperQuizLink({ paper, quiz, questionCount: counted ? questionCount : 1 })
      if (!counted) {
        add(OPEN_CHECK_CODES.QUIZ_UNREADABLE, SEVERITY.UNKNOWN, 'quiz',
          'Could not count the quiz questions, so an empty quiz would not be caught.')
      }
      if (link.state === PAPER_QUIZ_STATES.EMPTY) {
        add(OPEN_CHECK_CODES.QUIZ_EMPTY, SEVERITY.FAIL, 'quiz',
          'The quiz has no questions.')
      } else if (link.state === PAPER_QUIZ_STATES.DAILY_EXAM) {
        add(OPEN_CHECK_CODES.QUIZ_DAILY_EXAM, SEVERITY.FAIL, 'quiz',
          'The quiz is set up as a daily exam, so its questions are refused when opened from the paper.')
      } else if (link.state === PAPER_QUIZ_STATES.NOT_PUBLIC) {
        add(OPEN_CHECK_CODES.QUIZ_SWITCHED_OFF, SEVERITY.FAIL, 'quiz', switchedOffReason(link))
      }

      // Subject, grade, curriculum and back-link. The on/off flags are judged
      // above, so they are not asked for again here.
      const integrity = validateQuizSubjectIntegrity({ paper, quiz }, { requirePublished: false })
      for (const violation of integrity.violations) {
        const mapped = INTEGRITY_TO_FINDING[violation.code]
        if (mapped) add(mapped.code, SEVERITY.FAIL, 'quiz', mapped.reason(violation))
      }

      if (quizIsOnButLabelledOff(quiz)) {
        add(OPEN_CHECK_CODES.QUIZ_LABELLED_DRAFT, SEVERITY.WARN, 'quiz',
          `The quiz opens now, but its record is still labelled "${String(quiz.status).trim()}". `
          + 'Editing it in the quiz editor would switch it off.')
      }

      const stored = quiz.questionCount
      if (counted && questionCount > 0 && Number.isFinite(stored) && stored !== questionCount) {
        add(OPEN_CHECK_CODES.QUIZ_COUNT_STALE, SEVERITY.WARN, 'quiz',
          `The quiz record says ${stored} questions but it holds ${questionCount}, `
          + 'so the paper page shows the wrong number or a dash.')
      }
    }
  }

  const opens = !findings.some((f) => f.severity === SEVERITY.FAIL)
  const unsure = findings.some((f) => f.severity === SEVERITY.UNKNOWN)
  return {
    paperId: paper?.id ?? null,
    title: paper?.title || paper?.id || 'Untitled paper',
    quizId: quizPending ? null : (paper?.quizId ?? null),
    quizPending,
    findings,
    opens,
    unsure,
  }
}

/**
 * Read what is needed for one paper through the given readers and judge it.
 * A reader that throws never fails the paper: that part is reported as "could
 * not check" instead, so one bad read cannot hide the rest of the list.
 */
async function checkOnePaper(paper, { readQuiz, countQuestions, fileExists }) {
  const fileStates = {}
  await Promise.all(paperFilePaths(paper).map(async ({ path }) => {
    try {
      fileStates[path] = (await fileExists(path)) ? FILE_STATE.FOUND : FILE_STATE.MISSING
    } catch {
      fileStates[path] = FILE_STATE.UNKNOWN
    }
  }))

  let quizRead
  let quiz = null
  let questionCount = null
  if (paperQuizIsAttached(paper)) {
    try {
      quiz = await readQuiz(paper.quizId)
      quizRead = quiz ? QUIZ_READ.FOUND : QUIZ_READ.MISSING
    } catch {
      quizRead = QUIZ_READ.UNKNOWN
    }
    if (quizRead === QUIZ_READ.FOUND) {
      try {
        const n = await countQuestions(paper.quizId)
        questionCount = Number.isFinite(n) ? n : null
      } catch {
        questionCount = null
      }
    }
  }
  return checkPaperOpens({ paper, quizRead, quiz, questionCount, fileStates })
}

/**
 * Go through every published paper in `papers`, a few at a time.
 *
 * The three readers are passed in so this stays free of Firebase and can be
 * tested with plain functions. They must only READ:
 *   readQuiz(quizId)        → the quiz record, or null when it does not exist
 *   countQuestions(quizId)  → the real number of questions
 *   fileExists(path)        → true / false for a storage path
 *
 * @returns {Promise<Array>} one checkPaperOpens result per published paper, in order
 */
export async function runPaperOpenCheck({
  papers, readQuiz, countQuestions, fileExists, onProgress, concurrency = 6,
} = {}) {
  const published = publishedPapersOnly(papers)
  const results = new Array(published.length)
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < published.length) {
      const index = next
      next += 1
      results[index] = await checkOnePaper(published[index], { readQuiz, countQuestions, fileExists })
      done += 1
      if (typeof onProgress === 'function') onProgress({ done, total: published.length })
    }
  }
  const lanes = Math.max(1, Math.min(concurrency, published.length))
  await Promise.all(Array.from({ length: lanes }, worker))
  return results
}

/** Only published papers are open to learners, so only those are judged. */
export function publishedPapersOnly(papers) {
  if (!Array.isArray(papers)) return []
  return papers.filter((p) => p && isPublishedPaper(p.status))
}

function worst(result) {
  if (!result.opens) return 0
  if (result.unsure) return 1
  return 2
}

/**
 * Roll the per-paper results up for the screen.
 *
 * `failing`  — a learner cannot open the paper or its quiz
 * `unsure`   — nothing found wrong, but something could not be checked
 * `warnings` — opens today, with something worth fixing before it breaks
 */
export function summarisePaperOpenCheck(results) {
  const list = Array.isArray(results) ? results : []
  const byTitle = (a, b) => String(a.title).localeCompare(String(b.title))
  const failing = list.filter((r) => worst(r) === 0).sort(byTitle)
  const unsure = list.filter((r) => worst(r) === 1).sort(byTitle)
  const warnings = list
    .filter((r) => worst(r) === 2 && r.findings.some((f) => f.severity === SEVERITY.WARN))
    .sort(byTitle)
  return {
    checked: list.length,
    failing,
    unsure,
    warnings,
    quizPending: list.filter((r) => r.quizPending).length,
    allOpen: list.length > 0 && failing.length === 0 && unsure.length === 0,
  }
}

/** 24-hour clock time for "checked at 08:03". */
export function formatCheckedAt(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
}
