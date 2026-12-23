import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const DAY = 86_400_000
const at = (ms) => ({ toDate: () => new Date(Date.now() - ms) })
// The live list: 200 hourly jobs, three days deep. The weekly audit is older.
const LIVE = Array.from({ length: 200 }, (_, i) => ({
  id: `v${i}`, agentId: 'vigil', status: 'done', input: { runType: 'hourly-monitor' }, createdAt: at(i * 20 * 60_000),
}))
const AUDIT = { id: 'audit1', agentId: 'cala', status: 'done', input: { runType: 'weekly-cbc-audit' }, createdAt: at(5 * DAY) }

const docs = (rows) => ({ docs: rows.map((r) => ({ id: r.id, data: () => r })) })
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  query: (_c, ...parts) => ({ agent: parts.find((p) => p?.field === 'agentId')?.value }),
  where: (field, _op, value) => ({ field, value }),
  orderBy: () => null,
  limit: () => null,
  onSnapshot: (_q, next) => { next(docs(LIVE)); return () => {} },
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

describe('AgentsDashboard', () => {
  it('finds a weekly run and a full 7-day count that the newest 200 jobs do not hold', async () => {
    render(<MemoryRouter><AgentsDashboard /></MemoryRouter>)
    expect(screen.getAllByText('Checking…').length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByText(/170 jobs in the last 7 days/)).toBeInTheDocument())
    const audit = screen.getByText('Weekly CBC audit').closest('li')
    expect(audit.querySelector('a')).toHaveAttribute('href', '/admin/agents/jobs/audit1')
    // A read that failed is not reported as "never ran".
    expect(screen.getByText('Nightly QA smoke').closest('li')).toHaveTextContent('Could not check')
  })
})
