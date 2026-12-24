/**
 * The blanked-document report: what counts as proof, and that it only reads.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quizWriteSchema } from '../src/shared/schemas/quiz.js'
import { classRegisterWriteSchema } from '../src/shared/schemas/classRegister.js'
import { rosterEntryWriteSchema } from '../src/shared/schemas/rosterEntry.js'
import {
  QUIZ_BLANKS, CLASS_BLANKS, quizNeedsQuestions, judgeQuiz, judgeClass, isResetLearner, isActiveRow, scanKind, totalsPatch, toCsv, KINDS,
} from '../functions/shared/blankedDocs/blankedDocs.js'
import { hydrateQuizSections, serializeQuizSections } from '../src/utils/quizSections.js'
import { LEARNER_STATUS_VALUES, LEGACY_LEARNER_STATUSES, normalizeLearnerStatus } from '../src/utils/learnerStatus.js'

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
  passages: [{ id: 'p1', passageText: 'Read this.' }], parts: [{ id: 's1' }], passageCount: 1, questionCount: 3, totalMarks: 4,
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
  assert.equal(v.level, 'hidden', 'the save also took it offline')
  assert.equal(v.draft, true)
})
ok('lost passages are still seen after a later save put the count right', () => {
  assert.equal(judgeQuiz({ ...quiz, passages: [], parts: [] }, questions).level, 'content')
})
ok('a wiped quiz saved again in the editor is caught by its blank passage', () => {
  const { sections } = hydrateQuizSections(questions.map((q, i) => ({ id: `q${i}`, text: 'x', ...q })), [], [])
  const { passages } = serializeQuizSections(sections)
  assert.equal(passages.length, 1, 'the editor puts a blank passage in place of the lost one')
  const v = judgeQuiz({ ...quiz, passages }, questions)
  assert.ok(quizNeedsQuestions({ ...quiz, passages }))
  assert.deepEqual([v.level, v.blankPassages], ['resaved', 1])
})
ok('a passage with any content at all is not blank', () => {
  for (const passageText of ['', '<p></p>', '<p>&nbsp;</p><p><br></p>']) {
    assert.equal(judgeQuiz({ ...quiz, passages: [{ id: 'p1', passageText }] }, questions)?.level, 'resaved', passageText)
  }
  for (const has of [{ passageText: '<p>Read</p>' }, { passageText: 'plain' }, { passageText: '3 < 5' }, { passageText: '<p><img src="a"></p>' }, { imageUrl: 'u' }, { title: 'Map' }, { instructions: 'Read' }, { imageDiagram: { libraryKey: 'k' } }]) {
    assert.equal(judgeQuiz({ ...quiz, passages: [{ id: 'p1', ...has }] }, questions), null, JSON.stringify(has))
  }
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
  assert.match(KINDS.classes.describe(v), /date of birth 1/)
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
ok('a learner counts as active exactly when the class list says so', () => {
  for (const status of [...LEARNER_STATUS_VALUES, ...Object.keys(LEGACY_LEARNER_STATUSES), ' Withdrawn ', '', null, undefined, 'odd']) {
    assert.equal(isActiveRow({ status }), normalizeLearnerStatus(status) === 'active', String(status))
  }
})

// A stand-in database: `select` keeps only the fields asked for, like the real one.
const day1 = { toDate: () => new Date('2026-12-01T08:00:00Z') }
function fakeDb(collections, { failOn } = {}) {
  const asked = []
  const docOf = ([id, { children = [], ...data }]) => ({
    id, data: () => data, createTime: day1, updateTime: day1,
    ref: { collection: () => ({ select: (...fields) => ({ get: async () => {
      if (id === failOn) throw new Error('unavailable')
      asked.push(...fields)
      return { size: children.length, docs: children.map((c) => ({ data: () => Object.fromEntries(fields.map((f) => [f, c[f]])) })) }
    } }) }) },
  })
  const page = (docs, limit) => ({
    startAfter: (last) => page(docs.slice(docs.findIndex((d) => d.id === last.id) + 1), limit),
    get: async () => ({ empty: !docs.length, docs: docs.slice(0, limit) }),
  })
  return { asked, collection: (name) => ({ orderBy: () => ({ limit: (n) => page(Object.entries(collections[name] || {}).map(docOf), n) }) }) }
}
const wipedQuiz = { ...oldUpdate(quizWriteSchema, quiz, { isPublished: true }), children: questions }

{
  const many = Object.fromEntries(Array.from({ length: 305 }, (_, i) => [`q${String(i).padStart(3, '0')}`, quiz]))
  const scan = await scanKind(fakeDb({ quizzes: { ...many, z: wipedQuiz } }), 'quizzes')
  ok('every page is read and a wiped quiz is listed with what it lost', () => {
    assert.equal(scan.checked, 306)
    assert.deepEqual(scan.rows.map((r) => [r.id, r.result, r.lastWritten]), [['z', 'content', '2026-12-01']])
    assert.match(scan.rows[0].whatWasLost, /1 passage missing; 1 Part missing/)
  })
  const db = fakeDb({ classRegisters: { c: { ...oldUpdate(classRegisterWriteSchema, reg, { status: 'archived' }), children: roster } } })
  const classes = await scanKind(db, 'classes')
  ok('a class is judged without reading a learner\'s name', () => {
    assert.equal(classes.rows[0].result, 'blanked')
    assert.ok(!db.asked.includes('fullName'))
  })
  const part = await scanKind(fakeDb({ quizzes: { a: wipedQuiz, b: wipedQuiz } }, { failOn: 'a' }), 'quizzes')
  ok('one that cannot be read is reported, not passed as fine', () => {
    assert.deepEqual(part.unread.map((u) => u.id), ['a'])
    assert.deepEqual(part.rows.map((r) => r.id), ['b'])
  })
}

ok('the repair writes totals only, and only where nothing else was lost', () => {
  const live = { ...quiz, isPublished: true, status: 'published', questionCount: 0, totalMarks: 0 }
  assert.deepEqual(totalsPatch('quizzes', live, [{ marks: 2 }, {}, { marks: 0 }]), { questionCount: 3, totalMarks: 4 })
  assert.deepEqual(totalsPatch('classes', { ...reg, learnerCount: 0 }, roster), { learnerCount: 2 })
  for (const [why, data, children] of [
    ['a draft', { ...live, isPublished: false }, questions],
    ['lost passages', { ...live, passages: [] }, questions],
    ['a right total', { ...live, questionCount: 5 }, questions],
    ['no questions', live, []],
  ]) assert.equal(totalsPatch('quizzes', data, children), null, why)
  assert.equal(totalsPatch('classes', { ...reg, ...CLASS_BLANKS }, roster), null)
})

ok('nothing in the check writes', () => {
  const src = ['./report-blanked-documents.mjs', '../functions/shared/blankedDocs/blankedDocs.js', '../functions/blankedDataCheck.js']
    .map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(src, /\.(set|update|delete|add|create|commit|batch|bulkWriter|runTransaction|recursiveDelete)\(/)
})

console.log(`blanked documents: ${passed} checks passed`)
