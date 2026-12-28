import { describe, expect, it } from 'vitest'
import { teacherPageTitle } from './pageTitle'

describe('teacherPageTitle', () => {
  it.each([
    ['/teacher', null],
    ['/teacher/dashboard-preview', null],
    ['/teacher/lesson-plans/new', 'Lesson Plans'],
    ['/teacher/lesson-plans/abc/edit', 'Lesson Plans'],
    ['/teacher/assessment-papers/new', 'Assessments'],
    ['/teacher/assessment-papers/abc/edit', 'Assessments'],
    ['/teacher/library/abc', 'My Library'],
    ['/teacher/register/abc', 'Class List'],
    ['/teacher/generate/scheme-of-work', 'Schemes of Work'],
    ['/teacher/help', 'Help & Support'],
    ['/teacher/sba', 'SBA'],
    ['/teacher/generate/sba', 'SBA Studio'],
    ['/teacher/generate/sba-planner', 'SBA Year Planner'],
    ['/teacher/generate/sba-tracker', 'SBA Mark Tracker'],
    ['/teacher/generate/sba-secondary', 'Secondary SBA'],
    ['/teacher/lessons', 'Slide lessons'],
    ['/teacher/drafts', 'Drafts'],
    ['/teacher/account', 'My profile'],
  ])('%s → %s', (path, title) => {
    expect(teacherPageTitle(path)).toBe(title)
  })
})
