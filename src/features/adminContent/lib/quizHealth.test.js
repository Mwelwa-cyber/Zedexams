import assert from 'node:assert/strict'
import { isEmptyQuiz, gradeNamedInTitle, gradeMismatch, classificationTitle } from './quizHealth.js'

assert.equal(isEmptyQuiz({ questionCount: 0 }), true)
assert.equal(isEmptyQuiz({ questionCount: 0, reviewCount: 3 }), false, 'out-of-sync is its own state')
assert.equal(isEmptyQuiz({ questionCount: 0, passageCount: 1 }), false)
assert.equal(isEmptyQuiz({ questionCount: 12 }), false)
assert.equal(isEmptyQuiz({}), false, 'unknown count is not "empty"')
assert.equal(isEmptyQuiz(null), false)

assert.equal(gradeNamedInTitle('Grade 7 English First Paper 2023 — Quiz'), 7)
assert.equal(gradeNamedInTitle('English Past paper 2023 — Quiz'), null)
assert.equal(gradeNamedInTitle('Revision for Grade 7'), null, 'only a leading mention')

assert.deepEqual(gradeMismatch({ title: 'Grade 7 English First Paper 2023', grade: 5 }), { titleGrade: 7, fieldGrade: 5 })
assert.equal(gradeMismatch({ title: 'Grade 7 English', grade: '7' }), null)
assert.equal(gradeMismatch({ title: 'English 2023', grade: 5 }), null)
assert.equal(gradeMismatch({ title: 'Grade 7 English' }), null)

assert.equal(classificationTitle(1), '1 quiz needs classification')
assert.equal(classificationTitle(4), '4 quizzes need classification')
console.log('quizHealth: ok')
