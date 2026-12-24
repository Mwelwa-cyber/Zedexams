import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const listeners = []
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../feedback', () => ({
  FEEDBACK_TYPES: [{ value: 'feature', label: '💡 Idea' }],
  FEEDBACK_STATUSES: ['new', 'planned', 'done', 'declined'],
  STUDIO_FEEDBACK_TYPE: { value: 'studio', label: '⭐ Studio rating' },
}))
vi.mock('../../studioFeedback', () => ({ STUDIO_FEEDBACK_RATING_LABELS: [], studioToolLabel: () => '' }))
const replies = []
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => async (data) => { replies.push(data); return { data: { to: data.to } } },
}))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), orderBy: () => null, limit: () => null,
  doc: () => ({}), updateDoc: vi.fn(), serverTimestamp: () => null,
  onSnapshot: (_q, _options, next, fail) => { listeners.push({ next, fail }); return () => {} },
}))

import { act } from 'react'
import FeedbackInbox from './FeedbackInbox'

const open = (at = '/') => render(<MemoryRouter initialEntries={[at]}><FeedbackInbox /></MemoryRouter>)

describe('FeedbackInbox', () => {
  it('says a failed load failed, and tries again with a new listener', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    open()
    act(() => listeners[0].fail(new Error('permission-denied')))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load suggestions')
    expect(screen.queryByText(/No suggestions have come in yet/)).not.toBeInTheDocument()
    expect(screen.queryByText('0 new')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(listeners).toHaveLength(2)
    act(() => listeners[1].next({ docs: [] }))
    expect(screen.getByText(/No suggestions have come in yet/)).toBeInTheDocument()
  })

  it('does not call the empty copy an offline device holds an empty inbox', () => {
    vi.useFakeTimers()
    listeners.length = 0
    open()
    act(() => listeners[0].next({ docs: [], metadata: { fromCache: true } }))
    expect(screen.queryByText(/No suggestions have come in yet/)).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(7000))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load suggestions')
    act(() => listeners[0].next({ docs: [], metadata: { fromCache: false } }))
    expect(screen.getByText(/No suggestions have come in yet/)).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('opens on the new ones, and the address can ask for the rest', () => {
    const docs = [{ id: 'a', status: 'new', type: 'feature', message: 'Add more maps' }, { id: 'b', status: 'done', type: 'feature', message: 'Bigger words' }]
      .map((d) => ({ id: d.id, data: () => d }))
    listeners.length = 0
    const { unmount } = open()
    act(() => listeners[0].next({ docs }))
    expect(screen.getByText('Add more maps')).toBeInTheDocument()
    expect(screen.queryByText('Bigger words')).toBeNull()
    unmount()
    open('/?status=all')
    act(() => listeners[1].next({ docs }))
    expect(screen.getByText('Bigger words')).toBeInTheDocument()
  })

  it('answers a suggestion by email, after asking, and offers nothing without an address', async () => {
    const docs = [{ id: 'a', type: 'feature', message: 'Add more maps', email: 'chanda@example.com' }, { id: 'b', type: 'feature', message: 'No address' }]
      .map((d) => ({ id: d.id, data: () => d }))
    listeners.length = 0
    open()
    act(() => listeners[0].next({ docs }))
    const write = screen.getAllByRole('button', { name: 'Write a reply' })
    expect(write).toHaveLength(1)
    fireEvent.click(write[0])
    fireEvent.change(screen.getByLabelText('Reply to chanda@example.com'), { target: { value: 'Thank you, we will.' } })
    fireEvent.click(screen.getByTestId('report-reply-send'))
    expect(replies).toHaveLength(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Send reply' }).at(-1))
    await waitFor(() => expect(replies).toEqual([{ op: 'replyToReport', kind: 'feedback', id: 'a', text: 'Thank you, we will.', to: 'chanda@example.com' }]))
  })

  it('after a kept reply is sent, the box is empty and says nothing about a failed or unsent reply', async () => {
    localStorage.setItem('zedexams:admin-reply:a', 'Hello, thank you.')
    const row = { type: 'feature', message: 'Add more maps', email: 'chanda@example.com', echoDraftReply: 'A suggested reply' }
    const show = (data) => act(() => listeners.at(-1).next({ docs: [{ id: 'a', data: () => data }] }))
    open()
    show(row)
    expect(screen.getByText(/This is the reply you had started/)).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('report-reply-send'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Send reply' }).at(-1))
    await waitFor(() => expect(screen.queryByTestId('report-reply-text')).toBeNull())
    show({ ...row, reply: { state: 'sent', to: 'chanda@example.com', sentAt: 1 } })
    fireEvent.click(screen.getByRole('button', { name: 'Write another reply' }))
    expect(screen.getByTestId('report-reply-text')).toHaveValue('')
    expect(screen.getByTestId('report-reply-send')).toBeDisabled()
    expect(screen.queryByText(/It is not sent yet/)).toBeNull()
    expect(screen.queryByText(/A computer wrote this/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(localStorage.getItem('zedexams:admin-reply:a')).toBeNull()
  })
})
