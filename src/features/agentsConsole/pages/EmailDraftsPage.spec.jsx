import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as rtlRender, screen, waitFor, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

// The page builds its callable at module load, so every call is routed
// through `calls` and the current `callImpl`.
const calls = []
let callImpl
const controlWrites = []
let draftsDocs = []
let controlDoc = {}
let postaDoc = null
let listError = null
let blind = false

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
  onSnapshot: (ref, _opts, next, onError) => {
    if (typeof _opts === 'function') { onError = next; next = _opts }
    if (ref.name === 'emailDrafts') {
      if (listError?.(ref)) { onError(listError(ref)); return () => {} }
      const rows = draftsDocs.filter((d) => !ref.status || d.status === ref.status).slice(0, ref.max)
      next({ docs: blind ? [] : rows.map((d) => ({ id: d.id, data: () => d })), metadata: { fromCache: blind } })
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

let where
function Where() { where = useLocation(); return null }
const render = (ui, at = '/admin/email-drafts') => rtlRender(
  <MemoryRouter initialEntries={[at]}><ToastProvider>{ui}<Where /></ToastProvider></MemoryRouter>,
)
// Cards start closed: a row with the subject and the first words.
const openAll = () => screen.getAllByRole('button', { name: /Open to read/ }).forEach((b) => fireEvent.click(b))

beforeEach(() => {
  calls.length = 0
  controlWrites.length = 0
  draftsDocs = [PENDING, { ...PENDING, id: 'sent1', status: 'sent', to: 'other@example.com' }]
  controlDoc = {}
  postaDoc = null
  listError = null
  blind = false
  localStorage.clear()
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
    expect(screen.queryByRole('button', { name: 'Show older emails' })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sent (350)' })).toBeInTheDocument()
  })

  it('reads older ones when a tab holds more than it is showing', async () => {
    draftsDocs = Array.from({ length: 201 }, (_, i) => ({ ...PENDING, id: `p${i}`, to: `p${i}@example.com` }))
    render(<EmailDraftsPage />)
    expect(screen.queryByText('p200@example.com')).not.toBeInTheDocument()
    for (let left = 160; left > 0; left -= 40) fireEvent.click(screen.getByRole('button', { name: new RegExp(`\\(${left} left\\)`) }))
    fireEvent.click(screen.getByRole('button', { name: 'Show older emails' }))
    fireEvent.click(screen.getByRole('button', { name: /1 left/ }))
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
    expect(screen.getByText(/\(Posta\) is paused/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write new emails now' })).toBeDisabled()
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
    openAll()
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
    openAll()
    fireEvent.change(screen.getByDisplayValue('Welcome to ZedExams, Chanda'), { target: { value: 'Hello Chanda' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'approve', id: 'welcome_u1', subject: 'Hello Chanda', text: 'Hi Chanda,\n\nWelcome!' })
  })

  it('does not send edits when the draft was left as written', async () => {
    render(<EmailDraftsPage />)
    openAll()
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    await waitFor(() => expect(calls).toEqual([{ op: 'approve', id: 'welcome_u1' }]))
  })

  it('rejects after a few seconds, and Undo stops it', async () => {
    vi.useFakeTimers()
    try {
      const { unmount } = render(<EmailDraftsPage />)
      openAll()
      fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
      expect(screen.getByText('Rejecting the email to Chanda…')).toBeInTheDocument()
      // The server is not told yet, so closing the tab now would lose it.
      const closing = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
      expect(closing()).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(closing()).toBe(false)
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      expect(calls).toEqual([])
      expect(screen.getByRole('article')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
      await act(() => vi.advanceTimersByTimeAsync(7_000))
      expect(calls).toEqual([{ op: 'reject', id: 'welcome_u1' }])

      // Leaving during the wait still rejects: only Undo takes it back.
      fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
      unmount()
      expect(calls).toHaveLength(2)
    } finally { vi.useRealTimers() }
  })

  it('sends the ticked ones with the words on the screen, after asking', async () => {
    draftsDocs = ['a', 'b', 'c'].map((id) => ({ ...PENDING, id, name: id, to: `${id}@example.com`, subject: `Hi ${id}` }))
    callImpl = (p) => Promise.resolve({ data: p.op === 'approveMany'
      ? { results: Object.fromEntries(p.ids.map((id) => [id, { status: 'sent' }])) } : { status: 'sent' } })
    render(<EmailDraftsPage />)
    openAll()
    fireEvent.change(screen.getByDisplayValue('Hi b'), { target: { value: 'Changed for b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tick all 3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send 3 ticked' }))
    expect(calls).toEqual([])
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Send 3 emails to 3 people?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('1 goes out with your changes')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, send' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[0]).toEqual({ op: 'approve', id: 'b', subject: 'Changed for b', text: PENDING.text })
    expect(calls[1]).toEqual({ op: 'approveMany', ids: ['a', 'c'] })
    expect(await screen.findByText('Sent all 3 emails.')).toBeInTheDocument()
  })

  it('sends nothing when a ticked email has been emptied', () => {
    draftsDocs = ['a', 'b'].map((id) => ({ ...PENDING, id, name: id, subject: `Hi ${id}` }))
    render(<EmailDraftsPage />)
    openAll()
    fireEvent.change(screen.getByDisplayValue('Hi b'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tick all 2' }))
    fireEvent.click(screen.getByRole('button', { name: /Approve & send 2 ticked/ }))
    expect(screen.getByText(/The email to b has no subject or no message/)).toBeInTheDocument()
    expect(calls).toEqual([])
  })

  it('says 25 at a time instead of ignoring the next tick', () => {
    draftsDocs = Array.from({ length: 30 }, (_, i) => ({ ...PENDING, id: `p${i}`, to: `p${i}@example.com` }))
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Tick the first 25' }))
    fireEvent.click(screen.getByLabelText('Select email to p29@example.com'))
    expect(screen.getByLabelText('Select email to p29@example.com')).not.toBeChecked()
    expect(screen.getByText('You can send 25 at a time.')).toBeInTheDocument()
  })

  it('asks with the number of people before a group email goes out', async () => {
    draftsDocs = [{ ...PENDING, id: 'g', kind: 'custom', role: 'teacher', name: 'All teachers', to: 'All teachers', recipientCount: 52, audience: { type: 'group' } }]
    callImpl = () => Promise.resolve({ data: { status: 'sent', sentNow: 52 } })
    render(<EmailDraftsPage />)
    openAll()
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Send this email to 52 people?')
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, send' }))
    await waitFor(() => expect(calls).toEqual([{ op: 'approve', id: 'g' }]))
  })

  it('shows which holiday a greeting is for and its last day, and sends it as a group email', async () => {
    const day = { key: 'independence', name: 'Independence Day', from: '2027-10-24', to: '2027-10-24' }
    draftsDocs = [{ ...PENDING, id: 'h', kind: 'holiday', role: 'learner', name: 'All learners', to: 'All learners', recipientCount: 40, audience: { type: 'group' }, holiday: day }]
    callImpl = () => Promise.resolve({ data: { status: 'sent', sentNow: 40 } })
    render(<EmailDraftsPage />)
    expect(screen.getByText(/Holiday greeting · learners/)).toBeInTheDocument()
    expect(screen.getByText(/Sunday 24 October\. It cannot be sent after that\./)).toBeInTheDocument()
    openAll()
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Send this email to 40 people?')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, send' }))
    await waitFor(() => expect(calls).toEqual([{ op: 'approve', id: 'h' }]))
  })

  it('asks before writing new emails while Auto would send them at once', () => {
    controlDoc = { autoSend: true }
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Write new emails now' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('sent straight away')
    expect(calls).toEqual([])
  })

  it('keeps typed changes through another tab and a refresh', () => {
    const { unmount } = render(<EmailDraftsPage />)
    openAll()
    fireEvent.change(screen.getByDisplayValue(PENDING.subject), { target: { value: 'My own words' } })
    fireEvent.click(screen.getByRole('button', { name: /^Sent/ }))
    expect(where.search).toBe('?show=sent')
    fireEvent.click(screen.getByRole('button', { name: /^Waiting/ }))
    expect(screen.getByDisplayValue('My own words')).toBeInTheDocument()
    unmount()
    render(<EmailDraftsPage />)
    expect(screen.getByText('My own words')).toBeInTheDocument()
    expect(screen.getByText('Changed by you')).toBeInTheDocument()
  })

  it('shows one kind at a time, from the address', () => {
    draftsDocs = [PENDING, { ...PENDING, id: 'f', kind: 'feedback', role: 'teacher', to: 'teacher@example.com' }]
    render(<EmailDraftsPage />, '/admin/email-drafts?kind=feedback')
    expect(screen.getByText('teacher@example.com')).toBeInTheDocument()
    expect(screen.queryByText('learner@example.com')).not.toBeInTheDocument()
  })

  it('never says nothing is waiting when it could not look', async () => {
    vi.useFakeTimers()
    blind = true
    render(<EmailDraftsPage />)
    expect(screen.queryByText(/No emails are waiting/)).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(7_000))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load these emails')
    blind = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('learner@example.com')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('says what a mail error means, not its code', () => {
    draftsDocs = [{ ...PENDING, id: 'x', status: 'failed', error: 'Invalid login: 535 5.7.8 authentication failed' }]
    render(<EmailDraftsPage />, '/admin/email-drafts?show=failed')
    expect(screen.getByText(/could not sign in to its email account/)).toBeInTheDocument()
    expect(screen.queryByText(/535/)).not.toBeInTheDocument()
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

  it('keeps a half-written email when the panel is closed, and forgets it once saved', async () => {
    callImpl = (p) => Promise.resolve({ data: p.op === 'compose' ? { id: 'c1', recipients: 1 }
      : { label: 'All learners', inGroup: 10, canEmail: 2, leftOut: { suspended: 4, 'status-suspended': 4 } } })
    render(<EmailDraftsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Write email/ }))
    expect(await screen.findByText(/Left out: 8 suspended\./)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Half a letter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: /Write email/ }))
    expect(screen.getByLabelText('Message')).toHaveValue('Half a letter')
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'S' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save as draft' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText(/Saved for 1 person/)).toBeInTheDocument()
    expect(localStorage.getItem('zedexams:compose-email:admin1')).toBeNull()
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
    openAll()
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
    openAll()
    expect(screen.getByText(/100 sent so far/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Exams')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send to the rest' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Send to the 50 people still to go?')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, send' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ op: 'approve', id: 'custom_g' })
    await waitFor(() => expect(screen.getByText(/Everyone in the group has it now/)).toBeInTheDocument())
  })
})
