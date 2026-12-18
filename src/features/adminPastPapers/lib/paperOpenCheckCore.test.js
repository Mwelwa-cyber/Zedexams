/**
 * Plain-node tests for paperOpenCheckCore.js — the rules behind the
 * "Check papers and quizzes" button on /admin/papers.
 *
 * Run: npm run test:paper-open-check
 */
import assert from 'node:assert/strict'

import {
  FILE_STATE,
  OPEN_CHECK_CODES as C,
  QUIZ_READ,
  SEVERITY,
  checkPaperOpens,
  formatCheckedAt,
  paperFilePaths,
  publishedPapersOnly,
  quizIsOnButLabelledOff,
  runPaperOpenCheck,
  summarisePaperOpenCheck,
} from './paperOpenCheckCore.js'

const FILE = 'papers/owner/p1/assets/0-paper.pdf'

const paper = (over = {}) => ({
  id: 'p1',
  title: 'Grade 7 English — ECZ · 2020',
  status: 'published',
  subject: 'english',
  grade: '7',
  quizId: 'q1',
  quizStatus: 'attached',
  assets: [{ path: FILE, filename: 'paper.pdf' }],
  ...over,
})

const quiz = (over = {}) => ({
  isPublished: true,
  publicAccess: true,
  quizType: 'past_paper',
  status: 'published',
  subject: 'english',
  grade: '7',
  linkedPaperId: 'p1',
  questionCount: 60,
  ...over,
})

const run = (over = {}) => checkPaperOpens({
  paper: paper(),
  quizRead: QUIZ_READ.FOUND,
  quiz: quiz(),
  questionCount: 60,
  fileStates: { [FILE]: FILE_STATE.FOUND },
  ...over,
})

const codes = (result) => result.findings.map((f) => f.code)

// ── A healthy paper ────────────────────────────────────────────────────
{
  const r = run()
  assert.deepEqual(r.findings, [], 'a healthy paper has nothing to report')
  assert.equal(r.opens, true)
  assert.equal(r.unsure, false)
  assert.equal(r.quizPending, false)
  assert.equal(r.quizId, 'q1')
}

// ── The quiz is switched off: what a Studio publish writes is missing ──
{
  const r = run({ quiz: quiz({ isPublished: false, publicAccess: false }) })
  assert.deepEqual(codes(r), [C.QUIZ_SWITCHED_OFF])
  assert.equal(r.opens, false)
  assert.match(r.findings[0].reason, /not published and not public/)
  assert.match(r.findings[0].reason, /Publishing the paper again in the Studio/)

  const onlyPublic = run({ quiz: quiz({ publicAccess: false }) })
  assert.deepEqual(codes(onlyPublic), [C.QUIZ_SWITCHED_OFF])
  assert.match(onlyPublic.findings[0].reason, /\(not public\)/)

  // Truthy-but-not-true flags are off as far as the access rules go.
  const stringy = run({ quiz: quiz({ isPublished: 'true' }) })
  assert.deepEqual(codes(stringy), [C.QUIZ_SWITCHED_OFF])
}

// ── Quiz record gone, empty, or pinned as a daily exam ─────────────────
{
  const gone = run({ quizRead: QUIZ_READ.MISSING, quiz: null, questionCount: null })
  assert.deepEqual(codes(gone), [C.QUIZ_MISSING])
  assert.equal(gone.opens, false)

  const empty = run({ questionCount: 0 })
  assert.deepEqual(codes(empty), [C.QUIZ_EMPTY])
  assert.equal(empty.opens, false)

  const daily = run({ quiz: quiz({ quizType: 'daily_exam' }) })
  assert.deepEqual(codes(daily), [C.QUIZ_DAILY_EXAM])
  assert.equal(daily.opens, false)
}

// ── What could not be read is "not checked", never "broken" or "fine" ──
{
  const unread = run({ quizRead: QUIZ_READ.UNKNOWN, quiz: null, questionCount: null })
  assert.deepEqual(codes(unread), [C.QUIZ_UNREADABLE])
  assert.equal(unread.opens, true, 'an unread quiz is not reported as failing')
  assert.equal(unread.unsure, true, 'but it is not reported as fine either')

  const uncounted = run({ questionCount: null })
  assert.deepEqual(codes(uncounted), [C.QUIZ_UNREADABLE])
  assert.equal(uncounted.opens, true, 'an uncounted quiz is not called empty')
  assert.equal(uncounted.unsure, true)

  // The flags are still judged when only the count is unknown.
  const uncountedOff = run({ questionCount: null, quiz: quiz({ isPublished: false }) })
  assert.deepEqual(codes(uncountedOff), [C.QUIZ_UNREADABLE, C.QUIZ_SWITCHED_OFF])
  assert.equal(uncountedOff.opens, false)
}

// ── Subject, grade and back-link ───────────────────────────────────────
{
  assert.deepEqual(codes(run({ quiz: quiz({ subject: '' }) })), [C.QUIZ_NO_SUBJECT])
  assert.deepEqual(codes(run({ quiz: quiz({ subject: 'mathematics' }) })), [C.QUIZ_SUBJECT_MISMATCH])
  assert.deepEqual(codes(run({ quiz: quiz({ grade: '6' }) })), [C.QUIZ_GRADE_MISMATCH])
  assert.deepEqual(codes(run({ quiz: quiz({ linkedPaperId: 'another-paper' }) })), [C.QUIZ_WRONG_PAPER])
  assert.equal(run({ quiz: quiz({ subject: 'mathematics' }) }).opens, false)
  // No back-link at all is how older quizzes were saved: not a failure.
  assert.deepEqual(codes(run({ quiz: quiz({ linkedPaperId: undefined }) })), [])
}

// ── On, but labelled draft: opens today, breaks on the next edit ───────
{
  assert.equal(quizIsOnButLabelledOff(quiz({ status: 'draft' })), true)
  assert.equal(quizIsOnButLabelledOff(quiz({ status: 'Published' })), false)
  assert.equal(quizIsOnButLabelledOff(quiz({ status: undefined })), false, 'no label: the editor falls back to isPublished')
  assert.equal(quizIsOnButLabelledOff(quiz({ status: null })), false)
  assert.equal(quizIsOnButLabelledOff(quiz({ status: 'draft', isPublished: false })), false, 'already off is a failure, not this warning')
  assert.equal(quizIsOnButLabelledOff(null), false)

  const r = run({ quiz: quiz({ status: 'draft' }) })
  assert.deepEqual(codes(r), [C.QUIZ_LABELLED_DRAFT])
  assert.equal(r.findings[0].severity, SEVERITY.WARN)
  assert.equal(r.opens, true, 'a warning does not make the paper fail')
  assert.equal(r.unsure, false)
}

// ── Stored question count out of step with the real one ────────────────
{
  const r = run({ quiz: quiz({ questionCount: 0 }) })
  assert.deepEqual(codes(r), [C.QUIZ_COUNT_STALE])
  assert.equal(r.findings[0].severity, SEVERITY.WARN)
  assert.match(r.findings[0].reason, /says 0 questions but it holds 60/)
  assert.equal(r.opens, true)
  // No stored count at all is not a mismatch.
  assert.deepEqual(codes(run({ quiz: quiz({ questionCount: undefined }) })), [])
}

// ── The paper's own files ──────────────────────────────────────────────
{
  const none = run({ paper: paper({ assets: [] }), fileStates: {} })
  assert.deepEqual(codes(none), [C.PAPER_NO_FILE])
  assert.equal(none.opens, false)

  // A mark scheme alone is not a paper to read.
  const onlyMarkScheme = run({
    paper: paper({ assets: [{ path: 'papers/o/p1/ms.pdf', role: 'mark-scheme' }] }),
    fileStates: {},
  })
  assert.deepEqual(codes(onlyMarkScheme), [C.PAPER_NO_FILE])

  const lost = run({ fileStates: { [FILE]: FILE_STATE.MISSING } })
  assert.deepEqual(codes(lost), [C.PAPER_FILE_MISSING])
  assert.equal(lost.opens, false)
  assert.match(lost.findings[0].reason, /"paper\.pdf" is missing from storage/)

  const unchecked = run({ fileStates: {} })
  assert.deepEqual(codes(unchecked), [C.PAPER_FILE_UNCHECKED])
  assert.equal(unchecked.opens, true)
  assert.equal(unchecked.unsure, true)

  assert.deepEqual(
    paperFilePaths({
      pdfPath: 'papers/o/p/legacy.pdf',
      assets: [
        { path: 'papers/o/p/a.pdf', filename: 'a.pdf' },
        { path: 'papers/o/p/ms.pdf', role: 'mark-scheme' },
        { path: 'papers/o/p/a.pdf' },
        { path: '' },
        null,
      ],
    }),
    [
      { path: 'papers/o/p/a.pdf', name: 'a.pdf' },
      { path: 'papers/o/p/legacy.pdf', name: 'legacy.pdf' },
    ],
  )
  assert.deepEqual(paperFilePaths(null), [])
}

// ── A paper published without a quiz is "coming soon", not a failure ───
{
  const r = checkPaperOpens({
    paper: paper({ quizId: null, quizStatus: 'pending', pendingQuizId: 'draft-q' }),
    fileStates: { [FILE]: FILE_STATE.FOUND },
  })
  assert.deepEqual(r.findings, [])
  assert.equal(r.quizPending, true)
  assert.equal(r.quizId, null)
  assert.equal(r.opens, true)
}

// ── Several problems on one paper are all listed ───────────────────────
{
  const r = run({
    quiz: quiz({ isPublished: false, subject: 'mathematics' }),
    fileStates: { [FILE]: FILE_STATE.MISSING },
  })
  assert.deepEqual(codes(r), [C.PAPER_FILE_MISSING, C.QUIZ_SWITCHED_OFF, C.QUIZ_SUBJECT_MISMATCH])
  assert.deepEqual(r.findings.map((f) => f.about), ['paper', 'quiz', 'quiz'])
}

// ── Only published papers are judged ───────────────────────────────────
{
  const list = [paper({ id: 'a' }), paper({ id: 'b', status: 'draft' }), paper({ id: 'c', status: 'archived' }), null]
  assert.deepEqual(publishedPapersOnly(list).map((p) => p.id), ['a'])
  assert.deepEqual(publishedPapersOnly(undefined), [])
}

// ── The roll-up for the screen ─────────────────────────────────────────
{
  // Each quiz back-links to its own paper, as a real one does.
  const row = (id, title, over = {}) => run({
    paper: paper({ id, title }),
    quiz: quiz({ linkedPaperId: id, ...(over.quiz || {}) }),
    ...(over.rest || {}),
  })
  const results = [
    row('ok', 'B fine'),
    row('off', 'Z off', { quiz: { isPublished: false } }),
    row('off2', 'A off', { rest: { quizRead: QUIZ_READ.MISSING, quiz: null } }),
    row('warn', 'C draft label', { quiz: { status: 'draft' } }),
    row('unsure', 'D unsure', { rest: { fileStates: {} } }),
    checkPaperOpens({
      paper: paper({ id: 'pending', title: 'E pending', quizId: null, quizStatus: 'pending' }),
      fileStates: { [FILE]: FILE_STATE.FOUND },
    }),
  ]
  const s = summarisePaperOpenCheck(results)
  assert.equal(s.checked, 6)
  assert.deepEqual(s.failing.map((r) => r.paperId), ['off2', 'off'], 'failing papers, sorted by title')
  assert.deepEqual(s.unsure.map((r) => r.paperId), ['unsure'])
  assert.deepEqual(s.warnings.map((r) => r.paperId), ['warn'])
  assert.equal(s.quizPending, 1)
  assert.equal(s.allOpen, false)

  assert.equal(summarisePaperOpenCheck([run(), run()]).allOpen, true)
  assert.equal(summarisePaperOpenCheck([]).allOpen, false, 'nothing checked is not "all open"')
  assert.equal(summarisePaperOpenCheck(undefined).checked, 0)
}

// ── 24-hour time ───────────────────────────────────────────────────────
{
  assert.equal(formatCheckedAt(new Date(2024, 0, 5, 8, 3)), '08:03')
  assert.equal(formatCheckedAt(new Date(2024, 0, 5, 20, 45)), '20:45')
  assert.equal(formatCheckedAt(new Date('nope')), '')
  assert.equal(formatCheckedAt(null), '')
}

// ── The runner: reads through the given readers, never throws per paper ─
{
  const papers = [
    paper({ id: 'good', quizId: 'q-good' }),
    paper({ id: 'gone', quizId: 'q-gone' }),
    paper({ id: 'boom', quizId: 'q-boom', assets: [{ path: 'papers/o/boom/x.pdf', filename: 'x.pdf' }] }),
    paper({ id: 'nocount', quizId: 'q-nocount' }),
    paper({ id: 'lost-file', quizId: 'q-good2', assets: [{ path: 'papers/o/lost/x.pdf', filename: 'x.pdf' }] }),
    paper({ id: 'pending', quizId: null, quizStatus: 'pending' }),
    paper({ id: 'a-draft', status: 'draft' }),
  ]
  const calls = { quiz: [], count: [], file: [] }
  const progress = []
  const results = await runPaperOpenCheck({
    papers,
    concurrency: 3,
    onProgress: (p) => progress.push(p),
    readQuiz: async (id) => {
      calls.quiz.push(id)
      if (id === 'q-gone') return null
      if (id === 'q-boom') throw new Error('offline')
      const paperId = { 'q-good': 'good', 'q-nocount': 'nocount', 'q-good2': 'lost-file' }[id]
      return quiz({ linkedPaperId: paperId })
    },
    countQuestions: async (id) => {
      calls.count.push(id)
      if (id === 'q-nocount') throw new Error('quota')
      return 60
    },
    fileExists: async (path) => {
      calls.file.push(path)
      if (path === 'papers/o/lost/x.pdf') return false
      if (path === 'papers/o/boom/x.pdf') throw new Error('denied')
      return true
    },
  })

  assert.deepEqual(results.map((r) => r.paperId), ['good', 'gone', 'boom', 'nocount', 'lost-file', 'pending'],
    'published papers only, in the order given')
  const by = Object.fromEntries(results.map((r) => [r.paperId, r]))
  assert.deepEqual(codes(by.good), [])
  assert.deepEqual(codes(by.gone), [C.QUIZ_MISSING])
  assert.deepEqual(codes(by.boom), [C.PAPER_FILE_UNCHECKED, C.QUIZ_UNREADABLE])
  assert.equal(by.boom.opens, true)
  assert.equal(by.boom.unsure, true)
  assert.deepEqual(codes(by.nocount), [C.QUIZ_UNREADABLE])
  assert.deepEqual(codes(by['lost-file']), [C.PAPER_FILE_MISSING])
  assert.equal(by.pending.quizPending, true)

  assert.ok(!calls.quiz.includes(null), 'a pending paper costs no quiz read')
  assert.equal(calls.quiz.length, 5)
  assert.deepEqual(calls.count.sort(), ['q-good', 'q-good2', 'q-nocount'], 'questions are only counted for a quiz that was found')
  assert.equal(progress.length, 6)
  assert.deepEqual(progress.at(-1), { done: 6, total: 6 })

  assert.deepEqual(await runPaperOpenCheck({ papers: [] }), [])
  assert.deepEqual(await runPaperOpenCheck(), [])
}

console.log('paperOpenCheckCore: ok')
