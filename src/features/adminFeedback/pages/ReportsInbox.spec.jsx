import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'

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
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
const updateDoc = vi.hoisted(() => vi.fn(() => Promise.resolve()))
let failing = false
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (c) => c,
  orderBy: () => null,
  limit: () => null,
  doc: (_db, col, id) => ({ col, id }),
  serverTimestamp: () => 'now',
  updateDoc,
  onSnapshot: (_ref, _options, next, fail) => {
    if (failing) { fail(new Error('refused')); return () => {} }
    next({ docs: reportDocs.map((d) => ({ id: d.id, data: () => d })) })
    return () => {}
  },
}))

const { default: ReportsInbox } = await import('./ReportsInbox.jsx')
const { MemoryRouter } = await import('react-router-dom')
const open = () => render(<MemoryRouter><ReportsInbox /></MemoryRouter>)
const dialog = () => within(screen.getByRole('alertdialog'))

const REPORT = {
  id: 'r1', name: 'Test Parent', email: 'parent@example.com', message: 'paid but locked',
  source: 'teacher-help-report', status: 'new', echoPriority: 'high',
  echoDraftReply: 'Hi Test,\n\nWe are looking into it.',
}

beforeEach(() => {
  calls.length = 0
  reportDocs = [REPORT]
  callImpl = () => Promise.resolve({ data: { status: 'sent', to: 'parent@example.com' } })
  failing = false
  vi.clearAllMocks()
  localStorage.clear()
})

describe('ReportsInbox reply', () => {
  it('opens the WhatsApp chat of somebody who asked the helper for a person', () => {
    const asked = { ...REPORT, source: 'whatsapp', email: undefined, phone: '+260970000001' }
    reportDocs = [
      { ...asked, id: 'w1' },
      { ...asked, id: 'w2', phone: 'WhatsApp @chanda.m (phone number hidden)' },
      { ...asked, id: 'w3', category: 'child_safety', priority: 'urgent' },
    ]
    open()
    const links = screen.getAllByRole('link', { name: 'Answer on WhatsApp' })
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://wa.me/260970000001'])
    expect(screen.queryByRole('link', { name: /chanda/ })).toBeNull()
  })

  it('sends the edited reply to the report address after the admin confirms', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.change(screen.getByTestId('report-reply-text'), { target: { value: 'Hi, it is fixed now.' } })
    fireEvent.click(screen.getByTestId('report-reply-send'))
    expect(calls).toHaveLength(0)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Send this reply to parent@example.com?')
    fireEvent.click(dialog().getByRole('button', { name: 'Send reply' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'replyToReport', kind: 'report', id: 'r1', text: 'Hi, it is fixed now.', to: 'parent@example.com' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Reply sent to parent@example.com'))
    // Then it asks whether that settles it.
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, mark it done' }))
    await waitFor(() => expect(updateDoc.mock.calls[0][1]).toMatchObject({ status: 'done' }))
  })

  it('sends nothing when the admin cancels the confirmation', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.click(screen.getByTestId('report-reply-send'))
    fireEvent.click(dialog().getByRole('button', { name: 'Go back' }))
    expect(calls).toHaveLength(0)
  })

  it('shows the error and keeps the text when sending fails', async () => {
    callImpl = () => Promise.reject(new Error('The email could not be sent. Try again in a moment.'))
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.click(screen.getByTestId('report-reply-send'))
    fireEvent.click(dialog().getByRole('button', { name: 'Send reply' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be sent')
    expect(screen.getByTestId('report-reply-text')).toHaveValue(REPORT.echoDraftReply)
  })

  it('keeps a reply that was not sent, and drops it once it is', async () => {
    const { unmount } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Show suggested reply' }))
    fireEvent.change(screen.getByTestId('report-reply-text'), { target: { value: 'Half a rep' } })
    unmount()
    open()
    expect(screen.getByTestId('report-reply-text')).toHaveValue('Half a rep')
    expect(screen.getByText(/the reply you had started/)).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('report-reply-send'))
    fireEvent.click(dialog().getByRole('button', { name: 'Send reply' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(localStorage).toHaveLength(0)
  })

  it('says it could not load, never "no reports"', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    failing = true
    open()
    expect(screen.getByText('Could not load the reports')).toBeInTheDocument()
    expect(screen.queryByText(/No reports have come in/)).toBeNull()
  })

  it('a child safety report has no written reply: it says what to do, and wants a note before it is done', async () => {
    reportDocs = [{ ...REPORT, category: 'child_safety', source: 'learner-wrong-guardian', learnerId: 'l1', reportedGuardianUid: 'g1' }]
    open()
    expect(screen.queryByText(/suggested reply/)).toBeNull()
    expect(screen.queryByTestId('report-reply-send')).toBeNull()
    expect(screen.getByRole('link', { name: 'Childline Zambia on 116' })).toHaveAttribute('href', 'tel:116')
    expect(screen.getByRole('link', { name: /learner.s account/ })).toHaveAttribute('href', '/admin/users/l1')
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }))
    const save = dialog().getByRole('button', { name: 'Save and mark done' })
    expect(save).toBeDisabled()
    expect(updateDoc).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('What you did'), { target: { value: 'Phoned the school.' } })
    fireEvent.click(save)
    await waitFor(() => expect(updateDoc.mock.calls[0][1]).toMatchObject({ status: 'done', handledNote: 'Phoned the school.' }))
  })

  it('offers a reply box even before Echo has drafted one', () => {
    reportDocs = [{ ...REPORT, echoDraftReply: undefined }]
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Write a reply' }))
    expect(screen.getByTestId('report-reply-text')).toHaveValue('')
    expect(screen.getByTestId('report-reply-send')).toBeDisabled()
  })

  it('shows when a reply was sent', () => {
    reportDocs = [{ ...REPORT, reply: { state: 'sent', to: 'parent@example.com', sentAt: new Date('2026-12-14T10:00:00Z') } }]
    open()
    expect(screen.getByTestId('report-replied')).toHaveTextContent('Replied')
    expect(screen.getByRole('button', { name: 'Write another reply' })).toBeInTheDocument()
  })
})
