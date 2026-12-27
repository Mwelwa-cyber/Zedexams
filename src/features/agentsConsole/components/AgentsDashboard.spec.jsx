import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const DAY = 86_400_000
const at = (ms) => ({ toDate: () => new Date(Date.now() - ms) })
// The live list: 200 hourly jobs, three days deep. Echo's last run is older.
const LIVE = Array.from({ length: 200 }, (_, i) => ({
  id: `v${i}`, agentId: 'vigil', status: 'done', input: { runType: 'hourly-monitor' }, createdAt: at(i * 20 * 60_000),
}))
const OLD = { id: 'echo1', agentId: 'echo', status: 'done', input: { runType: 'support-triage' }, createdAt: at(5 * DAY) }

const live = vi.hoisted(() => ({ jobs: [], control: [] }))
const docs = (rows) => ({ docs: rows.map((r) => ({ id: r.id, data: () => r })) })
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (_c, ...parts) => ({ agent: parts.find((p) => p?.field === 'agentId')?.value }),
  where: (field, _op, value) => ({ field, value }),
  orderBy: () => null,
  limit: () => null,
  onSnapshot: (q, opts, next) => {
    if (q.name === 'agentControl') { opts(docs(live.control)); return () => {} }
    next(docs(live.jobs))
    return () => {}
  },
  getDocs: (q) => {
    if (q.agent === 'echo') return Promise.resolve(docs([OLD]))
    if (q.agent === 'marshal') return Promise.reject(new Error('offline'))
    return Promise.resolve(docs(q.agent === 'vigil' ? LIVE.slice(0, 1) : []))
  },
  getCountFromServer: (q) => Promise.resolve({ data: () => ({ count: { vigil: 168, echo: 2 }[q.agent] || 0 }) }),
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('./PlatformHealthPanel', () => ({ default: () => null }))

const { default: AgentsDashboard } = await import('./AgentsDashboard.jsx')

beforeEach(() => { live.jobs = LIVE; live.control = [] })
const open = () => render(<MemoryRouter><AgentsDashboard /></MemoryRouter>)

describe('AgentsDashboard', () => {
  it('finds an older run and a full 7-day count that the newest 200 jobs do not hold', async () => {
    open()
    // Nothing under Technical details is read until it is opened.
    expect(screen.queryByText('Checking…')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Technical details/ }))
    expect(screen.getAllByText('Checking…').length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByText('170')).toBeInTheDocument())
    const old = screen.getByText('Messages sorted').closest('li')
    expect(old.querySelector('a')).toHaveAttribute('href', '/admin/agents/jobs/echo1')
    // A read that failed is not reported as "never ran".
    expect(screen.getByText('Check of the agents').closest('li')).toHaveTextContent('Could not check')
  })
  it('calls an old waiting job stuck, not working, and names a paused agent', () => {
    live.jobs = [{ id: 'old', agentId: 'aria', department: 'content', status: 'queued', input: {}, createdAt: at(2 * DAY) }, ...LIVE]
    live.control = [{ id: 'till', paused: true }]
    open()
    expect(screen.getByText('1 job is stuck')).toBeInTheDocument()
    expect(screen.getByText(/Paused: Till\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the job' })).toHaveAttribute('href', '/admin/agents/jobs/old')
  })
})
