import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const grant = vi.hoisted(() => vi.fn())
const download = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
const guard = vi.hoisted(() => ({ when: false }))
vi.mock('../services/demoTrialsService', () => ({ grantDemoTrials: grant }))
vi.mock('../export/downloadCredentialsCsv', () => ({ downloadCredentialsCsv: download }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/LeaveGuard', () => ({ default: (p) => { Object.assign(guard, p); return null } }))
import BulkGrantTrialsPanel from './BulkGrantTrialsPanel'

const names = () => screen.getByLabelText(/Names, one on each line/)

beforeEach(() => {
  vi.clearAllMocks()
  render(<MemoryRouter><BulkGrantTrialsPanel /></MemoryRouter>)
})

describe('demo accounts', () => {
  it('sends only the good lines, saves the passwords at once, and asks before leaving until they are kept', async () => {
    grant.mockResolvedValue({
      expiresAt: Date.UTC(2027, 0, 20),
      results: [
        { name: 'Grace', email: 'grace@zedexams.com', password: 'pw-1', status: 'created', uid: 'u1' },
        { name: 'Allan', email: 'allan@zedexams.com', status: 'reused', uid: 'u2' },
      ],
    })
    fireEvent.change(names(), { target: { value: 'Grace\nTendai, wrong@email\nAllan' } })
    expect(screen.getByText('This email is not written correctly.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make 2 accounts' }))
    expect(grant).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Yes, make them' }))
    expect(await screen.findByText('pw-1')).toBeInTheDocument()
    expect(grant.mock.calls[0][0].entries.map((e) => e.name)).toEqual(['Grace', 'Allan'])
    expect(download).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/password not changed/)).toBeInTheDocument()
    expect(names()).toHaveValue('Tendai, wrong@email')
    expect(guard).toMatchObject({ when: true, title: 'Have you saved the passwords?' })
    fireEvent.change(names(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(guard.when).toBe(false))
  })

  it('sets the days from the plan, and offers only grades ZedExams has', () => {
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'weekly' } })
    expect(screen.getByLabelText('For how many days')).toHaveValue(7)
    expect([...screen.getByLabelText('Grade').options].map((o) => o.value)).toEqual(['7', '6', '5', '4'])
    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: '5' } })
    expect(screen.getByText(/Grade 5 is not open to learners yet/)).toBeInTheDocument()
  })
})
