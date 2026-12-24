import { describe, expect, it } from 'vitest'
import { questionPositionLabel, zedNudgeText } from './quizRunnerLook'

describe('questionPositionLabel', () => {
  const all = ['a', 'b', 'c', 'd', 'e']

  it('names one question by its place in the quiz', () => {
    expect(questionPositionLabel(['c'], all, 2, 5)).toBe('Question 3 of 5')
  })

  it('names a passage page by its first and last question', () => {
    expect(questionPositionLabel(['d', 'b', 'c'], all, 1, 3)).toBe('Questions 2 to 4 of 5')
  })

  it('falls back to the page count when the ids are unknown', () => {
    expect(questionPositionLabel(['zz'], all, 0, 4)).toBe('Part 1 of 4')
    expect(questionPositionLabel([], [], 2, 0)).toBe('Part 3 of 3')
  })
})

describe('zedNudgeText', () => {
  it('starts calm before any answer', () => {
    expect(zedNudgeText(0, 10)).toBe('Take your time. Read every choice before you pick.')
  })

  it('counts answers part way through, without any verdict', () => {
    expect(zedNudgeText(3, 10)).toBe('Keep going! You have answered 3 of 10.')
  })

  it('points to the finish once everything has an answer', () => {
    expect(zedNudgeText(10, 10)).toBe('Every question has an answer. Check them, or finish the quiz.')
  })
})
