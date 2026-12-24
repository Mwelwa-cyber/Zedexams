import { describe, it, expect } from 'vitest'
import { shortQuizTitle, topicRepeatsTitle } from './quizTitle'

describe('quiz titles', () => {
  it('drops the ending every notes quiz shares, and nothing else', () => {
    expect(shortQuizTitle('3.8 Exam Skills and Revision — Practice Quiz')).toBe('3.8 Exam Skills and Revision')
    expect(shortQuizTitle('Practice Quiz')).toBe('Practice Quiz')
    expect(shortQuizTitle('Nouns')).toBe('Nouns')
    expect(shortQuizTitle(undefined)).toBe('')
  })

  it('knows a topic that only repeats the title', () => {
    expect(topicRepeatsTitle('3.8 Exam Skills', '3.8 Exam Skills — Practice Quiz')).toBe(true)
    expect(topicRepeatsTitle('Fractions', 'Grade 7 Maths')).toBe(false)
    expect(topicRepeatsTitle('', '')).toBe(false)
  })
})
