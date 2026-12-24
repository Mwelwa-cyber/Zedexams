import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const DAY = 86_400_000
const at = (ms) => ({ toDate: () => new Date(Date.now() - ms) })
// The live list: 200 hourly jobs, three days deep. The weekly audit is older.
const LIVE = Array.from({ length: 200 }, (_, i) => ({
  id: `v${i}`, agentId: 'vigil', status: 'done', input: { runType: 'hourly-monitor' }, createdAt: at(i * 20 * 60_000),
}))
const AUDIT = { id: 'audit1', agentId: 'cala', status: 'done', input: { runType: 'weekly-cbc-audit' }, createdAt: at(5 * DAY) }

const live = vi.hoisted(() => ({ jobs: [], waiting: [], control: [] }))
const docs = (rows) => ({ docs: rows.map((r) => ({ id: r.id, data: () => r })) })
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (_c, ...parts) => ({ waiting: parts.some((p) => p?.field === 'status'), agent: parts.find((p) => p?.field === 'agentId')?.value }),
  where: (field, _op, value) => ({ field, value }),
  orderBy: () => null,
  limit: () => null,
  onSnapshot: (q, opts, next) => {
    if (q.name === 'agentControl') { opts(docs(live.control)); return () => {} }
    next(docs(q.waiting ? live.waiting : live.jobs))
    return () => {}
  },
  getDocs: (q) => {
    if (q.agent === 'cala') return Promise.resolve(docs([{ ...AUDIT, id: 'c2', input: {}, createdAt: at(DAY) }, AUDIT]))
    if (q.agent === 'quill') return Promise.reject(new Error('offline'))
    return Promise.resolve(docs(q.agent === 'vigil' ? LIVE.slice(0, 1) : []))
  },
  getCountFromServer: (q) => Promise.resolve({ data: () => ({ count: { vigil: 168, cala: 2 }[q.agent] || 0 }) }),
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('./PlatformHealthPanel', () => ({ default: () => null }))
vi.mock('./DawnBriefingPanel', () => ({ default: () => null }))

const { default: AgentsDashboard } = await import('./AgentsDashboard.jsx')

beforeEach(() => { live.jobs = LIVE; live.waiting = []; live.control = [] })
const open = () => render(<MemoryRouter><AgentsDashboard /></MemoryRouter>)

describe('AgentsDashboard', () => {
  it('finds a weekly run and a full 7-day count that the newest 200 jobs do not hold', async () => {
    open()
    // Nothing under Technical details is read until it is opened.
    expect(screen.queryByText('Checking…')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Technical details/ }))
    expect(screen.getAllByText('Checking…').length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByText('170')).toBeInTheDocument())
    const audit = screen.getByText('Weekly syllabus check').closest('li')
    expect(audit.querySelector('a')).toHaveAttribute('href', '/admin/agents/jobs/audit1')
    // A read that failed is not reported as "never ran".
    expect(screen.getByText('Nightly check').closest('li')).toHaveTextContent('Could not check')
  })
  it('leads with the drafts to approve, not the automatic reports', () => {
    live.waiting = [
      { id: 'c1', department: 'content', status: 'awaiting_approval', input: { tool: 'lesson_plan', topic: 'Soil', grade: 'G6', subject: 'integrated_science' }, createdAt: at(DAY) },
      { id: 'r1', department: 'content', status: 'awaiting_approval', input: { runType: 'weekly-product-signal' }, createdAt: at(DAY) },
    ]
    open()
    expect(screen.getByText('Everything is working')).toBeInTheDocument()
    expect(screen.getByText('Drafts to approve (1)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lesson Plan: Soil/ })).toHaveAttribute('href', '/admin/agents/jobs/c1')
  })

  it('calls an old waiting job stuck, not working, and names a paused agent', () => {
    live.jobs = [{ id: 'old', agentId: 'aria', department: 'content', status: 'queued', input: {}, createdAt: at(2 * DAY) }, ...LIVE]
    live.control = [{ id: 'aria', paused: true }]
    open()
    expect(screen.getByText('1 job is stuck')).toBeInTheDocument()
    expect(screen.getByText(/Paused: Aria\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the job' })).toHaveAttribute('href', '/admin/agents/jobs/old')
  })
})
