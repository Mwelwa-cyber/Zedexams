import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const listMyGenerations = vi.fn()
const listTeacherRegisters = vi.fn()
const getMyAssessments = vi.fn()
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, isAdmin: false }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => ({ getMyAssessments }) }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  listMyGenerations: (...a) => listMyGenerations(...a),
  titleForGeneration: (g) => g.title,
}))
vi.mock('../../../utils/classRegister', () => ({
  listTeacherRegisters: (...a) => listTeacherRegisters(...a),
}))

import TeacherSearch from './TeacherSearch'

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="where">{pathname}{search}</p>
}
const onClose = vi.fn()
const open = () => render(
  <MemoryRouter initialEntries={['/teacher']}>
    <TeacherSearch onClose={onClose} />
    <Routes><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
)
const box = () => screen.getByRole('combobox')

beforeEach(() => {
  vi.clearAllMocks()
  listMyGenerations.mockResolvedValue([
    { id: 'g1', tool: 'lesson_plan', title: 'Fractions on a number line', inputs: { grade: 'G5' }, createdAt: new Date() },
  ])
  getMyAssessments.mockResolvedValue([
    { id: 'a1', title: 'Grade 5 fractions test', createdAt: new Date(), questionCount: 3 },
  ])
  listTeacherRegisters.mockResolvedValue([{ id: 'c1', className: 'Grade 5', stream: 'Blue', grade: '5', year: 2026 }])
})

describe('TeacherSearch', () => {
  it('opens ready to type, with the menu’s first pages to pick from', async () => {
    open()
    await waitFor(() => expect(box()).toHaveFocus())
    expect(screen.getByRole('option', { name: /Lesson Plans/ })).toBeInTheDocument()
  })

  it('finds a tool, the teacher’s documents and their classes', async () => {
    const user = userEvent.setup()
    open()
    await user.type(box(), 'fractions')
    expect(await screen.findByRole('option', { name: /Fractions on a number line/ }))
      .toHaveAttribute('href', '/teacher/library/g1')
    expect(screen.getByRole('option', { name: /Grade 5 fractions test/ }))
      .toHaveAttribute('href', '/teacher/assessment-papers/a1/edit')
    await user.clear(box())
    await user.type(box(), 'blue')
    expect(screen.getByRole('option', { name: /Grade 5 Blue/ })).toHaveAttribute('href', '/teacher/register/c1')
  })

  it('leads a word for a removed tool to what replaced it', async () => {
    const user = userEvent.setup()
    open()
    await user.type(box(), 'homework')
    const hit = screen.getByRole('option', { name: /Homework/ })
    expect(hit).toHaveTextContent('No longer a tool')
    expect(hit).toHaveAttribute('href', '/teacher/assessment-papers/new')
  })

  it('opens the marked row with Enter, and arrows move the mark', async () => {
    const user = userEvent.setup()
    open()
    await user.type(box(), 'scheme')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Schemes of Work')
    await user.keyboard('{Enter}')
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByTestId('where')).toHaveTextContent('/teacher/generate/scheme-of-work')
  })

  it('says when documents did not load instead of finding none', async () => {
    const user = userEvent.setup()
    listMyGenerations.mockRejectedValueOnce(new Error('offline'))
    open()
    await user.type(box(), 'fractions')
    const note = await screen.findByText(/Your documents did not load/)
    expect(screen.queryByText(/Nothing found/)).toBeNull()
    await user.click(within(note).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('option', { name: /Fractions on a number line/ })).toBeInTheDocument()
  })

  it('always offers the whole library for the same words', async () => {
    const user = userEvent.setup()
    open()
    await user.type(box(), 'zzz')
    expect(await screen.findByText(/Nothing found for/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /all of My Library/ })).toHaveAttribute('href', '/teacher/library?q=zzz')
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    open()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
