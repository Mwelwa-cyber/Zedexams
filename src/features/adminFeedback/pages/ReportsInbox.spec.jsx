import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

// The page builds its callable at module load, so every call is routed
// through `calls` and the current `callImpl`. No real email is sent.
const calls = []
let callImpl
let reportDocs = []

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => (payload) => { calls.push(payload); return callImpl(payload) },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('react-router-dom', () => ({ Link: ({ children }) => children }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (c) => c,
  orderBy: () => null,
  limit: () => null,
  doc: (_db, col, id) => ({ col, id }),
  serverTimestamp: () => 'now',
  updateDoc: () => Promise.resolve(),
  onSnapshot: (_ref, next) => {
    next({ docs: reportDocs.map((d) => ({ id: d.id, data: () => d })) })
    return () => {}
  },
}))

const { default: ReportsInbox } = await import('./ReportsInbox.jsx')

const REPORT = {
  id: 'r1', name: 'Test Parent', email: 'parent@example.com', message: 'paid but locked',
  source: 'teacher-help-report', status: 'new', echoPriority: 'high',
  echoDraftReply: 'Hi Test,\n\nWe are looking into it.',
}

let confirmSpy
beforeEach(() => {
  calls.length = 0
  reportDocs = [REPORT]
  callImpl = () => Promise.resolve({ data: { status: 'sent', to: 'parent@example.com' } })
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => confirmSpy.mockRestore())

describe('ReportsInbox reply', () => {
  it('sends the edited reply to the report address after the admin confirms', async () => {
    render(<ReportsInbox />)
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.change(screen.getByTestId('report-reply-text'), { target: { value: 'Hi, it is fixed now.' } })
    fireEvent.click(screen.getByTestId('report-reply-send'))
    expect(confirmSpy).toHaveBeenCalledWith('Send this reply to parent@example.com?')
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'replyToReport', id: 'r1', text: 'Hi, it is fixed now.', to: 'parent@example.com' })
    expect(await screen.findByText('Reply sent to parent@example.com')).toBeInTheDocument()
  })

  it('sends nothing when the admin cancels the confirmation', () => {
    confirmSpy.mockReturnValue(false)
    render(<ReportsInbox />)
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.click(screen.getByTestId('report-reply-send'))
    expect(calls).toHaveLength(0)
  })

  it('shows the error and keeps the text when sending fails', async () => {
    callImpl = () => Promise.reject(new Error('The email could not be sent. Try again in a moment.'))
    render(<ReportsInbox />)
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.click(screen.getByTestId('report-reply-send'))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be sent')
    expect(screen.getByTestId('report-reply-text')).toHaveValue(REPORT.echoDraftReply)
  })

  it('has no Send button on a child safety report', () => {
    reportDocs = [{ ...REPORT, category: 'child_safety', source: 'learner-wrong-guardian' }]
    render(<ReportsInbox />)
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    expect(screen.queryByTestId('report-reply-send')).not.toBeInTheDocument()
    expect(screen.getByText(/not answered by email from here/)).toBeInTheDocument()
  })

  it('offers a reply box even before Echo has drafted one', () => {
    reportDocs = [{ ...REPORT, echoDraftReply: undefined }]
    render(<ReportsInbox />)
    fireEvent.click(screen.getByRole('button', { name: 'Write a reply' }))
    expect(screen.getByTestId('report-reply-text')).toHaveValue('')
    expect(screen.getByTestId('report-reply-send')).toBeDisabled()
  })

  it('shows when a reply was sent', () => {
    reportDocs = [{ ...REPORT, reply: { state: 'sent', to: 'parent@example.com', sentAt: new Date('2026-12-14T10:00:00Z') } }]
    render(<ReportsInbox />)
    expect(screen.getByTestId('report-replied')).toHaveTextContent('Replied')
    expect(screen.getByRole('button', { name: 'Write another reply' })).toBeInTheDocument()
  })
})
