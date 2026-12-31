import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const api = {
  getDashboardCounts: vi.fn(async () => ({ lessons: 4, quizzes: 9, learners: 30, results: 120 })),
  getRecentResults: vi.fn(async () => ([
    { id: 'r1', userId: 'u-1', userName: 'Chanda M.', grade: 7, quizTitle: 'Fractions', subject: 'Mathematics', percentage: 80, score: 8, totalMarks: 10, completedAt: null },
    { id: 'r2', userName: 'Old Row', quizTitle: 'Verbs', subject: 'English', percentage: 30, score: 3, totalMarks: 10, completedAt: null },
  ])),
}
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => api }))
const docs = vi.hoisted(() => ({ count: vi.fn() }))
vi.mock('../services/aiDocumentCounts', () => ({ countAiDocuments: docs.count }))
// The counts are the shell's (AdminLayout provides them); the list that names
// them is the real one.
const shell = vi.hoisted(() => ({ waiting: null }))
vi.mock('../../adminShell/lib/adminBadges.js', () => ({ useAdminBadges: () => shell.waiting }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/OpsAlertTester', () => ({ default: () => null }))
vi.mock('../../../components/ui/PushPermissionPrompt', () => ({
  default: ({ variant }) => <div data-testid="push-prompt" data-variant={variant} />,
}))

import AdminDashboard from './AdminDashboard'

const NONE = { content: 0, agents: 0, payments: 0, incidents: 0, feedback: 0, reports: 0, childSafety: 0, questionReports: 0, questions: 0, emailDrafts: 0, aiLimit: 0 }

beforeEach(() => {
  shell.waiting = { badges: { ...NONE }, loaded: true, refresh: vi.fn() }
  docs.count.mockReset().mockResolvedValue({ total: 2410, flagged: 0, failed: 0 })
})

function show() {
  return render(<MemoryRouter><AdminDashboard /></MemoryRouter>)
}

describe('AdminDashboard', () => {
  it('every total opens the page it counts', async () => {
    show()
    await waitFor(() => expect(screen.getByText('120')).toBeInTheDocument())
    const hrefOf = text => screen.getByText(text).closest('a')?.getAttribute('href')
    expect(hrefOf('Notes')).toBe('/admin/lessons')
    expect(hrefOf('Quizzes')).toBe('/admin/content')
    expect(hrefOf('Learners')).toBe('/admin/learners')
    expect(hrefOf('Results')).toBe('/admin/results')
    expect(hrefOf('To approve')).toBe('/admin/approvals')
    expect(hrefOf('AI documents')).toBe('/admin/generations')
  })

  it('a recent result opens its learner, and a row with no learner id is not a link', async () => {
    show()
    await waitFor(() => expect(screen.getByText('Chanda M.')).toBeInTheDocument())
    expect(screen.getByText('Chanda M.').closest('a')?.getAttribute('href')).toBe('/admin/learners/u-1')
    expect(screen.getByText('Old Row').closest('a')).toBeNull()
    expect(screen.getByText('Grade not set')).toBeInTheDocument()
  })

  it('asks the admin to allow notifications, so admin alerts can reach this device', async () => {
    show()
    expect(await screen.findByTestId('push-prompt')).toHaveAttribute('data-variant', 'admin')
  })
  it('puts what needs the admin first on the page, a child in danger before money, and links each to its page', async () => {
    shell.waiting.badges = { ...NONE, reports: 3, childSafety: 1, payments: 2, incidents: 1, feedback: 4 }
    docs.count.mockResolvedValue({ total: 10, flagged: 0, failed: 2 })
    show()
    await screen.findByText('AI documents that failed')
    const list = screen.getByRole('region', { name: 'Needs you today' })
    expect(within(list).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['1 new child safety report', '/admin/reports'],
      ['1 payment problem to look at', '/admin/payment-problems'],
      ['2 payments to check', '/admin/payments'],
      ['2 new reports and support messages', '/admin/reports'],
      ['4 new suggestions', '/admin/feedback'],
      ['2 AI documents that failed', '/admin/generations'],
    ])
    // Nothing with a heading comes before it but the page's own name.
    expect(screen.getAllByRole('heading').slice(0, 2).map((h) => h.textContent)).toEqual(['Dashboard', 'Needs you today'])
  })

  it('warns that the AI limit is nearly used, and leads to the AI costs page', async () => {
    shell.waiting.badges = { ...NONE, aiLimit: 1, payments: 2 }
    show()
    const list = await screen.findByRole('region', { name: 'Needs you today' })
    expect(within(list).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['This month’s AI limit is nearly used', '/admin/ai-costs'],
      ['2 payments to check', '/admin/payments'],
    ])
  })

  it('says nothing is waiting only when every number is known', async () => {
    const { unmount } = show()
    expect(await screen.findByText(/Nothing is waiting for you/)).toBeInTheDocument()
    unmount()

    shell.waiting.badges = { ...NONE, reports: null }
    show()
    expect(await screen.findByText(/could not be loaded, so something may be waiting/)).toBeInTheDocument()
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(shell.waiting.refresh).toHaveBeenCalled()
  })

  it('says nothing about the list while it is still being counted', () => {
    shell.waiting = { badges: {}, loaded: false, refresh: vi.fn() }
    show()
    expect(screen.getByRole('status', { name: 'Checking what is waiting' })).toBeInTheDocument()
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull()
  })

  it('shows the full number of AI documents, and a dash when it is not known', async () => {
    const { unmount } = show()
    expect(await screen.findByText('2,410')).toBeInTheDocument()
    unmount()
    docs.count.mockRejectedValue(new Error('offline'))
    show()
    expect(await screen.findByText(/Some totals could not be loaded/)).toBeInTheDocument()
    expect(screen.getByText('AI documents').closest('a')).toHaveTextContent('—')
  })

  it('does not call a failed read of the results "No results yet"', async () => {
    api.getRecentResults.mockRejectedValueOnce(new Error('offline'))
    show()
    expect(await screen.findByText('Could not load the results')).toBeInTheDocument()
    expect(screen.queryByText('No results yet')).toBeNull()
  })
})
