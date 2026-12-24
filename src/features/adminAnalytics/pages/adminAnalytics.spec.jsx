/** The three report pages: true numbers, plain sentences, and no "nothing here" when offline. */
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const fs = vi.hoisted(() => ({ rows: {}, blind: false, counts: {}, asked: [] }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {}, auth: {} }))
vi.mock('firebase/firestore', async () => {
  const snapOf = (rows, fromCache = false) => {
    const docs = rows.map((r) => ({ id: r.id, data: () => r, exists: () => true }))
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache }, forEach: (f) => docs.forEach(f) }
  }
  return {
    collection: (_db, name) => ({ name }),
    doc: (_db, name) => ({ name }),
    query: (ref, ...parts) => ({ name: ref.name, parts }),
    where: (...w) => ({ w }), orderBy: () => ({}), limit: () => ({}), startAfter: () => ({}),
    getDocs: async (q) => { fs.asked.push(q); return fs.blind ? snapOf([], true) : snapOf(fs.rows[q.name] || []) },
    getDoc: async () => ({ exists: () => false, metadata: {} }),
    getCountFromServer: async (q) => { if (fs.blind) throw new Error('offline'); return { data: () => ({ count: fs.counts[q.name] ?? 0 }) } },
    Timestamp: { fromDate: (d) => d, fromMillis: (ms) => new Date(ms) },
  }
})
const adminData = vi.hoisted(() => ({ countLearners: vi.fn(), getWeekOnWeek: vi.fn() }))
vi.mock('../../../hooks/firestore/adminData', () => adminData)
vi.mock('../../../utils/adminUserDirectory', () => ({
  loadUserDirectory: async () => ({ a1: { name: 'Mahenga' }, u1: { name: 'Ruth Banda' } }),
}))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import AdminActivityLog from './AdminActivityLog'
import AdminAnalytics from './AdminAnalytics'
import AdminVisitors from './AdminVisitors'

const show = (page, at = '/') => render(<MemoryRouter initialEntries={[at]}>{page}</MemoryRouter>)

beforeEach(() => {
  Object.assign(fs, { rows: {}, blind: false, counts: {}, asked: [] })
  adminData.countLearners.mockResolvedValue(188)
  adminData.getWeekOnWeek.mockResolvedValue({ accounts: [7, 5], payments: [0, 2] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('the activity log says who did what to whom, with codes folded away', async () => {
  fs.rows.adminAuditLogs = [{ id: 'l1', action: 'user.role_change', actorUid: 'a1', targetType: 'user', targetId: 'u1', before: { role: 'learner' }, after: { role: 'teacher' } }]
  show(<AdminActivityLog />)
  expect(await screen.findByRole('link', { name: 'Ruth Banda' })).toHaveAttribute('href', '/admin/users/u1')
  expect(screen.getByText('Mahenga')).toBeInTheDocument()
  expect(screen.getByText(/"user.role_change"/).closest('details')).not.toHaveAttribute('open')
})

it('the activity log keeps its search in the address', async () => {
  fs.rows.adminAuditLogs = [{ id: 'l1', action: 'settings.update', actorUid: 'a1', targetType: 'settings', targetId: 'global' }]
  show(<AdminActivityLog />, '/admin/activity-log?q=nobody')
  expect(await screen.findByText('Nothing matches in the newest 1.')).toBeInTheDocument()
  expect(screen.getByLabelText('Search the activity log')).toHaveValue('nobody')
})

it.each([['activity log', AdminActivityLog], ['visitors', AdminVisitors]])('an empty answer from the device is not "nothing" (%s)', async (_n, Page) => {
  fs.blind = true
  show(<Page />)
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  expect(screen.queryByText(/Nothing here yet/)).toBeNull()
})

it('analytics sets this week beside last week and uses the one learner count', async () => {
  fs.rows.results = [{ id: 'r1', subject: 'integrated_science', percentage: 50, quizId: 'q1', quizTitle: 'Soils' }]
  show(<AdminAnalytics />)
  expect(await screen.findByText('188')).toBeInTheDocument()
  expect(screen.getByText('New accounts, last 7 days').parentElement).toHaveTextContent(/7.*5/)
  expect(await screen.findByText('Integrated Science')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Soils/ })).toHaveAttribute('href', '/admin/quizzes/q1/edit')
})

it('analytics shows a dash, not a zero, for a number it could not read', async () => {
  fs.blind = true
  adminData.countLearners.mockRejectedValue(new Error('offline'))
  adminData.getWeekOnWeek.mockResolvedValue({ accounts: [null, null], payments: [null, null] })
  show(<AdminAnalytics />)
  expect(await screen.findByText('Some numbers could not be loaded')).toBeInTheDocument()
  await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThan(4))
})

it('a day bar tells its numbers when tapped', async () => {
  const key = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10)
  fs.rows.visitorStats = [{ id: key, date: key, pageviews: 42, uniqueVisitors: 9 }]
  show(<AdminVisitors />)
  const bars = await screen.findAllByRole('button', { name: /42/ })
  fireEvent.click(bars[bars.length - 1])
  expect(screen.getAllByText(/42/).length).toBeGreaterThan(0)
})
