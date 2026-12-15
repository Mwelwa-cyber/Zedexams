import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({ docs: [], download: vi.fn(), queries: [] }))

vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../utils/csvExport', () => ({ downloadCSV: (...a) => h.download(...a) }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  orderBy: (field, dir) => ({ orderBy: field, dir }),
  limit: (n) => ({ limit: n }),
  query: (c, ...parts) => { h.queries.push({ c, parts }); return c },
  getDocs: () => Promise.resolve({ docs: h.docs.map((d) => ({ id: d.email, data: () => d })) }),
}))

const { default: NewsletterSubscribersPanel, subscriberRows, safeCell } = await import('./NewsletterSubscribersPanel.jsx')

const day = (iso) => ({ toDate: () => new Date(iso) })

beforeEach(() => {
  h.download.mockReset()
  h.queries.length = 0
  h.docs = [
    { email: 'a@example.com', source: 'marketing-footer', ip: '1.2.3.4', createdAt: day('2026-12-14T10:00:00Z'), unsubscribedAt: null },
    { email: 'b@example.com', source: 'marketing-footer', ip: '5.6.7.8', createdAt: day('2026-12-01T10:00:00Z'), unsubscribedAt: day('2026-12-10T10:00:00Z') },
  ]
})

describe('NewsletterSubscribersPanel', () => {
  it('reads newsletterSubscribers and counts who is still subscribed', async () => {
    render(<NewsletterSubscribersPanel onClose={() => {}} />)
    expect(await screen.findByText('1 subscribed')).toBeInTheDocument()
    expect(screen.getByText(/1 unsubscribed/)).toBeInTheDocument()
    expect(h.queries[0].c.name).toBe('newsletterSubscribers')
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(screen.queryByText('b@example.com')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Show unsubscribed too'))
    expect(screen.getByText('b@example.com')).toBeInTheDocument()
  })

  it('downloads a CSV without the signup IP', async () => {
    render(<NewsletterSubscribersPanel onClose={() => {}} />)
    await screen.findByText('1 subscribed')
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))
    expect(h.download).toHaveBeenCalledTimes(1)
    const [name, rows] = h.download.mock.calls[0]
    expect(name).toMatch(/^zedexams-newsletter-subscribers-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(rows).toEqual([
      { email: 'a@example.com', signed_up: '2026-12-14', status: 'subscribed', unsubscribed_on: '', source: 'marketing-footer' },
      { email: 'b@example.com', signed_up: '2026-12-01', status: 'unsubscribed', unsubscribed_on: '2026-12-10', source: 'marketing-footer' },
    ])
    expect(JSON.stringify(rows)).not.toContain('1.2.3.4')
  })

  it('writes a cell a spreadsheet would run as a formula as plain text', () => {
    expect(safeCell('=HYPERLINK("x")@evil.com')).toBe('\'=HYPERLINK("x")@evil.com')
    expect(safeCell('ok@example.com')).toBe('ok@example.com')
    expect(subscriberRows([{ email: '+1@x.com' }])[0].email).toBe('\'+1@x.com')
  })
})
