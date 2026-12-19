/**
 * Unit tests for paperProgress — the builder chip's "to fix" / "to write" split.
 * Run: node src/features/assessmentStudio/lib/paperProgress.test.js   (npm run test:paper-progress)
 */

import assert from 'node:assert/strict'
import { summarisePaperProgress, describePaperProgress } from './paperProgress.js'

const blank = (localId) => ({ id: localId, kind: 'standalone', question: { localId, type: 'mcq', text: '', options: ['', '', '', ''], correctAnswer: 0 } })
const written = (localId, extra = {}) => ({
  id: localId,
  kind: 'standalone',
  question: { localId, type: 'mcq', text: 'Which part of a plant takes in water?', options: ['Root', 'Leaf', 'Stem', 'Flower'], correctAnswer: 0, ...extra },
})
// What collectQuizIssues reports for one untouched multiple-choice question.
const blankIssues = (localId) => [
  { id: `q-text-${localId}`, severity: 'error', localId },
  { id: `q-options-${localId}`, severity: 'error', localId },
  { id: `q-answer-${localId}`, severity: 'error', localId },
]

let passed = 0
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1 }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); passed += 1 }

// A template's worth of blanks is questions to write, not mistakes to fix.
{
  const ids = Array.from({ length: 15 }, (_, i) => `q${i + 1}`)
  const progress = summarisePaperProgress({
    sections: ids.map(blank),
    issues: ids.flatMap(blankIssues),
  })
  eq(progress, { questionCount: 15, toWrite: 15, toFix: 0 }, 'fifteen untouched questions are 15 to write and 0 to fix')
  eq(describePaperProgress(progress), { tone: 'write', label: '15 to write' }, 'and the chip says so quietly')
}

// A started question's problems are to fix; a blank one beside it is to write.
{
  const progress = summarisePaperProgress({
    sections: [written('q1', { options: ['Root', '', '', ''] }), blank('q2')],
    issues: [{ id: 'q-options-q1', severity: 'error', localId: 'q1' }, ...blankIssues('q2')],
  })
  eq(progress, { questionCount: 2, toWrite: 1, toFix: 1 }, 'one started question with a problem and one blank')
  eq(describePaperProgress(progress), { tone: 'fix', label: '1 to fix · 1 to write' }, 'both counts are shown, fix first')
}

// Paper-level issues carry no localId and are always to fix.
{
  const progress = summarisePaperProgress({
    sections: [blank('q1')],
    issues: [{ id: 'subject', severity: 'error', localId: null }, ...blankIssues('q1')],
    otherBlockerCount: 2,
  })
  eq(progress.toFix, 3, 'a missing subject plus two report blockers are 3 to fix')
  eq(progress.toWrite, 1, 'the blank question is still 1 to write')
}

// Advisory rows never count.
{
  const progress = summarisePaperProgress({
    sections: [written('q1')],
    issues: [{ id: 'q-long-q1', severity: 'warn', localId: 'q1' }],
  })
  eq(progress, { questionCount: 1, toWrite: 0, toFix: 0 }, 'a warning is not something to fix')
  eq(describePaperProgress(progress), { tone: 'done', label: '' }, 'a finished paper has nothing to say here')
}

// Passage questions are questions; page breaks are not.
{
  const progress = summarisePaperProgress({
    sections: [
      { id: 'p1', kind: 'passage', passage: { localId: 'p1', passageText: 'A story.', questions: [
        { localId: 'pq1', type: 'short_answer', text: 'Who is the story about?', correctAnswer: 'Mary', options: [] },
        { localId: 'pq2', type: 'short_answer', text: '', correctAnswer: '', options: [] },
      ] } },
      { id: 'pb', kind: 'pagebreak' },
    ],
    issues: [{ id: 'q-text-pq2', severity: 'error', localId: 'pq2' }, { id: 'passage-text-p1', severity: 'error', localId: 'p1' }],
  })
  eq(progress.questionCount, 2, 'two passage questions, the page break is not one')
  eq(progress.toWrite, 1, 'the empty passage question is to write')
  eq(progress.toFix, 1, 'an issue on the passage itself is to fix')
}

// Defensive: nothing in, nothing out.
eq(summarisePaperProgress(), { questionCount: 0, toWrite: 0, toFix: 0 }, 'no arguments is an empty summary')
ok(describePaperProgress(null).tone === 'done', 'a missing summary describes as done')
eq(summarisePaperProgress({ sections: [blank('q1')], issues: [], otherBlockerCount: -3 }).toFix, 0, 'a negative extra count is ignored')

console.log(`✓ paper-progress: ${passed} assertions passed`)
