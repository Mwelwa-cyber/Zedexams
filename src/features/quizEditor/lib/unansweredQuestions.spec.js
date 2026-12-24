/** Stored → opened → saved: a question nobody answered never turns into "A". */
import { describe, it, expect } from 'vitest'
import { flagUnansweredQuestions, newPassageSection, openUnansweredQuestions, withNewCardsUnanswered } from './unansweredQuestions'

const mcq = { id: 'a', type: 'mcq', options: ['x', 'y'], correctAnswer: 0 }

describe('unanswered questions in the quiz editor', () => {
  it('opens with nothing ticked and is saved unanswered again', () => {
    const [opened] = openUnansweredQuestions([{ ...mcq, answerKnown: false }])
    expect(opened.correctAnswer).toBe('')
    expect(flagUnansweredQuestions([opened])[0].answerKnown).toBe(false)
  })

  it('a question stored with no answer at all opens unanswered, not as A', () => {
    for (const correctAnswer of [null, undefined, '']) {
      expect(openUnansweredQuestions([{ ...mcq, correctAnswer }])[0].correctAnswer).toBe('')
    }
    // A written answer may be left empty on purpose.
    const written = { id: 'b', type: 'short_answer', correctAnswer: null }
    expect(openUnansweredQuestions([written])[0]).toBe(written)
  })

  it('choosing A answers it', () => {
    const [opened] = openUnansweredQuestions([{ ...mcq, answerKnown: false }])
    const [saved] = flagUnansweredQuestions([{ ...opened, correctAnswer: 0 }])
    expect(saved).toMatchObject({ correctAnswer: 0, answerKnown: null })
  })

  it('an ordinary question opens as it was', () => {
    expect(openUnansweredQuestions([mcq])[0]).toBe(mcq)
  })

  it('new cards start with no answer', () => {
    expect(newPassageSection().passage.questions[0].correctAnswer).toBe('')
    const { sections } = { sections: [{ question: { correctAnswer: 1 } }, { question: { correctAnswer: 0 } }] }
    expect(withNewCardsUnanswered({ sections, addedCount: 1 }).map(s => s.question.correctAnswer)).toEqual([1, ''])
  })
})
