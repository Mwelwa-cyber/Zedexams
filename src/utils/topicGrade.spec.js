import { describe, expect, it } from 'vitest'
import { gradeChoices, gradeName, topicGradeText, topicWithGrade } from './topicGrade'

describe('topicGrade', () => {
  it('says the grade a topic is taught in, in each syllabus', () => {
    expect([gradeName('G5'), gradeName('F2'), gradeName('')]).toEqual(['Grade 5', 'Form 2', ''])
    expect(topicGradeText({ old: 'G5', new: 'G5' })).toBe('Grade 5')
    expect(topicGradeText({ old: 'G7', new: 'G6' })).toBe('Grade 7 old syllabus, Grade 6 new syllabus')
    expect(topicWithGrade({ topic: 'Integers', topicGrade: { old: '', new: 'G6' } })).toBe('Integers, Grade 6 new syllabus')
    expect(topicWithGrade({ topic: 'Integers' })).toBe('Integers')
    expect([gradeChoices(['G7', 'G6', 'G4']), gradeChoices(['G5']), gradeChoices([])]).toEqual(['Grade 4, 6 or 7', 'Grade 5', ''])
  })
})
