import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import AgentJobDetail from './AgentJobDetail.jsx'

// The job the mocked onSnapshot serves. Set per test before rendering.
let currentJob
const called = []
const updateDocMock = vi.fn(() => Promise.resolve())

// Mock the Firebase layer so this never touches a live app. onSnapshot
// immediately resolves with the current job (mirrors a Firestore read).
vi.mock('firebase/firestore', () => ({
  doc: (...args) => ({ __ref: args }),
  onSnapshot: (ref, _opts, onNext) => {
    onNext({ exists: () => Boolean(currentJob), id: 'job1', data: () => currentJob, metadata: { fromCache: !currentJob } })
    return () => {}
  },
  serverTimestamp: () => '__ts__',
  updateDoc: (...args) => updateDocMock(...args),
}))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_f, name) => (p) => { called.push([name, p]); return Promise.resolve({}) },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'admin-1' } }),
}))
vi.mock('react-router-dom', () => ({
  useParams: () => ({ jobId: 'job1' }),
  Link: ({ children, to }) => <a href={to}>{children}</a>,
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

const createdAt = { toDate: () => new Date('2026-06-21T03:00:00Z') }

// A weekly-audit rollup awaiting review (read-only qaEng job).
const AUDIT_JOB = {
  id: 'job1',
  agentId: 'cala',
  department: 'qaEng',
  status: 'awaiting_approval',
  input: { runType: 'weekly-cbc-audit' },
  output: {
    cala: { sampleSize: 20, audited: 6, aligned: 1, drifted: 5, errored: 0, skipped: 14, findings: [] },
  },
  createdAt,
}

// A content-line draft awaiting approval (the real publish gate).
const CONTENT_JOB = {
  id: 'job1',
  agentId: 'aria',
  department: 'content',
  status: 'awaiting_approval',
  input: { tool: 'worksheet', topic: 'Fractions' },
  output: {
    aria: { draft: { title: 'x' } },
    cala: {
      aligned: false,
      citations: [],
      gaps: [{ outcome: 'g:o1', text: 'covered?', note: 'Outcome not covered in draft.' }],
      drift: [],
    },
    reva: { verdict: 'approve' },
  },
  createdAt,
}

// An ops rollup (Vigil hourly monitor) — read-only, carries input.runType.
const VIGIL_JOB = {
  id: 'job1',
  agentId: 'vigil',
  department: 'qaEng',
  status: 'awaiting_approval',
  input: { runType: 'hourly-monitor' },
  output: { vigil: { ok: false, checks: [] } },
  createdAt,
}

// Compass lives in the content department but is still a read-only rollup —
// input.runType must win over department when routing the review panel.
const COMPASS_JOB = {
  id: 'job1',
  agentId: 'compass',
  department: 'content',
  status: 'awaiting_approval',
  input: { runType: 'weekly-product-signal', windowDays: 28 },
  output: { compass: { backlog: [], errors: [] } },
  createdAt,
}

beforeEach(() => {
  updateDocMock.mockClear()
})

describe('AgentJobDetail — approval vs acknowledge routing', () => {
  it('shows an Acknowledge panel (not Approve & publish) for an audit rollup', async () => {
    currentJob = AUDIT_JOB
    render(<AgentJobDetail />)

    expect(await screen.findByText('Mark as read')).toBeInTheDocument()
    expect(screen.getByText(/only a report/i)).toBeInTheDocument()
    // The content-line publish flow must NOT appear for a read-only audit.
    expect(screen.queryByText(/Publish this\?/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Approve and publish/i)).not.toBeInTheDocument()
    // And the audit summary card renders below it.
    expect(screen.getByText(/Weekly syllabus check: look/i)).toBeInTheDocument()
  })

  it('acknowledging writes status=approved with reviewer metadata', async () => {
    currentJob = AUDIT_JOB
    render(<AgentJobDetail />)

    fireEvent.click(await screen.findByText('Mark as read'))

    await waitFor(() => expect(updateDocMock).toHaveBeenCalledTimes(1))
    const fields = updateDocMock.mock.calls[0][1]
    expect(fields.status).toBe('approved')
    expect(fields.reviewedBy).toBe('admin-1')
    expect(fields.reviewedAt).toBe('__ts__')
  })

  it('keeps the Approve/Reject publish flow for a content-line draft', async () => {
    currentJob = CONTENT_JOB
    render(<AgentJobDetail />)

    expect(await screen.findByText(/Publish this\?/i)).toBeInTheDocument()
    expect(screen.queryByText('Mark as read')).not.toBeInTheDocument()
  })

  it('shows Acknowledge for an ops rollup carrying input.runType (Vigil)', async () => {
    currentJob = VIGIL_JOB
    render(<AgentJobDetail />)

    expect(await screen.findByText('Mark as read')).toBeInTheDocument()
    expect(screen.queryByText(/Approve and publish/i)).not.toBeInTheDocument()
  })

  it('shows Acknowledge for a content-department rollup (Compass) — runType wins over department', async () => {
    currentJob = COMPASS_JOB
    render(<AgentJobDetail />)

    expect(await screen.findByText('Mark as read')).toBeInTheDocument()
    expect(screen.queryByText(/Publish this\?/i)).not.toBeInTheDocument()
  })
  it('puts the warnings and the draft before the decision, and repeats the warning in it', async () => {
    currentJob = { ...CONTENT_JOB, output: { ...CONTENT_JOB.output, aria: { generationId: 'gen1', draft: { title: 'x' } } } }
    render(<AgentJobDetail />)
    const decision = await screen.findByText('Publish this?')
    const link = screen.getByRole('link', { name: 'Open the draft' })
    expect(link).toHaveAttribute('href', '/admin/generations/gen1')
    expect(link.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByText(/does not cover this outcome/)).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Publish anyway' })).toBeInTheDocument()
  })

  it('says why a job failed in plain words, with Try again only when the draft was kept', async () => {
    currentJob = { ...CONTENT_JOB, status: 'failed', error: 'Aria could not write this worksheet. The AI took too long.', output: {} }
    const { unmount } = render(<AgentJobDetail />)
    expect(await screen.findByText('The AI was busy or took too long.')).toBeInTheDocument()
    expect(screen.getByText(/Start the document again/)).toBeInTheDocument()
    expect(screen.queryByText(/ANTHROPIC_API_KEY/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    unmount()
    currentJob = { ...CONTENT_JOB, status: 'failed', error: 'Reva: the review could not be read.' }
    render(<AgentJobDetail />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(called).toEqual([['retryAgentJob', { jobId: 'job1' }]])
  })

  it('says a job that never moved is stuck, and can close it', async () => {
    currentJob = { ...CONTENT_JOB, status: 'queued', output: {} }
    render(<AgentJobDetail />)
    fireEvent.click(await screen.findByRole('button', { name: 'Close this job' }))
    await waitFor(() => expect(updateDocMock.mock.calls[0][1].status).toBe('rejected'))
  })

  it('does not call a job missing when it could not look', async () => {
    vi.useFakeTimers()
    currentJob = null
    render(<AgentJobDetail />)
    await act(() => vi.advanceTimersByTimeAsync(7_000))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load this job')
    expect(screen.queryByText('Job not found')).not.toBeInTheDocument()
    vi.useRealTimers()
  })
})
