import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import SchemeOfWorkView from './SchemeOfWorkView'

const scheme = (curriculum, week = {}, obcLayout) => ({
  header: { curriculum, obcLayout, subject: 'Mathematics', grade: '11', term: 1 },
  weeks: [{ week: 1, topic: '11.3 COORDINATE GEOMETRY', subtopic: 'Gradient', specificCompetences: ['Calculate the gradient'], methods: ['Discussion'], tlAids: ['Graph paper'], references: 'Syllabus', ...week }],
})
const headings = () => screen.getAllByRole('columnheader').map((h) => h.textContent)
const CONTENT = { knowledge: ['Gradient point form'], skills: ['Calculation of gradient'], values: ['Accuracy'] }

describe('SchemeOfWorkView', () => {
  it('puts Knowledge, Skills and Values under Content when the teacher picked that look', () => {
    render(<SchemeOfWorkView scheme={scheme('obc', CONTENT, 'content')} />)
    expect(headings()).toEqual(['WEEK', 'TOPIC', 'SUBTOPIC', 'SPECIFIC OUTCOMES', 'CONTENT', 'METHODS', 'T/L AIDS', 'REF', 'KNOWLEDGE', 'SKILLS', 'VALUES'])
    expect(screen.getByRole('columnheader', { name: 'CONTENT' })).toHaveAttribute('colspan', '3')
    expect(screen.getAllByRole('cell').map((c) => c.textContent).slice(4, 7)).toEqual(['Gradient point form', 'Calculation of gradient', 'Accuracy'])
  })

  it.each([
    ['one saved before there was a choice', scheme('obc')],
    ['the plain look, though its content is kept', scheme('obc', CONTENT, 'plain')],
    ['the Content look with nothing in it yet', scheme('obc', {}, 'content')],
  ])('shows an OBC scheme as it always was: %s', (_, saved) => {
    render(<SchemeOfWorkView scheme={saved} />)
    expect(headings()).toEqual(['WEEK', 'TOPIC', 'SUBTOPIC', 'SPECIFIC OUTCOMES', 'METHODS', 'T/L AIDS', 'REF'])
    expect(screen.getAllByRole('cell')).toHaveLength(7)
  })

  it('leaves the CBC scheme on its nine columns', () => {
    render(<SchemeOfWorkView scheme={scheme('cbc', CONTENT, 'content')} />)
    expect(headings()).toHaveLength(9)
    expect(headings()).not.toContain('CONTENT')
  })
})
