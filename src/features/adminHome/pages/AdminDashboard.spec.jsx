import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const api = {
  getDashboardCounts: vi.fn(async () => ({ lessons: 4, quizzes: 9, learners: 30, results: 120, pending: 0 })),
  getRecentResults: vi.fn(async () => ([
    { id: 'r1', userId: 'u-1', userName: 'Chanda M.', grade: 7, quizTitle: 'Fractions', subject: 'Mathematics', percentage: 80, score: 8, totalMarks: 10, completedAt: null },
    { id: 'r2', userName: 'Old Row', quizTitle: 'Verbs', subject: 'English', percentage: 30, score: 3, totalMarks: 10, completedAt: null },
  ])),
  getPendingPayments: vi.fn(async () => []),
}
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => api }))
vi.mock('../../../utils/adminGenerationsService', () => ({
  getGenerationsSummary: vi.fn(async () => ({ total: 2, flagged: 0, failed: 0, totalCostUsd: '0.10' })),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/OpsAlertTester', () => ({ default: () => null }))
vi.mock('../components/AdminSetupBanner', () => ({ default: () => null }))
vi.mock('../../../components/ui/PushPermissionPrompt', () => ({
  default: ({ variant }) => <div data-testid="push-prompt" data-variant={variant} />,
}))

import AdminDashboard from './AdminDashboard'

function show() {
  return render(<MemoryRouter><AdminDashboard /></MemoryRouter>)
}

describe('AdminDashboard', () => {
  it('every total opens the page it counts', async () => {
    show()
    await waitFor(() => expect(screen.getByText('120')).toBeInTheDocument())
    const hrefOf = text => screen.getByText(text).closest('a')?.getAttribute('href')
    expect(hrefOf('Lessons')).toBe('/admin/lessons')
    expect(hrefOf('Quizzes')).toBe('/admin/content')
    expect(hrefOf('Learners')).toBe('/admin/learners')
    expect(hrefOf('Results')).toBe('/admin/results')
    expect(hrefOf('Content pending')).toBe('/admin/approvals')
    expect(hrefOf('AI generations')).toBe('/admin/generations')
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
})
