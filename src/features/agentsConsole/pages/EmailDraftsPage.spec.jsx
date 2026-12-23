import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

// The page builds its callable at module load, so every call is routed
// through `calls` and the current `callImpl`.
const calls = []
let callImpl
const controlWrites = []
let draftsDocs = []
let controlDoc = {}
let postaDoc = null
let listError = null

vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => (payload) => { calls.push(payload); return callImpl(payload) },
}))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (c, ...parts) => ({
    name: c.name,
    status: parts.find((p) => p?.status)?.status,
    max: parts.find((p) => p?.max)?.max ?? Infinity,
  }),
  where: (_field, _op, status) => ({ status }),
  orderBy: () => null,
  limit: (max) => ({ max }),
  getCountFromServer: (q) => Promise.resolve({
    data: () => ({ count: draftsDocs.filter((d) => !q.status || d.status === q.status).length }),
  }),
  doc: (_db, col, id) => ({ col, id }),
  serverTimestamp: () => 'now',
  setDoc: (ref, data) => { controlWrites.push({ ref, data }); return Promise.resolve() },
  onSnapshot: (ref, next, onError) => {
    if (ref.name === 'emailDrafts') {
      if (listError?.(ref)) { onError(listError(ref)); return () => {} }
      const rows = draftsDocs.filter((d) => !ref.status || d.status === ref.status).slice(0, ref.max)
      next({ docs: rows.map((d) => ({ id: d.id, data: () => d })) })
    } else if (ref.id === 'posta') {
      next({ exists: () => postaDoc !== null, data: () => postaDoc })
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
  postaDoc = null
  listError = null
  callImpl = () => Promise.resolve({ data: { status: 'sent' } })
})

describe('EmailDraftsPage', () => {
  it('still shows a waiting email that hundreds of newer sent ones came after', async () => {
    draftsDocs = [
      ...Array.from({ length: 350 }, (_, i) => ({ ...PENDING, id: `sent${i}`, status: 'sent', to: `s${i}@example.com` })),
      { ...PENDING, id: 'old', to: 'old@example.com' },
    ]
    render(<EmailDraftsPage />)
    expect(screen.getByText('old@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sent (350)' })).toBeInTheDocument()
  })

  it('offers Show more when a tab holds more than it is showing', async () => {
    draftsDocs = Array.from({ length: 201 }, (_, i) => ({ ...PENDING, id: `p${i}`, to: `p${i}@example.com` }))
    render(<EmailDraftsPage />)
    expect(screen.queryByText('p200@example.com')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getByText('p200@example.com')).toBeInTheDocument()
  }, 20_000)

  it('uses the mixed list while the status index builds, and never calls a failed read empty', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    listError = (q) => (q.status ? { code: 'failed-precondition' } : null)
    const { unmount } = render(<EmailDraftsPage />)
    expect(screen.getAllByRole('article')).toHaveLength(1)
    unmount()
    listError = () => ({ code: 'unavailable' })
    render(<EmailDraftsPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load these emails')
    expect(screen.queryByText(/No emails are waiting/)).not.toBeInTheDocument()
    console.error.mockRestore()
  })

  it('says Posta is paused when it was paused from its agent page', () => {
    postaDoc = { paused: true }
    render(<EmailDraftsPage />)
    expect(screen.getByText(/Posta is paused/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft new emails now' })).toBeDisabled()
  })

  it('marks a learner email that goes to the parent', async () => {
    draftsDocs = [{ ...PENDING, id: 'welcome_kid', sendTo: 'parent', to: 'parent@example.com', name: 'Natasha' }]
    render(<EmailDraftsPage />)
    expect(screen.getByText('👋 Welcome · to a parent')).toBeInTheDocument()
    expect(screen.getByText('the parent of Natasha')).toBeInTheDocument()
    expect(screen.getByText('parent@example.com')).toBeInTheDocument()
  })

  it('shows what a draft was written from, so the admin can check it before approving', async () => {
    draftsDocs = [
      { ...PENDING, activity: { type: 'note' }, basedOn: ['Unfinished note: Plants (Science), 60% read'] },
      { ...PENDING, id: 'welcome_u2', activity: null, basedOn: ['Nothing made in the studios yet'] },
      { ...PENDING, id: 'welcome_u3' },
    ]
    render(<EmailDraftsPage />)
    expect(screen.getByText('Written from what they did')).toBeInTheDocument()
    expect(screen.getByText('Unfinished note: Plants (Science), 60% read')).toBeInTheDocument()
    expect(screen.getByText('Nothing to mention yet, so this is the general email')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Why this email')).toHaveLength(2)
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

  it('has no way to write an email until Write email is pressed, and saving sends nothing', async () => {
    callImpl = (p) => Promise.resolve({ data:
      p.op === 'previewAudience' ? { label: 'All Grade 7 learners', inGroup: 5, canEmail: 3, leftOut: { 'opted-out': 2 } }
        : p.op === 'compose' ? { id: 'custom_1', recipients: 3 }
          : {} })
    render(<EmailDraftsPage />)
    expect(screen.queryByRole('region', { name: 'Write an email' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Write email/ }))
    expect(screen.getByRole('region', { name: 'Write an email' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: '7' } })
    await waitFor(() => expect(screen.getByText(/in All Grade 7 learners can get this email/)).toBeInTheDocument())
    expect(screen.getByText(/2 turned off email/)).toBeInTheDocument()

    const save = screen.getByRole('button', { name: 'Save as draft' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Subject', { selector: 'section[aria-label="Write an email"] input' }), { target: { value: 'Exams next week' } })
    fireEvent.change(screen.getByLabelText('Message', { selector: 'section[aria-label="Write an email"] textarea' }), { target: { value: 'Good luck!' } })
    fireEvent.click(save)
    await waitFor(() => expect(calls.some((c) => c.op === 'compose')).toBe(true))
    expect(calls.find((c) => c.op === 'compose')).toEqual({
      op: 'compose',
      audience: { type: 'group', group: 'learners', grade: '7' },
      subject: 'Exams next week',
      text: 'Good luck!',
    })
    expect(calls.some((c) => c.op === 'approve' || c.op === 'approveMany')).toBe(false)
    await waitFor(() => expect(screen.getByText(/Saved for 3 people/)).toBeInTheDocument())
  })

  it('finds one person and will not let a person who turned off email be chosen', async () => {
    callImpl = (p) => Promise.resolve({ data: p.op === 'findRecipients' ? { results: [
      { uid: 't1', name: 'Mrs Banda', email: 't@example.com', role: 'teacher', canEmail: true },
      { uid: 't2', name: 'Mr Off', email: 'off@example.com', role: 'teacher', canEmail: false, reason: 'opted-out' },
    ] } : p.op === 'compose' ? { id: 'custom_2', recipients: 1 } : { label: 'All learners', inGroup: 0, canEmail: 0 } })
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Write email/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'One person' }))
    fireEvent.change(screen.getByLabelText('Find a learner or teacher'), { target: { value: 'banda' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(screen.getByText('Mrs Banda')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Choose Mr Off' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Choose Mrs Banda' }))
    fireEvent.change(screen.getByLabelText('Subject', { selector: 'section[aria-label="Write an email"] input' }), { target: { value: 'Hi' } })
    fireEvent.change(screen.getByLabelText('Message', { selector: 'section[aria-label="Write an email"] textarea' }), { target: { value: 'Body' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }))
    await waitFor(() => expect(calls.find((c) => c.op === 'compose')).toEqual({
      op: 'compose', audience: { type: 'user', uid: 't1' }, subject: 'Hi', text: 'Body',
    }))
  })

  it('offers a retry for an email stuck on Sending, but not for one being sent now', async () => {
    const at = (minutesAgo) => ({ toDate: () => new Date(Date.now() - minutesAgo * 60000) })
    draftsDocs = [
      { ...PENDING, id: 'stuck', status: 'sending', name: 'Stuck', approvedAt: at(30) },
      { ...PENDING, id: 'live', status: 'sending', name: 'Live', approvedAt: at(1) },
    ]
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: /^Sending/ }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getAllByText(/They may already have this email/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Try sending again' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'approve', id: 'stuck' })
  })

  it('a part-sent group email offers Send to the rest, cannot be edited or rejected, and sends no edits', async () => {
    draftsDocs = [{
      id: 'custom_g', role: 'learner', kind: 'custom', status: 'partial', to: 'All Grade 7 learners',
      audience: { type: 'group', group: 'learners', role: 'learner', grade: '7' },
      recipientCount: 150, sentCount: 100, remainingCount: 50, subject: 'Exams', text: 'Good luck!',
    }]
    callImpl = () => Promise.resolve({ data: { status: 'sent', sentNow: 50, remaining: 0 } })
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Partly sent/ }))
    expect(screen.getByText(/100 sent so far/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Exams')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send to the rest' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'approve', id: 'custom_g' })
    await waitFor(() => expect(screen.getByText(/Everyone in the group has it now/)).toBeInTheDocument())
  })
})
