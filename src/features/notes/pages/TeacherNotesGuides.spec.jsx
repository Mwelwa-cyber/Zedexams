/**
 * /teacher/notes-guides — Books & Guides: the books' shelf (features/teacherBooks,
 * which has its own spec). With no book open, one line says books and guides are
 * coming soon, whatever the address asks for, and nothing else is read.
 *
 * A teacher and an admin get the SAME page: no Teacher's Guide, learner note,
 * subject or topic for either (the guides are at /admin/lessons/guides).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../lib/firestore', () => ({ fetchLearnerNotes: vi.fn(async () => []) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
let isAdmin = false
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: { role: isAdmin ? 'admin' : 'teacher' }, isAdmin }),
}))
// No book is open: the shelf says what the page gave it to say.
vi.mock('../../teacherBooks', () => ({ BooksShelf: ({ children = null }) => <div data-testid="books">{children}</div> }))

import TeacherNotesGuides from './TeacherNotesGuides'
import { fetchLearnerNotes } from '../lib/firestore'

const URLS = [
  '/teacher/notes-guides',
  '/teacher/notes-guides?grade=7&topic=democracy',
  '/teacher/notes-guides?grade=7&subject=Integrated+Science&topic=held:g7sci_n_5_3&tab=notes',
]

describe.each([['a teacher', false], ['an admin', true]])('Books & Guides for %s', (_who, admin) => {
  beforeEach(() => {
    isAdmin = admin
    fetchLearnerNotes.mockClear()
  })

  it.each(URLS)('shows the books and nothing of the learners\' notes, at %s', async (url) => {
    render(<MemoryRouter initialEntries={[url]}><TeacherNotesGuides /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Books & Guides' })).toBeTruthy()
    expect(within(screen.getByTestId('books')).getByText('Books and guides for your lessons are coming soon.')).toBeTruthy()
    await Promise.resolve()
    expect(fetchLearnerNotes).not.toHaveBeenCalled()
    expect(screen.queryByRole('navigation', { name: 'Topics' })).toBeNull()
    expect(screen.queryByText(/Teacher's Guide/)).toBeNull()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
