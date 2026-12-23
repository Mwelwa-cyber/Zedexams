/**
 * The blanked-document report: what counts as proof, and that it only reads.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quizWriteSchema } from '../src/shared/schemas/quiz.js'
import { classRegisterWriteSchema } from '../src/shared/schemas/classRegister.js'
import { rosterEntryWriteSchema } from '../src/shared/schemas/rosterEntry.js'
import {
  QUIZ_BLANKS, CLASS_BLANKS, quizNeedsQuestions, judgeQuiz, judgeClass, isResetLearner, toCsv,
} from './lib/blankedDocs.mjs'

let passed = 0
const ok = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }

/** Exactly what the old update path wrote: the partial schema with its defaults. */
const oldUpdate = (schema, doc, patch) => ({ ...doc, ...schema.partial().parse(patch) })

ok('the blank values are the ones the schemas really wrote', () => {
  assert.deepEqual(quizWriteSchema.partial().parse({}), QUIZ_BLANKS)
  assert.deepEqual(classRegisterWriteSchema.partial().parse({}), CLASS_BLANKS)
})

const quiz = {
  title: 'Mock', subject: 'English', grade: '7', createdBy: 'a', term: '1', description: 'x',
  passages: [{ id: 'p1' }], parts: [{ id: 's1' }], passageCount: 1, questionCount: 3, totalMarks: 4,
  isPublished: false, status: 'draft',
}
const questions = [{ passageId: 'p1', partId: 's1', marks: 1 }, { passageId: 'p1', partId: 's1', marks: 2 }, { passageId: null, partId: null }]

ok('publishing a quiz through the old path is caught', () => {
  const hit = oldUpdate(quizWriteSchema, quiz, { isPublished: true, status: 'published' })
  assert.ok(quizNeedsQuestions(hit))
  const v = judgeQuiz(hit, questions)
  assert.equal(v.level, 'content')
  assert.deepEqual([v.lostPassages, v.lostParts, v.questionCount, v.totalMarks, v.draft], [1, 1, 3, 4, false])
})
ok('a quiz with no passages or Parts loses only its counts', () => {
  const plain = { ...quiz, passages: [], parts: [] }
  const v = judgeQuiz(oldUpdate(quizWriteSchema, plain, { reviewCount: 0 }), [{ marks: 1 }])
  assert.equal(v.level, 'counts')
  assert.equal(v.draft, true)
})
ok('lost passages are still seen after a later save put the count right', () => {
  assert.equal(judgeQuiz({ ...quiz, passages: [], parts: [] }, questions).level, 'content')
})
ok('healthy, empty and never-counted quizzes are left alone', () => {
  assert.equal(quizNeedsQuestions(quiz), false)
  assert.equal(judgeQuiz({ ...quiz, passages: [], parts: [] }, [{ marks: 1 }]), null)
  assert.equal(judgeQuiz({ ...quiz, ...QUIZ_BLANKS }, []), null)
  assert.equal(judgeQuiz({ title: 'old, no such fields' }, questions), null)
})

const reg = {
  className: 'Grade 4A', grade: '4', year: 2026, teacherUid: 't', term: '', school: 'Kabulonga', stream: 'A',
  classTeacherName: 'M', classTeacherUid: 't', subject: null, curriculum: 'cbc', status: 'active', learnerCount: 2,
}
const learner = rosterEntryWriteSchema.parse({ classId: 'c', teacherUid: 't', fullName: 'X', learnerId: 'l', order: 1, gender: 'F', dateOfBirth: '2015-01-01' })
const roster = [learner, { ...learner, order: 2, learnerId: 'm' }]

ok('archiving a class through the old path is caught', () => {
  const v = judgeClass(oldUpdate(classRegisterWriteSchema, reg, { status: 'archived' }), roster)
  assert.equal(v.level, 'blanked')
  assert.equal(v.learnerCount, 2)
})
ok('after the count was put right the class is only "possible"', () => {
  const wiped = oldUpdate(classRegisterWriteSchema, reg, { status: 'archived' })
  assert.equal(judgeClass({ ...wiped, learnerCount: 2 }, roster).level, 'possible')
  assert.equal(judgeClass(wiped, []).level, 'possible')
})
ok('an edit on the class form loses only the count', () => {
  assert.equal(judgeClass({ ...reg, learnerCount: 0 }, roster).level, 'counts')
})
ok('a learner reset by a one-field save is counted, with what is now empty', () => {
  const hit = oldUpdate(rosterEntryWriteSchema, learner, { needsReview: false, reviewReasons: [] })
  assert.ok(isResetLearner(hit))
  const v = judgeClass(reg, [hit, roster[1]])
  assert.equal(v.level, 'learners')
  assert.equal(v.resetLearners, 1)
  assert.equal(v.missing.gender, 1)
  assert.equal(v.missing.dateOfBirth, 1)
})
ok('a healthy class, a new empty class and an old learner row are left alone', () => {
  assert.equal(judgeClass(reg, roster), null)
  assert.equal(judgeClass({ ...reg, learnerCount: 0 }, []), null)
  assert.equal(judgeClass({ ...reg, learnerCount: 0 }, [{ ...learner, status: 'transferred' }]), null)
  assert.equal(isResetLearner({ fullName: 'saved before learnerId', order: 3 }), false)
})
ok('a CSV cell is quoted and never runs as a formula', () => {
  const csv = toCsv([{ type: 'quiz', name: '=1+1', whatWasLost: 'a, "b"' }])
  assert.match(csv, /,'=1\+1,/)
  assert.match(csv, /"a, ""b"""/)
})
ok('the script only reads', () => {
  const src = readFileSync(new URL('./report-blanked-documents.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /\.(set|update|delete|add|create|commit|batch|bulkWriter|runTransaction|recursiveDelete)\(/)
})

console.log(`blanked documents: ${passed} checks passed`)
