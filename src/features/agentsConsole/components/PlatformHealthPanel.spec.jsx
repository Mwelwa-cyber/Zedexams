import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import PlatformHealthPanel from './PlatformHealthPanel.jsx'

// What getPlatformHealth does for the current test. The panel builds its
// callables at module load, so the mock routes through this indirection.
let healthImpl
const asked = []

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_fns, name) => (payload) => {
    if (name === 'getPlatformHealth') asked.push(payload)
    if (name === 'getPlatformHealth') return healthImpl(payload)
    return Promise.resolve({ data: {} })
  },
}))
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('react-router-dom', () => ({ Link: ({ children }) => children }))

const HEALTHY_SNAPSHOT = {
  checkedAt: 1,
  anthropic: { ok: true, keyMissing: false, model: 'test-model' },
  agentControl: {
    aria: { exists: true, paused: false },
    cala: { exists: true, paused: false },
    reva: { exists: true, paused: false },
    pubo: { exists: true, paused: false },
    quill: { exists: true, paused: false },
    vex: { exists: true, paused: false },
  },
  missingAgentControlDocs: [],
  kb: { activeVersion: 'v1', totalTopics: 90, byGrade: { G6: 90 }, bySubject: {} },
  recentJobs: { total: 50, byStatus: { done: 50 }, last: null },
}

beforeEach(() => {
  asked.length = 0
  healthImpl = () => Promise.resolve({ data: HEALTHY_SNAPSHOT })
})

describe('PlatformHealthPanel', () => {
  it('renders the healthy snapshot as Ready', async () => {
    render(<PlatformHealthPanel />)
    await waitFor(() => expect(screen.getByText('Answers')).toBeInTheDocument())
    expect(screen.getByText('Ready')).toBeInTheDocument()
    // Opening the page does not pay for a new test of the AI.
    expect(asked).toEqual([{}])
    expect(screen.getByText('90 topics')).toBeInTheDocument()
    expect(screen.getByText('50 jobs')).toBeInTheDocument()
  })

  it('shows unknown state — not false failures — when the snapshot call rejects', async () => {
    // Regression: getPlatformHealth used to reject superAdmins with
    // "Admins only.", and the panel rendered the null snapshot as
    // "Down" and "No jobs yet" over a healthy pipeline.
    healthImpl = () => Promise.reject(new Error('Admins only.'))
    render(<PlatformHealthPanel />)
    await waitFor(() => expect(screen.getByText(/Could not check\. Look at your connection/)).toBeInTheDocument())

    expect(screen.getByText('Not known')).toBeInTheDocument()
    expect(screen.getAllByText('Could not check')).toHaveLength(3)
    expect(screen.queryByText('No answer')).not.toBeInTheDocument()
    expect(screen.queryByText('No jobs yet')).not.toBeInTheDocument()
    expect(screen.queryByText('Needs attention')).not.toBeInTheDocument()
  })

  it('drops a stale snapshot when a later Refresh fails', async () => {
    render(<PlatformHealthPanel />)
    await waitFor(() => expect(screen.getByText('Ready')).toBeInTheDocument())

    healthImpl = () => Promise.reject(new Error('deadline-exceeded'))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(screen.getByText(/Could not check\. Look/)).toBeInTheDocument())

    expect(screen.getByText('Not known')).toBeInTheDocument()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
    expect(screen.queryByText('Answers')).not.toBeInTheDocument()
  })

  it('still surfaces real failures when the snapshot itself reports them', async () => {
    healthImpl = () => Promise.resolve({
      data: {
        ...HEALTHY_SNAPSHOT,
        anthropic: { ok: false, keyMissing: false, model: 'test-model', error: 'Anthropic returned 500: boom' },
      },
    })
    render(<PlatformHealthPanel />)
    await waitFor(() => expect(screen.getByText('No answer')).toBeInTheDocument())
    expect(screen.getByText('Needs attention')).toBeInTheDocument()
    expect(screen.getByText('The AI did not answer')).toBeInTheDocument()
    expect(screen.queryByText(/500: boom/)).not.toBeInTheDocument()
  })

  it('treats an agent that is not set up as on, and Refresh pays for a new test', async () => {
    healthImpl = () => Promise.resolve({
      data: { ...HEALTHY_SNAPSHOT, agentControl: { cala: { exists: false, paused: false } }, missingAgentControlDocs: ['cala'] },
    })
    render(<PlatformHealthPanel />)
    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set up 1 agent' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(asked).toEqual([{}, { fresh: true }]))
  })

  it('shows whether the backup account is set and answers', async () => {
    healthImpl = () => Promise.resolve({ data: { ...HEALTHY_SNAPSHOT, backup: { set: false } } })
    const { unmount } = render(<PlatformHealthPanel />)
    expect(await screen.findByText('Not set')).toBeInTheDocument()
    // No backup is not a fault.
    expect(screen.getByText('Ready')).toBeInTheDocument()
    unmount()

    healthImpl = () => Promise.resolve({ data: { ...HEALTHY_SNAPSHOT, backup: { set: true, ok: true } } })
    render(<PlatformHealthPanel />)
    await waitFor(() => expect(screen.getAllByText('Answers')).toHaveLength(2))
  })
})
