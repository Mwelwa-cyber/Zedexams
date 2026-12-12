import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import StudioCurriculumSelector from './StudioCurriculumSelector.jsx'
import { focusOf } from '../utils/syllabusSelection.js'

vi.mock('../hooks/useAvailableGrades.js', () => ({
  useAvailableGrades: () => ({ available: null, loading: false }),
}))
vi.mock('../hooks/useSubjectsForGrade.js', () => ({
  useSubjectsForGrade: (grade) => ({
    subjects: grade ? ['Mathematics'] : [],
    loading: false,
    error: null,
  }),
}))
vi.mock('../hooks/useSubjectTopics.js', () => ({
  useSubjectTopics: (subject) => ({
    topics: subject ? [{ label: '1. Numbers', subtopics: ['1.1 Counting', '1.2 Adding'] }] : [],
    loading: false,
    error: null,
  }),
}))
// Stable row per sub-topic, as the real hook's state would be.
const ROWS = {
  '1.1 Counting': {
    topic: '1. Numbers', subtopic: '1.1 Counting',
    specificCompetence: 'A', learningActivities: ['a1', 'a2'], expectedStandard: 'S1',
    competences: [
      { specificCompetence: 'A', learningActivities: ['a1', 'a2'], expectedStandard: 'S1' },
      { specificCompetence: 'B', learningActivities: ['b1', 'b2'], expectedStandard: 'S2' },
    ],
  },
  '1.2 Adding': {
    topic: '1. Numbers', subtopic: '1.2 Adding',
    specificCompetence: 'C', learningActivities: ['c1'], expectedStandard: '',
  },
}
vi.mock('../hooks/useSubtopicDetail.js', () => ({
  useSubtopicDetail: (subject, grade, topic, subtopic) => ({
    subtopicRow: ROWS[subtopic] ?? null, loading: false, error: null,
  }),
}))

const last = (fn) => fn.mock.calls.at(-1)[0]

function drill(onChange, props = {}) {
  render(<StudioCurriculumSelector onChange={onChange} {...props} />)
  fireEvent.click(screen.getByRole('radio', { name: /CBC/i }))
  fireEvent.change(screen.getByRole('combobox', { name: /class \/ grade/i }), { target: { value: 'Grade 5' } })
  fireEvent.change(screen.getByRole('combobox', { name: /subject/i }), { target: { value: 'Mathematics' } })
  fireEvent.change(screen.getByRole('combobox', { name: /^topic$/i }), { target: { value: '1. Numbers' } })
  fireEvent.change(screen.getByRole('combobox', { name: /subtopic/i }), { target: { value: '1.1 Counting' } })
}

describe('StudioCurriculumSelector — showCompetenceDetail', () => {
  it('is off by default: no detail controls, selection is null', () => {
    const onChange = vi.fn()
    drill(onChange)
    expect(screen.queryByText(/Learning activities/)).toBeNull()
    expect(last(onChange).syllabusSelection).toBeNull()
  })

  it('shows competences + activities and emits the default as no focus', () => {
    const onChange = vi.fn()
    drill(onChange, { showCompetenceDetail: true })
    expect(screen.getAllByRole('radio', { name: /^[AB]$/ })).toHaveLength(2)
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(focusOf(last(onChange).syllabusSelection)).toEqual({ competence: '', activities: [] })
  })

  it('choosing a competence swaps the activities and is reported as focus', () => {
    const onChange = vi.fn()
    drill(onChange, { showCompetenceDetail: true })
    fireEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(screen.getByRole('checkbox', { name: 'b1' })).toBeTruthy()
    expect(focusOf(last(onChange).syllabusSelection)).toEqual({ competence: 'B', activities: [] })
  })

  it('unticking an activity narrows to the rest; Select all clears the focus', () => {
    const onChange = vi.fn()
    drill(onChange, { showCompetenceDetail: true })
    fireEvent.click(screen.getByRole('checkbox', { name: 'a1' }))
    expect(focusOf(last(onChange).syllabusSelection).activities).toEqual(['a2'])
    fireEvent.click(screen.getByRole('button', { name: /select all/i }))
    expect(focusOf(last(onChange).syllabusSelection).activities).toEqual([])
  })

  it('a pick does not leak into another sub-topic', () => {
    const onChange = vi.fn()
    drill(onChange, { showCompetenceDetail: true })
    fireEvent.click(screen.getByRole('radio', { name: 'B' }))
    fireEvent.change(screen.getByRole('combobox', { name: /subtopic/i }), { target: { value: '1.2 Adding' } })
    expect(screen.queryAllByRole('radio', { name: /^[AB]$/ })).toHaveLength(0)
    expect(last(onChange).syllabusSelection.competence.text).toBe('C')
    expect(focusOf(last(onChange).syllabusSelection)).toEqual({ competence: '', activities: [] })
  })
})
