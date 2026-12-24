/**
 * /admin/generations: what each row shows and that the list goes past 200.
 *
 * Studio lesson plans keep their grade and topic in the plan header (no
 * `inputs`), schemes cover a term (no topic), the teacher column sat
 * off-screen at the far right, and the page stopped at the newest 200.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {}, storage: {} }))

const mockPage = vi.fn()
const mockCount = vi.fn()
const mockOwners = vi.fn()

vi.mock('../../../utils/adminGenerationsService', async () => {
  const summary = await import('../../../utils/generationsSummary')
  return {
    PAGE_SIZE: 2,
    listGenerationsPage: (...a) => mockPage(...a),
    countGenerations: (...a) => mockCount(...a),
    loadOwnerDirectory: (...a) => mockOwners(...a),
    ownerDisplay: summary.ownerDisplay,
    isUnresolvedFailure: summary.isUnresolvedFailure,
    setAdminFlag: vi.fn(),
    resolveGeneration: vi.fn(),
    deleteGeneration: vi.fn(),
    exportGenerationsCsv: vi.fn(),
    formatDate: () => '1h ago',
    STATUS_COLOURS: {},
    TOOL_META: { lesson_plan_studio: { label: 'Lesson Plan Studio', icon: 'x' } },
  }
})
vi.mock('../../../utils/teacherLibraryService', () => ({
  TOOL_META: { scheme_of_work: { label: 'Scheme of Work', icon: 'y' } },
}))
vi.mock('../../../hooks/useStudioAvailability', () => ({ default: () => ({ isAvailable: () => false }) }))
const mobile = vi.hoisted(() => ({ on: false }))
vi.mock('../../../shared/hooks/useIsMobile', () => ({ default: () => mobile.on }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }))

import GenerationsAdmin from './GenerationsAdmin'

const studio = {
  id: 'g1', tool: 'lesson_plan_studio', status: 'complete', ownerUid: 'u1',
  output: { text: JSON.stringify({ header: { class: 'Grade 4', subject: 'English', topic: 'Reading' } }) },
}
const scheme = { id: 'g2', tool: 'scheme_of_work', status: 'complete', ownerUid: 'u2', inputs: { grade: 'F1', subject: 'biology', term: 2 } }
const older = { id: 'g3', tool: 'worksheet', status: 'complete', ownerUid: 'u1', inputs: { grade: 'G6', topic: 'Angles' } }

beforeEach(() => {
  mobile.on = false
  mockPage.mockReset()
  mockCount.mockResolvedValue(3)
  mockOwners.mockResolvedValue({ u1: { name: 'Ruth Banda', email: 'ruth@example.com' }, u2: null })
  mockPage
    .mockResolvedValueOnce({ rows: [studio, scheme], cursor: 'c1', done: false })
    .mockResolvedValueOnce({ rows: [older], cursor: 'c2', done: true })
})

function renderPage(at = '/admin/generations') {
  return render(<MemoryRouter initialEntries={[at]}><GenerationsAdmin /></MemoryRouter>)
}

describe('GenerationsAdmin', () => {
  it('shows grade, topic and teacher for studio plans and schemes', async () => {
    renderPage()
    const studioRow = (await screen.findByText('Reading')).closest('tr')
    expect(within(studioRow).getByText('Grade 4')).toBeInTheDocument()
    expect(within(studioRow).getByText('Lesson Plan Studio')).toBeInTheDocument()
    expect(await within(studioRow).findByText('Ruth Banda')).toBeInTheDocument()

    const schemeRow = screen.getByText('Term 2').closest('tr')
    expect(within(schemeRow).getByText('Form 1')).toBeInTheDocument()
    expect(within(schemeRow).getByText('Biology')).toBeInTheDocument()

    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(headers.slice(0, 2)).toEqual(['When', 'Teacher'])
  })

  it('says how many there are and loads the rest', async () => {
    renderPage()
    expect(await screen.findByText(/Loaded 2 of 3 documents/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Load 2 more/ }))
    expect(await screen.findByText('Angles')).toBeInTheDocument()
    expect(mockPage).toHaveBeenLastCalledWith({ cursor: 'c1' })
    await waitFor(() => expect(screen.queryByText(/Loaded 2 of 3/)).not.toBeInTheDocument())
  })

  it('filters by grade, matching Form 1 under Grade 8', async () => {
    renderPage()
    await screen.findByText('Reading')
    await userEvent.selectOptions(screen.getByLabelText('Grade'), 'G8')
    expect(screen.getByText('Term 2')).toBeInTheDocument()
    expect(screen.queryByText('Reading')).not.toBeInTheDocument()
  })

  it('names the document and the teacher before deleting, on a phone card', async () => {
    mobile.on = true
    renderPage()
    await screen.findByText('Ruth Banda')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /More for Lesson Plan Studio: Reading/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('Lesson Plan Studio: Reading (Grade 4 English), made by Ruth Banda')
    expect(ask).not.toHaveTextContent('g1')
  })

  it('keeps the search in the address', async () => {
    renderPage('/admin/generations?search=ruth')
    expect(await screen.findByText('Reading')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Term 2')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Search')).toHaveValue('ruth')
  })
})
