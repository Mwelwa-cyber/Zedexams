import { describe, it, expect, vi } from 'vitest'

vi.mock('./teacherLibraryService', () => ({ titleForGeneration: () => 'A plan' }))

import { buildReminders } from './teacherReminders'

const plan = { id: 'p1', tool: 'lesson_plan', createdAt: new Date() }
const draft = { id: 'q1', status: 'draft', title: 'Forces' }

describe('buildReminders — only asks for what can be done', () => {
  it('says "Get started" only when nothing at all is saved', () => {
    expect(buildReminders({}).map((r) => r.id)).toEqual(['getting-started'])
    expect(buildReminders({ papers: [{ id: 'a1' }] })).toEqual([])
  })

  it('counts the days since the last lesson plan, not since any document', () => {
    const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)
    const generations = [
      { id: 's', tool: 'scheme_of_work', createdAt: daysAgo(8) },
      { id: 'p', tool: 'lesson_plan', createdAt: daysAgo(10) },
    ]
    expect(buildReminders({ generations })[0].body).toBe('You last made a lesson plan 10 days ago.')
    expect(buildReminders({ generations: generations.slice(0, 1) })).toEqual([])
  })

  it('does not suggest notes while the Notes studio is removed', () => {
    expect(buildReminders({ generations: [plan] }).map((r) => r.id)).toEqual([])
    expect(buildReminders({ generations: [plan], isAvailable: () => true }).map((r) => r.id)).toEqual(['notes-p1'])
  })

  it('sends an admin to the Quiz Editor for a draft quiz, and does not nag a teacher', () => {
    const args = { generations: [plan], quizzes: [draft] }
    expect(buildReminders(args)).toEqual([])
    expect(buildReminders({ ...args, isAdmin: true })[0].to).toBe('/admin/quizzes/q1/edit')
  })
})
