import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { searchTemplates } = vi.hoisted(() => ({ searchTemplates: vi.fn() }))
let teaching
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 't1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/teacherLibraryService', () => ({ formatDate: () => '1 Dec 2026' }))
vi.mock('../services/templateBankService', () => ({ searchTemplates }))
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => teaching }))

import TemplateBank from './TemplateBank'
import { filtersForClass, sameSubject } from '../lib/templateFilters'

const open = () => render(<MemoryRouter><TemplateBank /></MemoryRouter>)
const T = { id: 't', title: 'Fractions', grade: 'Grade 4', subject: 'Mathematics', qualityScore: 80, ratingCount: 0, usageCount: 1, curriculumVersion: 'cbc-kb-2026-04-seed', updatedAt: 1 }

beforeEach(() => {
  searchTemplates.mockReset().mockImplementation(async (f) => (f.grade ? [] : [T]))
  teaching = { loading: false, profile: {}, assignments: [{ id: 'a', grade: 'G5', subject: 'integrated_science', isActive: true }] }
})

describe('TemplateBank', () => {
  it('starts on the teacher’s class and subject, and shows everything in one tap', async () => {
    open()
    expect(await screen.findByText(/No templates yet for Grade 5 Integrated Science/)).toBeInTheDocument()
    expect(searchTemplates.mock.calls[0][0]).toMatchObject({ grade: 'Grade 5', subject: 'Integrated Science' })
    fireEvent.click(screen.getByRole('button', { name: 'Show all templates' }))
    expect(await screen.findByText('Fractions')).toBeInTheDocument()
    expect(screen.queryByText(/cbc-kb/)).toBeNull()
  })

  it('shows search, grade and subject, with the rest one tap away', async () => {
    open()
    await waitFor(() => expect(searchTemplates).toHaveBeenCalled())
    expect(screen.getByLabelText('Search')).toBeInTheDocument()
    expect(screen.queryByLabelText('Competency')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
    expect(screen.getByLabelText('Competency')).toBeInTheDocument()
  })

  it('does not change what a teacher picked before the profile arrived', async () => {
    teaching = { ...teaching, loading: true }
    const view = open()
    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: 'Grade 7' } })
    teaching = { ...teaching, loading: false }
    view.rerender(<MemoryRouter><TemplateBank /></MemoryRouter>)
    await waitFor(() => expect(searchTemplates).toHaveBeenCalled())
    expect(screen.getByLabelText('Grade').value).toBe('Grade 7')
  })
})

describe('filtersForClass', () => {
  it('names a class the way the filters do', () => {
    expect(filtersForClass({ grade: 'G4', subject: 'english' })).toEqual({ grade: 'Grade 4', subject: 'English Language' })
    expect(filtersForClass({ grade: 'G8', subject: 'mathematics', curriculumType: 'cbc' }).grade).toBe('Form 1')
    expect(filtersForClass({ grade: 'G8', subject: 'mathematics', curriculumType: 'previous' }).grade).toBe('Grade 8')
    expect(filtersForClass({ grade: 'ECE_N', subject: 'x' })).toEqual({ grade: 'Nursery', subject: '' })
    expect(filtersForClass(null)).toEqual({ grade: '', subject: '' })
    expect(sameSubject('English', 'English Language')).toBe(true)
    expect(sameSubject('Mathematics', 'Mathematics II')).toBe(false)
  })
})
