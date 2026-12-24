import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { searchLibrary } from './librarySearch'
import { skipSingleSteps } from './folderSteps'
import { SCHOOL_LINE, paperWithHeader, profileSchool } from './savedPaper'
import { EDIT_LABELS, planOpensStudio, studioForDocument } from './studioForDocument'

const teacherRoutes = readFileSync('src/app/routes/teacherRoutes.jsx', 'utf8')

describe('library search', () => {
  const rows = [
    { id: 'plan', title: 'Fractions — Adding', about: ['Lesson Plan', 'Grade 5 Mathematics', 'Term 1'], at: 1 },
    { id: 'plan15', title: 'Fractions — Dividing', about: ['Lesson Plan', 'Grade 6 Mathematics', '15 pupils 2025'], at: 9 },
    { id: 'tt', title: '5A Timetable', about: ['Class Timetable'], at: 2 },
    { id: 'scheme', title: 'Grade 4 Science — Term 2 Scheme of Work', about: ['Scheme of Work', 'Schemes of Work'], at: 3 },
    { id: 'sba', title: 'Practical', about: ['SBA Task', 'Water filtration'], at: 4 },
    { id: 'water', title: 'Water cycle', about: ['SBA Task'], at: 1 },
  ]
  const find = (q) => searchLibrary(rows, q, { title: (r) => r.title, about: (r) => r.about, time: (r) => r.at }).map((r) => r.id)

  it('finds every word in any order, across title, type, class and topic', () => {
    expect(find('grade 5 fractions')).toEqual(['plan'])
    expect(find('fractions grade 5')).toEqual(['plan'])
    expect(find('timetable 5A')).toEqual(['tt'])
    expect(find('science scheme')).toEqual(['scheme'])
    expect(find('schemes of work')).toEqual(['scheme'])
    expect(find('maths fractions')).toEqual(['plan15', 'plan'])
  })

  it('puts title matches first, then the newest', () => {
    expect(find('sba water')).toEqual(['water', 'sba'])
    expect(find('fractions')).toEqual(['plan15', 'plan'])
  })

  it('needs every word, and finds nothing for an empty search', () => {
    expect(find('fractions history')).toEqual([])
    expect(find('  ')).toEqual([])
  })
})

describe('folder steps', () => {
  const section = { id: 'lesson_plans', hasTerm: true }
  const tree = { lesson_plans: { CBC: { 'Grade 4': { 'Term 1': { English: [1], Science: [2] }, 'Term 2': { English: [] } } } } }

  it('opens the steps that hold only one filled folder', () => {
    expect(skipSingleSteps(tree, { type: 'lesson_plans' }, section))
      .toEqual({ type: 'lesson_plans', syllabus: 'CBC', grade: 'Grade 4', term: 'Term 1' })
  })

  it('stops where there is a choice, or nothing at all', () => {
    const two = { lesson_plans: { CBC: { 'Grade 4': {} }, OBC: { 'Grade 7': { 'Term 1': { English: [1] } } } } }
    expect(skipSingleSteps(two, { type: 'lesson_plans', syllabus: 'CBC' }, section)).toEqual({ type: 'lesson_plans', syllabus: 'CBC' })
    expect(skipSingleSteps({}, { type: 'lesson_plans' }, section)).toEqual({ type: 'lesson_plans' })
  })
})

describe('the head of a saved test paper', () => {
  const savedAt = new Date(2025, 4, 2)

  it('takes the school from the profile and the year from the document', () => {
    expect(paperWithHeader({ header: { title: 'T' }, sections: [] }, { school: 'Kabulonga Primary', savedAt }))
      .toEqual({ header: { title: 'T', schoolName: 'Kabulonga Primary', year: 2025 }, sections: [] })
  })

  it('leaves a line to write on when there is no school, and keeps what the paper says', () => {
    expect(paperWithHeader({}, { savedAt }).header.schoolName).toBe(SCHOOL_LINE)
    expect(paperWithHeader({ header: { schoolName: 'Own School', year: 2024 } }, { school: 'Other', savedAt }).header)
      .toEqual({ schoolName: 'Own School', year: 2024 })
    expect(paperWithHeader(null)).toBeNull()
  })

  it('reads either school field of the profile', () => {
    expect(profileSchool({ schoolName: ' Matero ' })).toBe('Matero')
    expect(profileSchool(null)).toBe('')
  })
})

describe('where a saved document opens for editing', () => {
  const out = { header: {} }

  it('opens each type in its own studio, by id', () => {
    expect(studioForDocument({ id: 'p1', tool: 'lesson_plan', data: {} })).toBe('/teacher/lesson-plans/p1/edit')
    expect(studioForDocument({ id: 's 1', tool: 'scheme_of_work', output: out })).toBe('/teacher/generate/scheme-of-work?gen=s%201')
    expect(studioForDocument({ id: 'm1', tool: 'sba_mark_sheet', output: out })).toBe('/teacher/generate/sba-tracker?gen=m1')
    expect(studioForDocument({ id: 'k1', tool: 'mark_schedule', output: out })).toBe('/teacher/generate/mark-schedule?gen=k1')
    expect(studioForDocument({ id: 't1', tool: 'class_timetable', output: out })).toBe('/teacher/generate/class-timetable?gen=t1')
  })

  it('offers nothing for a type that does not reopen, or a document with no content', () => {
    for (const tool of ['sba_task', 'assessment']) {
      expect(studioForDocument({ id: 'x', tool, output: out }), tool).toBe('')
    }
    expect(studioForDocument({ id: 'p1', tool: 'lesson_plan', output: out })).toBe('')
    expect(studioForDocument({ id: 's1', tool: 'scheme_of_work' })).toBe('')
  })

  it('has a button label and a real page for every type', () => {
    for (const tool of Object.keys(EDIT_LABELS)) {
      const link = studioForDocument({ id: 'x', tool, output: out, data: {} })
      expect(teacherRoutes, tool).toContain(`'${link.split('?')[0].replace('/x/', '/:lessonPlanId/')}'`)
    }
  })

  it('knows which studios a Free teacher can open', () => {
    expect(planOpensStudio('lesson_plan', {})).toBe(true)
    expect(planOpensStudio('weekly_forecast', {})).toBe(false)
    expect(planOpensStudio('weekly_forecast', {}, true)).toBe(true)
  })
})
