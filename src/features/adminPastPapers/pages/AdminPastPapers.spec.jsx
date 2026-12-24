/**
 * Behaviour tests for AdminPastPapers.jsx — /admin/papers.
 *
 * Scope: the quiz-pending surface added when the Studio's Quiz step became
 * optional. The list is where an admin who batch-uploaded an archive finds
 * the papers still owing a quiz, so what matters is that a pending paper is
 * VISIBLY pending, that the filter lists exactly those papers, and that
 * "Add quiz" deep-links back into the wizard's Quiz step rather than
 * restarting the wizard at Upload.
 *
 * The Firestore-backed list service is mocked; nothing here touches the
 * convert-to-quiz path.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))

const mockListAll = vi.fn()
const mockUpdatePaper = vi.fn(async () => {})
vi.mock('../../../utils/pastPapers', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, listAllPapersForAdmin: (...a) => mockListAll(...a), updatePaper: (...a) => mockUpdatePaper(...a) }
})
// The convert-to-quiz path pulls in the document importer → the AI assistant →
// a real getFunctions(app) at module load. Out of scope here and unmockable
// through the firebase config stub alone.
const mockConvert = vi.fn(async () => ({ quizId: 'q', questionCount: 1 }))
vi.mock('../../../utils/paperToQuizConverter', () => ({ convertPaperToQuizDraft: (...a) => mockConvert(...a) }))
const mockWithQuiz = vi.fn(async () => new Set())
vi.mock('../services/paperQuizLinks', () => ({ paperIdsWithQuiz: (...a) => mockWithQuiz(...a) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin-1' } }) }))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({ createQuiz: vi.fn(), saveQuestions: vi.fn() }),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => vi.fn() }
})

import { ToastProvider } from '../../../shared/components/Toast'
import AdminPastPapers from './AdminPastPapers'

const FILE = { assets: [{ path: 'p/1.pdf', filename: '1.pdf', contentType: 'application/pdf' }] }
const PAPERS = [
  // Published with the Quiz step skipped — the case this feature exists for.
  {
    id: 'pending-1', title: 'Grade 7 Maths 2024', grade: '7', subject: 'mathematics',
    year: 2024, status: 'published', quizStatus: 'pending', quizId: null,
    pendingQuizId: 'draft-q', source: 'ecz', sourceConfidence: 'explicit', ...FILE,
  },
  // Published with a quiz attached.
  {
    id: 'attached-1', title: 'Grade 7 English 2024', grade: '7', subject: 'english',
    year: 2024, status: 'published', quizStatus: 'attached', quizId: 'q-en', source: 'prisca', sourceConfidence: 'explicit', ...FILE,
  },
  // Uploaded before quizStatus existed, but it has a quiz — must NOT be
  // reported as pending just because the field is missing.
  {
    id: 'legacy-1', title: 'Grade 12 Biology 2019', grade: '12', subject: 'biology',
    year: 2019, status: 'published', quizId: 'q-bio', ...FILE,
  },
]

function Address() {
  return <output data-testid="address">{useLocation().search}</output>
}

function renderList(entry = '/admin/papers') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ToastProvider><AdminPastPapers /><Address /></ToastProvider>
    </MemoryRouter>,
  )
}

function rowFor(title) {
  return screen.getByText(title).closest('li')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockListAll.mockResolvedValue(PAPERS)
})

describe('AdminPastPapers — quiz-pending surface', () => {
  it('badges only the paper whose quiz is pending', async () => {
    renderList()
    expect(await screen.findByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(within(rowFor('Grade 7 Maths 2024')).getByText('Quiz pending')).toBeInTheDocument()
    expect(within(rowFor('Grade 7 English 2024')).queryByText('Quiz pending')).not.toBeInTheDocument()
    expect(within(rowFor('Grade 12 Biology 2019')).queryByText('Quiz pending')).not.toBeInTheDocument()
  })

  it('shows no view or download counts, because nothing counts them', async () => {
    renderList()
    await screen.findByText('Grade 7 Maths 2024')
    expect(rowFor('Grade 7 Maths 2024').textContent).toMatch(/Updated /)
    expect(rowFor('Grade 7 Maths 2024').textContent).not.toMatch(/\d+ (views|downloads)/)
  })

  it('deep-links "Add quiz" to the wizard\'s Quiz step, not to Upload', async () => {
    renderList()
    await screen.findByText('Grade 7 Maths 2024')
    const action = within(rowFor('Grade 7 Maths 2024')).getByRole('link', { name: 'Add quiz' })
    expect(action).toHaveAttribute('href', '/admin/papers/pending-1/edit?step=quiz')
  })

  it('offers no "Add quiz" action on a paper that already has one', async () => {
    renderList()
    await screen.findByText('Grade 7 English 2024')
    expect(within(rowFor('Grade 7 English 2024')).queryByRole('link', { name: 'Add quiz' }))
      .not.toBeInTheDocument()
  })

  it('counts the backlog in the header', async () => {
    renderList()
    expect(await screen.findByText(/1 without a quiz\)/)).toBeInTheDocument()
  })

  it('the "Quiz pending" filter lists exactly the pending papers', async () => {
    const user = userEvent.setup()
    renderList()
    await screen.findByText('Grade 7 Maths 2024')
    await user.click(screen.getByRole('button', { name: /^Quiz pending/ }))
    expect(screen.getByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(screen.queryByText('Grade 7 English 2024')).not.toBeInTheDocument()
    expect(screen.queryByText('Grade 12 Biology 2019')).not.toBeInTheDocument()
  })

  it('the quiz filter composes with the publish-status filter rather than replacing it', async () => {
    // A paper has both a publish status and a quiz status; the two axes have
    // to be independent or "Published + Quiz pending" — the whole point of the
    // optional-quiz flow — becomes unaskable.
    mockListAll.mockResolvedValue([
      ...PAPERS,
      {
        id: 'draft-1', title: 'Grade 7 Science 2025', grade: '7', subject: 'science',
        year: 2025, status: 'draft', ...FILE,
      },
    ])
    const user = userEvent.setup()
    renderList()
    await screen.findByText('Grade 7 Science 2025')
    await user.click(screen.getByRole('button', { name: /^Quiz pending/ }))
    expect(screen.getByText('Grade 7 Science 2025')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Published' }))
    expect(screen.getByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(screen.queryByText('Grade 7 Science 2025')).not.toBeInTheDocument()
  })

  it('shows no pending badge or count when every paper has its quiz', async () => {
    mockListAll.mockResolvedValue(PAPERS.filter((p) => p.id !== 'pending-1'))
    renderList()
    await screen.findByText('Grade 7 English 2024')
    expect(screen.queryByText('Quiz pending')).toBeInTheDocument() // the filter chip
    expect(screen.queryAllByRole('link', { name: 'Add quiz' })).toHaveLength(0)
    expect(screen.queryByText(/without a quiz/)).not.toBeInTheDocument()
  })
})

describe('AdminPastPapers — bulk convert', () => {
  const row = (id, extra = {}) => ({ id, title: `Paper ${id}`, grade: '7', subject: 'mathematics', year: 2020, status: 'draft', pdfPath: `papers/${id}.pdf`, ...extra })

  it('skips papers that already have a quiz, and does not convert twice', async () => {
    mockListAll.mockResolvedValue([
      row('new'), row('attached', { quizId: 'q1' }), row('pending', { pendingQuizId: 'q2' }), row('converted'),
    ])
    mockWithQuiz.mockResolvedValue(new Set(['converted']))
    renderList()
    await userEvent.click(await screen.findByRole('button', { name: /Make draft quizzes \(1\)/ }))
    await screen.findByText(/1 draft quiz made/)
    expect(mockConvert.mock.calls.map(([a]) => a.paper.id)).toEqual(['new'])
    expect(screen.queryByRole('button', { name: /Make draft quizzes/ })).not.toBeInTheDocument()
  })

  it('converts nothing when it cannot tell which papers have a quiz', async () => {
    mockListAll.mockResolvedValue([row('new')])
    mockWithQuiz.mockRejectedValue(new Error('offline'))
    renderList()
    await userEvent.click(await screen.findByRole('button', { name: /Make draft quizzes/ }))
    await screen.findByText(/could not check which papers already have a quiz, so nothing was made/)
    expect(mockConvert).not.toHaveBeenCalled()
  })
})

describe('AdminPastPapers — finding a paper', () => {
  it('searches title, subject, year and source together, and keeps the search in the address', async () => {
    renderList()
    await screen.findByText('Grade 7 Maths 2024')
    const box = screen.getByRole('searchbox', { name: 'Search papers' })
    await userEvent.type(box, 'mathematics 2024')
    expect(screen.getByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(screen.queryByText('Grade 7 English 2024')).not.toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent('?q=mathematics+2024')

    await userEvent.clear(box)
    await userEvent.type(box, 'prisca')
    expect(screen.getByText('Grade 7 English 2024')).toBeInTheDocument()
    expect(screen.queryByText('Grade 7 Maths 2024')).not.toBeInTheDocument()
  })

  it('opens on the search and filters the address holds, which is what coming back does', async () => {
    renderList('/admin/papers?quiz=pending&q=maths')
    expect(await screen.findByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(screen.queryByText('Grade 12 Biology 2019')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('maths')
    expect(screen.getByRole('button', { name: /^Quiz pending/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says nothing matched, never "No papers yet", and one press clears it all', async () => {
    renderList('/admin/papers?status=archived&q=zzz')
    expect(await screen.findByText('No papers match.')).toBeInTheDocument()
    expect(screen.queryByText(/No papers yet/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    expect(screen.getByText('Grade 7 Maths 2024')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByTestId('address')).toHaveTextContent('')
  })

  it('shows 50 at a time and searches all of them', async () => {
    mockListAll.mockResolvedValue(Array.from({ length: 120 }, (_, i) => ({ ...PAPERS[1], id: `p${i}`, title: `Paper no ${i}.` })))
    renderList()
    await screen.findByText('Paper no 0.')
    expect(screen.queryByText('Paper no 60.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Show 50 more/ }))
    expect(screen.getByText('Paper no 60.')).toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent('?show=100')
    await userEvent.type(screen.getByRole('searchbox'), '119.')
    expect(screen.getByText('Paper no 119.')).toBeInTheDocument()
  })
})

describe('AdminPastPapers — a list that could not be read', () => {
  it('says so with Try again, never "No papers yet"', async () => {
    mockListAll.mockRejectedValueOnce(new Error('unavailable'))
    renderList()
    expect(await screen.findByText('The papers could not be loaded')).toBeInTheDocument()
    expect(screen.queryByText(/No papers yet/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('Grade 7 Maths 2024')).toBeInTheDocument()
  })

  it('treats an empty answer with no connection the same way', async () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
    mockListAll.mockResolvedValue([])
    renderList()
    expect(await screen.findByText('The papers could not be loaded')).toBeInTheDocument()
    online.mockRestore()
  })
})

describe('AdminPastPapers — papers with no source', () => {
  it('counts only live ones, says learners still see them, and lists exactly those', async () => {
    mockListAll.mockResolvedValue([...PAPERS, { ...PAPERS[2], id: 'draft-2', title: 'A draft', status: 'draft' }])
    renderList()
    expect(await screen.findByText(/1 live paper does not say where it comes from/)).toBeInTheDocument()
    expect(screen.queryByText(/hidden from learners/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show only these' }))
    expect(screen.getByText('Grade 12 Biology 2019')).toBeInTheDocument()
    expect(screen.queryByText('A draft')).not.toBeInTheDocument()
  })

  it('says when a source is saved', async () => {
    renderList()
    await screen.findByText('Grade 12 Biology 2019')
    await userEvent.selectOptions(screen.getByLabelText('Set the source for Grade 12 Biology 2019'), 'ecz')
    expect(await screen.findByText('Saved. Grade 12 Biology 2019 now says ECZ.')).toBeInTheDocument()
    expect(mockUpdatePaper.mock.calls[0][1]).toMatchObject({ source: 'ecz', sourceConfidence: 'explicit' })
  })
})

describe('AdminPastPapers — a draft nobody put a file in', () => {
  it('is marked, and is not counted as waiting for a quiz', async () => {
    mockListAll.mockResolvedValue([...PAPERS, { id: 'bare', title: 'Untitled past paper', grade: '7', subject: 'mathematics', year: 2025, status: 'draft', assets: [] }])
    renderList()
    await screen.findByText('Untitled past paper')
    expect(within(rowFor('Untitled past paper')).getByText('No file yet')).toBeInTheDocument()
    expect(within(rowFor('Untitled past paper')).queryByRole('link', { name: 'Add quiz' })).not.toBeInTheDocument()
    expect(screen.getByText(/1 without a quiz\)/)).toBeInTheDocument()
  })
})
