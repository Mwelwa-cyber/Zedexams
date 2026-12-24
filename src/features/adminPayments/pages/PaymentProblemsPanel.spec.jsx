import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const calls = []
let callImpl
let incidents = []
let affected = []
let failing = ''
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => (payload) => { calls.push(payload); return callImpl(payload) },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...path) => ({ path: path.join('/') }),
  query: (c) => c,
  orderBy: () => null,
  limit: () => null,
  doc: (_db, col, id) => ({ col, id }),
  getDoc: (ref) => Promise.resolve({ exists: () => true, data: () => ({ displayName: `Name of ${ref.id}`, email: `${ref.id}@x.zm` }) }),
  onSnapshot: (ref, _options, next, fail) => {
    if (failing === ref.path) { fail(new Error('refused')); return () => {} }
    const rows = ref.path === 'opsIncidents' ? incidents : affected
    next({ docs: rows.map((d) => ({ id: d.id || d.uid, data: () => d })) })
    return () => {}
  },
}))

const { default: PaymentProblemsPanel, emailLine, reasonCounts, summaryLine } = await import('./PaymentProblemsPanel.jsx')

const OPEN = {
  id: 'payments_20261214-0800', status: 'open', rule: 'system-failures', openedAt: '2026-12-14T08:00:00Z',
  lastSeenAt: '2026-12-14T08:30:00Z', failureCount: 4, affectedCount: 2,
  topReasons: [{ reason: 'Lenco 500', count: 3 }],
}

function renderPage() {
  return render(<MemoryRouter><PaymentProblemsPanel /></MemoryRouter>)
}

beforeEach(() => {
  calls.length = 0
  failing = ''
  vi.clearAllMocks()
  incidents = [OPEN]
  affected = [
    { uid: 'u1', reason: 'Lenco 500', planName: 'Pro Monthly', lastFailedAt: '2026-12-14T08:20:00Z', cause: 'system', paymentIds: ['a', 'b'] },
    { uid: 'u2', reason: 'Insufficient funds', lastFailedAt: '2026-12-14T08:10:00Z', cause: 'unclear', paymentIds: ['c'] },
  ]
  callImpl = () => Promise.resolve({ data: { status: 'fixed', emails: { drafted: 2, alreadyDrafted: 0, skipped: 0, failed: 0, paidSince: 0 } } })
})

describe('PaymentProblemsPanel', () => {
  it('says so when there have been no problems', () => {
    incidents = []
    renderPage()
    expect(screen.getByText(/No payment problems so far/)).toBeInTheDocument()
  })

  it('shows an open problem, its reasons and the people it hit', async () => {
    renderPage()
    expect(screen.getAllByText('Happening now').length).toBeGreaterThan(0)
    expect(screen.getByText('The payment company was not working (3)')).toBeInTheDocument()
    expect(await screen.findByText('Name of u1')).toBeInTheDocument()
    expect(screen.getByText(/Pro Monthly, 2 tries/)).toBeInTheDocument()
    expect(screen.getByText('Not enough money in their account')).toBeInTheDocument()
    expect(screen.getAllByText('See their payments')[0].getAttribute('href')).toBe('/admin/payments?q=u1%40x.zm')
    expect(screen.getByText(/counted because no payment at all was going through/)).toBeInTheDocument()
  })

  it("asks before It's fixed, then calls the server once", async () => {
    renderPage()
    fireEvent.click(screen.getByText("It's fixed: write sorry emails"))
    expect(calls).toHaveLength(0)
    expect(screen.getByText(/Nothing is sent until you approve each email/)).toBeInTheDocument()
    fireEvent.click(screen.getByText("Yes, it's fixed"))
    await waitFor(() => expect(calls).toEqual([{ op: 'markFixed', id: OPEN.id }]))
    await waitFor(() => expect(toast.success.mock.calls[0][0]).toMatch(/2 sorry emails drafted\. Each one waits in Email drafts/))
  })

  it('Not a real problem drafts nothing', async () => {
    callImpl = () => Promise.resolve({ data: { status: 'dismissed' } })
    renderPage()
    fireEvent.click(screen.getByText('Not a real problem'))
    fireEvent.click(screen.getByText('Close it'))
    await waitFor(() => expect(calls).toEqual([{ op: 'dismiss', id: OPEN.id }]))
    await waitFor(() => expect(toast.success.mock.calls[0][0]).toMatch(/No emails were drafted/))
  })

  it('a fixed problem has no close buttons and links to Email drafts', () => {
    incidents = [{ ...OPEN, status: 'fixed', closedAt: '2026-12-14T10:00:00Z',
      emailSummary: { drafted: 1, alreadyDrafted: 0, skipped: 1, failed: 0, paidSince: 1 } }]
    renderPage()
    expect(screen.queryByText("It's fixed: write sorry emails")).not.toBeInTheDocument()
    expect(screen.getByText(/1 sorry email drafted, 1 already paid since, 1 could not be emailed\./)).toBeInTheDocument()
    expect(screen.getByText('Open Email drafts').getAttribute('href')).toBe('/admin/email-drafts')
  })

  it('says it could not load, for the list and for the people, never "none"', () => {
    failing = 'opsIncidents'
    const { unmount } = renderPage()
    expect(screen.getByText('Could not load the payment problems')).toBeInTheDocument()
    expect(screen.queryByText(/No payment problems so far/)).toBeNull()
    unmount()
    failing = `opsIncidents/${OPEN.id}/affected`
    renderPage()
    expect(screen.getByText('Could not load the people')).toBeInTheDocument()
    expect(screen.queryByText(/No people recorded/)).toBeNull()
  })

  it('counts one plain reason once', () => {
    expect(reasonCounts([{ reason: 'Lenco 500', count: 2 }, { reason: 'gateway timeout', count: 1 }, { reason: 'Wrong PIN', count: 5 }]))
      .toEqual([['Wrong PIN', 5], ['The payment company was not working', 3]])
  })

  it('describes each email result in plain words', () => {
    expect(emailLine({ email: { status: 'skipped', reason: 'opted-out' } })).toBe('No email: they turned off payment emails')
    expect(emailLine({ email: { status: 'paid-since' } })).toBe('Paid since, no email')
    expect(emailLine({})).toBe('')
    expect(summaryLine(null)).toBe('')
  })
})
