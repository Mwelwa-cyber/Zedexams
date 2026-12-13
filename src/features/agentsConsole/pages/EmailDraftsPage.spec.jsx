import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

// The page builds its callable at module load, so every call is routed
// through `calls` and the current `callImpl`.
const calls = []
let callImpl
const controlWrites = []
let draftsDocs = []
let controlDoc = {}

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => (payload) => { calls.push(payload); return callImpl(payload) },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (c) => c,
  orderBy: () => null,
  limit: () => null,
  doc: (_db, col, id) => ({ col, id }),
  serverTimestamp: () => 'now',
  setDoc: (ref, data) => { controlWrites.push({ ref, data }); return Promise.resolve() },
  onSnapshot: (ref, next) => {
    if (ref.name === 'emailDrafts') {
      next({ docs: draftsDocs.map((d) => ({ id: d.id, data: () => d })) })
    } else {
      next({ exists: () => true, data: () => controlDoc })
    }
    return () => {}
  },
}))

const { default: EmailDraftsPage } = await import('./EmailDraftsPage.jsx')

const PENDING = {
  id: 'welcome_u1', uid: 'u1', role: 'learner', kind: 'welcome', status: 'pending',
  to: 'learner@example.com', name: 'Chanda', subject: 'Welcome to ZedExams, Chanda',
  text: 'Hi Chanda,\n\nWelcome!',
}

beforeEach(() => {
  calls.length = 0
  controlWrites.length = 0
  draftsDocs = [PENDING, { ...PENDING, id: 'sent1', status: 'sent', to: 'other@example.com' }]
  controlDoc = {}
  callImpl = () => Promise.resolve({ data: { status: 'sent' } })
})

describe('EmailDraftsPage', () => {
  it('marks a learner email that goes to the parent', async () => {
    draftsDocs = [{ ...PENDING, id: 'welcome_kid', audience: 'parent', to: 'parent@example.com', name: 'Natasha' }]
    render(<EmailDraftsPage />)
    expect(screen.getByText('👋 Welcome · to a parent')).toBeInTheDocument()
    expect(screen.getByText('the parent of Natasha')).toBeInTheDocument()
    expect(screen.getByText('parent@example.com')).toBeInTheDocument()
  })

  it('starts on Manual and shows only waiting drafts by default', async () => {
    render(<EmailDraftsPage />)
    expect(screen.getByRole('radio', { name: 'Manual' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(/every email waits here/)).toBeInTheDocument()
    expect(screen.getByText('learner@example.com')).toBeInTheDocument()
    expect(screen.queryByText('other@example.com')).not.toBeInTheDocument()
  })

  it('sends the edited subject and text when an admin approves', async () => {
    render(<EmailDraftsPage />)
    fireEvent.change(screen.getByDisplayValue('Welcome to ZedExams, Chanda'), { target: { value: 'Hello Chanda' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'approve', id: 'welcome_u1', subject: 'Hello Chanda', text: 'Hi Chanda,\n\nWelcome!' })
  })

  it('does not send edits when the draft was left as written', async () => {
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'reject', id: 'welcome_u1' })
  })

  it('asks before turning Auto on, and writes nothing until confirmed', async () => {
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('radio', { name: 'Auto' }))
    expect(controlWrites).toHaveLength(0)
    expect(screen.getByText(/Turn on Auto\?/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep Manual' }))
    expect(controlWrites).toHaveLength(0)

    fireEvent.click(screen.getByRole('radio', { name: 'Auto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, send automatically' }))
    await waitFor(() => expect(controlWrites).toHaveLength(1))
    expect(controlWrites[0].ref).toEqual({ col: 'agentControl', id: 'emailAgent' })
    expect(controlWrites[0].data).toMatchObject({ autoSend: true, autoSendChangedBy: 'admin1' })
  })

  it('shows Auto when the control doc says so, and switching back needs no confirm', async () => {
    controlDoc = { autoSend: true }
    render(<EmailDraftsPage />)
    expect(screen.getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Manual' }))
    await waitFor(() => expect(controlWrites).toHaveLength(1))
    expect(controlWrites[0].data).toMatchObject({ autoSend: false })
  })
})
