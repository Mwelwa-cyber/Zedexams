import { describe, it, expect } from 'vitest'
import { extractRichTextPlain as plain } from '../../../utils/quizRichText.js'
import {
  canEditAsPlainText, plainTextInShapeOf, aiSaysApprove, gradeLabel, hasTopic, matchesQueueFilter, readableLabel, recommendationLabel, summarizeQueue,
  sourceLabel, answerInDoubt, suggestedTopic, answerKind, markedChoice, withSavedAnswer,
} from './reviewQueueCore.js'

const noTopicApprove = { reviewStatus: 'needs_admin', aiReview: { recommendation: 'approve' } }
const withTopic = { reviewStatus: 'needs_admin', topic: 'Patterns', aiReview: { recommendation: 'needs_admin' } }
const dup = { reviewStatus: 'duplicate', topic: 'Crops', aiReview: { recommendation: 'approve' } }

describe('reviewQueueCore', () => {
  it('spots a missing topic and an approve from Qix', () => {
    expect(hasTopic(noTopicApprove)).toBe(false)
    expect(hasTopic({ topic: '  ' })).toBe(false)
    expect(hasTopic(withTopic)).toBe(true)
    expect(aiSaysApprove(noTopicApprove)).toBe(true)
    expect(aiSaysApprove(dup)).toBe(false)
  })

  it('filters and counts', () => {
    const rows = [noTopicApprove, withTopic, dup]
    expect(rows.filter((r) => matchesQueueFilter(r, 'no_topic'))).toEqual([noTopicApprove])
    expect(rows.filter((r) => matchesQueueFilter(r, 'duplicate'))).toEqual([dup])
    expect(rows.filter((r) => matchesQueueFilter(r, 'all')).length).toBe(3)
    expect(summarizeQueue(rows)).toEqual({ all: 3, doubt: 0, no_topic: 1, ai_approve: 1, duplicate: 1 })
  })

  it('spots a doubted answer and a suggested topic', () => {
    const scored = (answerCorrectness, accuracy) => ({ reviewStatus: 'needs_admin', aiReview: { scores: { answerCorrectness, accuracy } } })
    expect(answerInDoubt(scored(95, 95))).toBe(false)
    expect(answerInDoubt(scored(40, 95))).toBe(true)
    expect(answerInDoubt(scored(95, 60))).toBe(true)
    expect(answerInDoubt(noTopicApprove)).toBe(false)
    // A person decided it, until the question changes again.
    expect(answerInDoubt({ ...scored(40, 95), version: 2, answerCheck: { settled: 2 } })).toBe(false)
    expect(answerInDoubt({ ...scored(40, 95), version: 3, answerCheck: { settled: 2 } })).toBe(true)
    expect(suggestedTopic({ aiReview: { suggestedTopic: 'Nutrition' } })).toBe('Nutrition')
    expect(suggestedTopic({ topic: 'Health', aiReview: { suggestedTopic: 'Nutrition' } })).toBe('')
  })

  it('writes labels in words', () => {
    expect(readableLabel('special-paper-1')).toBe('Special Paper 1')
    expect(readableLabel('Mathematics')).toBe('Mathematics')
    expect(gradeLabel('7')).toBe('Grade 7')
    expect(gradeLabel('G7')).toBe('Grade 7')
    expect(gradeLabel('Grade 7')).toBe('Grade 7')
    expect(gradeLabel('F2')).toBe('Form 2')
    expect(recommendationLabel(dup)).toBe('Possible duplicate')
    expect(recommendationLabel(noTopicApprove)).toBe('The checker suggests approving')
    expect(recommendationLabel(withTopic)).toBe('The checker wants a person to look')
  })
})

describe('the marked answer', () => {
  const mcq = { type: 'mcq', options: ['a', 'b'], correctAnswer: 0 }

  it('can be changed for choices and written answers only', () => {
    expect(answerKind(mcq)).toBe('choice')
    expect(answerKind({ type: 'numeric', correctAnswer: 4 })).toBe('written')
    expect(answerKind({ type: 'matching' })).toBe(null)
    expect(answerKind({ type: 'mcq', options: [] })).toBe(null)
    expect(answerKind(null)).toBe(null)
  })

  it('is no answer when nobody chose one', () => {
    expect(markedChoice(mcq)).toBe(0)
    expect(markedChoice({ ...mcq, answerKnown: false })).toBe(null)
    expect(markedChoice({ ...mcq, correctAnswer: '' })).toBe(null)
    expect(markedChoice({ ...mcq, correctAnswer: 7 })).toBe(null)
  })

  it('shows what was saved, never an older version', () => {
    const row = { id: 'a', data: 'old', version: 2 }
    expect(withSavedAnswer(row, { id: 'a', data: 'new', version: 3, settled: true })).toEqual({ id: 'a', data: 'new', version: 3, answerCheck: { settled: 3, fixed: null } })
    expect(withSavedAnswer(row, { id: 'a', data: 'new', version: 2, settled: true })).toBe(row)
    expect(withSavedAnswer(row, { id: 'b', data: 'new', version: 3, settled: true })).toBe(row)
  })

  it('no longer doubts an answer that Claude corrected, until the question changes', () => {
    const row = { id: 'a', version: 1, aiReview: { scores: { answerCorrectness: 10, accuracy: 90 } } }
    const fixed = withSavedAnswer(row, { id: 'a', data: 'new', version: 2, settled: false, fixed: true })
    expect([answerInDoubt(row), answerInDoubt(fixed), answerInDoubt({ ...fixed, version: 3 })]).toEqual([true, false, true])
  })
})

describe('editing a stored field as plain text', () => {
  const doc = (...content) => JSON.stringify({ type: 'doc', content })
  const p = (...content) => ({ type: 'paragraph', content })

  it('allows unformatted text in every stored shape', () => {
    for (const v of [null, '', 'What is 2 + 2?', '<p>One</p><p>Two</p>', doc(p({ type: 'text', text: 'Hello' }))]) {
      expect(canEditAsPlainText(v, plain)).toBe(true)
    }
  })

  it('refuses anything a text box would flatten', () => {
    for (const v of [
      '<p>a <strong>b</strong></p>', '<table><tr><td>1</td></tr></table>',
      doc(p({ type: 'text', text: 'b', marks: [{ type: 'bold' }] })),
      doc(p({ type: 'mathFraction', attrs: { num: '1', den: '2' } })),
      doc({ type: 'bulletList', content: [] }),
    ]) expect(canEditAsPlainText(v, plain)).toBe(false)
  })

  it('names where a question came from in plain words', () => {
    expect(sourceLabel('quiz_studio')).not.toMatch(/_|quiz_studio/)
    expect(sourceLabel('some_new_source')).not.toMatch(/_/)
    expect(sourceLabel(undefined)).toBe('')
  })

  it('writes an edit back in the stored shape', () => {
    expect(plainTextInShapeOf('<p>x</p>', 'a < b\nc')).toBe('<p>a &lt; b</p><p>c</p>')
    expect(plain(plainTextInShapeOf(doc(p({ type: 'text', text: 'x' })), 'one\ntwo'))).toMatch(/one\s+two/)
    expect(plainTextInShapeOf('x', 'y')).toBe('y')
  })
})
