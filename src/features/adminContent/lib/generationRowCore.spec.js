import { describe, it, expect } from 'vitest'
import {
  describeGeneration, gradeCodeOf, gradeDisplay, gradeFilterKey, humanizeTool, subjectDisplay,
} from './generationRowCore'

describe('gradeCodeOf / gradeDisplay / gradeFilterKey', () => {
  it('reads codes, labels and class names', () => {
    expect(gradeCodeOf('G4')).toBe('G4')
    expect(gradeCodeOf('Grade 4')).toBe('G4')
    expect(gradeCodeOf('Grade 7 B')).toBe('G7')
    expect(gradeCodeOf('Form 1')).toBe('F1')
    expect(gradeCodeOf('nursery')).toBe('ECE_N')
    expect(gradeCodeOf('5')).toBe('G5')
    expect(gradeCodeOf('')).toBe('')
    expect(gradeCodeOf('Mixed')).toBe('')
  })
  it('shows a label and filters by the profile grade', () => {
    expect(gradeDisplay('G4')).toBe('Grade 4')
    expect(gradeDisplay('F2')).toBe('Form 2')
    expect(gradeDisplay('Mixed')).toBe('Mixed')
    expect(gradeFilterKey('Form 1')).toBe('G8')
    expect(gradeFilterKey('Grade 2')).toBe('G2')
  })
})

describe('subjectDisplay', () => {
  it('turns slugs into words and leaves labels alone', () => {
    expect(subjectDisplay('social_studies')).toBe('Social Studies')
    expect(subjectDisplay('Integrated Science')).toBe('Integrated Science')
    expect(subjectDisplay('')).toBe('')
  })
})

describe('describeGeneration', () => {
  it('uses inputs when they are there', () => {
    const d = describeGeneration({ tool: 'lesson_plan', inputs: { grade: 'G5', subject: 'mathematics', topic: 'Fractions', subtopic: 'Adding' } })
    expect(d).toMatchObject({ grade: 'Grade 5', gradeKey: 'G5', subject: 'Mathematics', topic: 'Fractions', subtopic: 'Adding' })
  })

  it('reads a studio lesson plan from its own header when inputs are missing', () => {
    const plan = { header: { class: 'Grade 4 B', subject: 'English', topic: 'Reading', subtopic: 'Main idea', termAndWeek: 'Term 1, Week 3' } }
    const d = describeGeneration({ tool: 'lesson_plan_studio', output: { text: JSON.stringify(plan) } })
    expect(d).toMatchObject({ grade: 'Grade 4', gradeKey: 'G4', subject: 'English', topic: 'Reading', subtopic: 'Main idea' })
  })

  it('survives a studio row whose output is not JSON', () => {
    const d = describeGeneration({ tool: 'lesson_plan_studio', output: { text: 'oops' } })
    expect(d).toMatchObject({ grade: '', topic: '', subject: '' })
  })

  it('shows the term for a scheme of work, which has no topic', () => {
    const d = describeGeneration({ tool: 'scheme_of_work', inputs: { grade: 'F1', subject: 'biology', term: 2 } })
    expect(d).toMatchObject({ grade: 'Form 1', gradeKey: 'G8', subject: 'Biology', topic: 'Term 2' })
  })

  it('adds the week when there is one', () => {
    const d = describeGeneration({ tool: 'weekly_forecast', inputs: { grade: 'G6', term: '1', week: 4 } })
    expect(d.topic).toBe('Term 1 · Week 4')
  })

  it('copes with an empty row', () => {
    expect(describeGeneration(null)).toMatchObject({ grade: '', gradeKey: '', subject: '', topic: '', subtopic: '' })
  })
})

describe('humanizeTool', () => {
  it('names an unknown tool in words', () => {
    expect(humanizeTool('lesson_plan_studio')).toBe('Lesson plan studio')
    expect(humanizeTool('')).toBe('Unknown tool')
  })
})
