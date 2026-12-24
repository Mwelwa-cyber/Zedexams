/**
 * The note editor never loses or duplicates work: one save at a time, edits
 * made during a save are kept and saved, leaving the page saves what is
 * waiting, nothing is saved over a note that did not load, and "Make the
 * missing pictures" starts from the stored edits and is not undone by a later
 * save. A note learners are reading changes only when the admin says so.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { callable, toast, status } = vi.hoisted(() => ({
  callable: vi.fn(), toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() }, status: { tell: () => {} },
}))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => callable }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => toast }))
vi.mock('../lib/smart', () => ({ generateNoteSmart: vi.fn(), smartErrorMessage: () => '' }))
vi.mock('../lib/firestore', () => ({
  createNote: vi.fn(), updateNote: vi.fn(), deleteNote: vi.fn(), getNote: vi.fn(),
  publishNote: vi.fn(), unpublishNote: vi.fn(),
  watchNoteStatus: (_id, cb) => { status.tell = cb; return () => {} },
}))
vi.mock('../components/NoteMetaPanel', () => ({
  NoteMetaPanel: ({ title, onTitleChange, onSubjectChange }) => (
    <div>
      <input aria-label="Title" value={title} onChange={(e) => onTitleChange(e.target.value)} />
      <button type="button" onClick={() => onSubjectChange('Mathematics')}>Pick subject</button>
    </div>
  ),
}))
vi.mock('../components/StudyNoteEditor', () => ({
  StudyNoteEditor: ({ value, onChange }) => (
    <div>
      <span data-testid="blocks">{value.map((b) => b.text || b.type).join('|')}</span>
      <button type="button" onClick={() => onChange([{ id: 'x', type: 'paragraph', text: 'New words' }])}>Edit blocks</button>
      <button type="button" onClick={() => onChange([...value, { id: 's', type: 'paragraph', text: 'New paragraph. Use **bold** for key terms.' }])}>Add sample</button>
    </div>
  ),
}))
vi.mock('../components/NoteEditor', () => ({
  NoteEditor: ({ value, onChange }) => <textarea aria-label="Rich" value={value} onChange={(e) => onChange(e.target.value)} />,
}))
vi.mock('../components/NoteUploader', () => ({ NoteUploader: () => null }))
vi.mock('../components/SlideNotesReader', () => ({ SlideNotesReader: () => null }))

import { AdminNoteEditor } from './AdminNoteEditor'
import { createNote, updateNote, getNote, publishNote, unpublishNote } from '../lib/firestore'

const NOTE = {
  id: 'n1', title: 'Leaves', subject: 'Integrated Science', grade: '7', noteFormat: 'study', status: 'draft',
  blocks: [{ id: 'p', type: 'picture', caption: 'A leaf', lines: ['x'] }],
}

const open = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/admin/lessons/new" element={<AdminNoteEditor />} />
      <Route path="/admin/lessons/:id/edit" element={<AdminNoteEditor />} />
      <Route path="/admin/lessons" element={<p>List</p>} />
    </Routes>
  </MemoryRouter>,
)
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const type = (value) => fireEvent.change(screen.getByLabelText('Title'), { target: { value } })
const later = () => { let done, fail; const p = new Promise((a, b) => { done = a; fail = b }); return { p, done, fail } }

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  localStorage.clear()
  window.scrollTo = vi.fn()
  publishNote.mockResolvedValue(undefined)
  unpublishNote.mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  updateNote.mockResolvedValue(undefined)
  getNote.mockResolvedValue(NOTE)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('AdminNoteEditor — saving', () => {
  it('creates one note however often Save is pressed, and keeps what was typed meanwhile', async () => {
    const create = later()
    createNote.mockReturnValue(create.p)
    getNote.mockResolvedValue({ ...NOTE, id: 'new1', title: 'First' })
    open('/admin/lessons/new')
    fireEvent.click(screen.getByText('Pick subject'))
    type('First')
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }))
    type('First, longer')
    await wait(2000) // the autosave comes due while the first save still runs
    await act(async () => { create.done('new1') })
    await wait(2000)
    expect(createNote).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Title')).toHaveValue('First, longer')
    expect(updateNote).toHaveBeenCalledWith('new1', expect.objectContaining({ title: 'First, longer' }))
  })

  it('saves waiting edits when the page is left', async () => {
    open('/admin/lessons/n1/edit')
    await flush()
    type('Leaves and stems')
    fireEvent.click(screen.getByRole('link', { name: /all notes/i }))
    await flush()
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ title: 'Leaves and stems' }))
  })

  it('writes nothing when nothing was edited', async () => {
    const { unmount } = open('/admin/lessons/n1/edit')
    await wait(5000)
    unmount()
    await flush()
    expect(updateNote).not.toHaveBeenCalled()
  })

  it('shows a note that did not load as that, never as an empty form', async () => {
    getNote.mockRejectedValueOnce(new Error('offline'))
    open('/admin/lessons/n1/edit')
    await flush()
    expect(screen.getByText('Could not load this note.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Title')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByLabelText('Title')).toHaveValue('Leaves')
  })

  it('marks a shipped note as edited, so the notes import leaves it alone', async () => {
    getNote.mockResolvedValue({ ...NOTE, seedKey: 'g7sci_n_1_1' })
    open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    await wait(1600)
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ seedEditedAt: expect.any(Number) }))
  })
})

describe('AdminNoteEditor — making pictures', () => {
  it('stores the latest edits first, locks the form, and keeps pictures already made', async () => {
    const run = later()
    callable.mockReturnValue(run.p)
    open('/admin/lessons/n1/edit')
    await flush()
    type('Leaves again')
    fireEvent.click(screen.getByRole('button', { name: /missing pictures \(1\)/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Make the pictures' }))
    await flush()
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ title: 'Leaves again' }))
    expect(updateNote.mock.invocationCallOrder[0]).toBeLessThan(callable.mock.invocationCallOrder[0])
    expect(screen.getByLabelText('Title')).toBeDisabled()

    // The call is lost here, but the server had stored the picture.
    getNote.mockResolvedValue({ ...NOTE, blocks: [{ ...NOTE.blocks[0], url: 'https://x/leaf.png' }] })
    await act(async () => { run.fail(new Error('deadline-exceeded')) })
    expect(screen.getByLabelText('Title')).toBeEnabled()
    type('Leaves, third')
    await wait(1600)
    expect(updateNote.mock.lastCall[1].blocks[0].url).toBe('https://x/leaf.png')
  })
})

const LIVE = { ...NOTE, status: 'published', blocks: [{ id: 'p', type: 'paragraph', text: 'Leaves make food.' }] }
const cleanupAndReopen = () => { cleanup(); open('/admin/lessons/n1/edit') }
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const confirmBox = () => screen.getByRole('alertdialog')

describe('AdminNoteEditor: a note learners are reading', () => {
  beforeEach(() => { getNote.mockResolvedValue(LIVE) })

  it('is never written by typing, waiting, hiding the page or leaving it', async () => {
    const { unmount } = open('/admin/lessons/n1/edit')
    await flush()
    type('Leav')
    await wait(5000)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    unmount()
    await flush()
    expect(updateNote).not.toHaveBeenCalled()

    // Kept on this device, and put back next time.
    open('/admin/lessons/n1/edit')
    await flush()
    expect(screen.getByLabelText('Title')).toHaveValue('Leav')
    expect(screen.getByText(/Learners still see the old words until/)).toBeInTheDocument()
    await wait(5000)
    expect(updateNote).not.toHaveBeenCalled()
  })

  it('is written by "Update the live note", which then forgets the device copy', async () => {
    const { unmount } = open('/admin/lessons/n1/edit')
    await flush()
    expect(screen.getByRole('button', { name: 'Update the live note' })).toBeDisabled()
    type('Leaves and roots')
    await wait(1000)
    press('Update the live note')
    await flush()
    expect(updateNote).toHaveBeenCalledTimes(1)
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ title: 'Leaves and roots' }))
    expect(localStorage).toHaveLength(0)
    unmount()
    expect(localStorage).toHaveLength(0)
  })

  it('asks before replacing a version somebody else saved meanwhile', async () => {
    open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    getNote.mockResolvedValue({ ...LIVE, title: 'Theirs' })
    press('Update the live note')
    await flush()
    expect(updateNote).not.toHaveBeenCalled()
    press('Use my version')
    await flush()
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ title: 'Mine' }))
  })

  it('offers old changes instead of laying them over a note changed since', async () => {
    const first = open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    await wait(1000)
    first.unmount()
    getNote.mockResolvedValue({ ...LIVE, title: 'Theirs' })
    open('/admin/lessons/n1/edit')
    await flush()
    expect(screen.getByLabelText('Title')).toHaveValue('Theirs')
    press('Open my changes')
    expect(screen.getByLabelText('Title')).toHaveValue('Mine')
  })

  it('throws the changes away after asking', async () => {
    open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    await wait(1000)
    cleanupAndReopen()
    await flush()
    press('Throw away my changes')
    expect(confirmBox()).toHaveTextContent('Throw away your changes?')
    press('Throw away')
    await flush()
    expect(screen.getByLabelText('Title')).toHaveValue('Leaves')
    expect(localStorage).toHaveLength(0)
    expect(updateNote).not.toHaveBeenCalled()
  })

  it('will not send half-finished blocks to learners, and says which', async () => {
    open('/admin/lessons/n1/edit')
    await flush()
    press('Add sample')
    press('Update the live note')
    await flush()
    expect(updateNote).not.toHaveBeenCalled()
    expect(screen.getByText(/Block 2 \(Paragraph\) still has the example words/)).toBeInTheDocument()
  })

  it('stops autosaving when another admin publishes it while it is open here', async () => {
    getNote.mockResolvedValue({ ...LIVE, status: 'draft' })
    open('/admin/lessons/n1/edit')
    await flush()
    type('Half a wo')
    act(() => status.tell('published'))
    await wait(5000)
    expect(updateNote).not.toHaveBeenCalled()
    // Taken back, it is a draft again and saves itself.
    act(() => status.tell('draft'))
    await wait(2000)
    expect(updateNote).toHaveBeenCalledWith('n1', expect.objectContaining({ title: 'Half a wo' }))
  })

  it('asks before leaving, and before hiding the note from learners', async () => {
    open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    fireEvent.click(screen.getByRole('link', { name: /all notes/i }))
    expect(confirmBox()).toHaveTextContent('kept on this device')
    press('Stay here')
    press('Unpublish')
    expect(unpublishNote).not.toHaveBeenCalled()
    expect(confirmBox()).toHaveTextContent('Hide this note from learners?')
    press('Hide it')
    await flush()
    expect(unpublishNote).toHaveBeenCalledWith('n1')
  })

  it('does not make pictures over waiting changes', async () => {
    getNote.mockResolvedValue({ ...LIVE, blocks: NOTE.blocks })
    open('/admin/lessons/n1/edit')
    await flush()
    type('Mine')
    press(/missing pictures/i)
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Update the live note first/))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

describe('AdminNoteEditor: changing the type of note', () => {
  it('asks, and keeps the stored words until the new type has some', async () => {
    getNote.mockResolvedValue({ ...LIVE, status: 'draft' })
    open('/admin/lessons/n1/edit')
    await flush()
    press('Rich text')
    expect(confirmBox()).toHaveTextContent('Change to Rich text?')
    press('Change')
    await wait(5000)
    expect(updateNote).not.toHaveBeenCalled()
    // An edit elsewhere is saved, with the study note still in place.
    type('New title')
    await wait(1600)
    expect(updateNote).toHaveBeenLastCalledWith('n1', expect.objectContaining({ title: 'New title', noteFormat: 'study', blocks: LIVE.blocks }))
    press('Change back')
    expect(screen.getByTestId('blocks')).toHaveTextContent('Leaves make food.')
    press('Rich text')
    press('Change')
    fireEvent.change(screen.getByLabelText('Rich'), { target: { value: '<p>Now rich</p>' } })
    await wait(1600)
    expect(updateNote).toHaveBeenLastCalledWith('n1', expect.objectContaining({ noteFormat: 'rich_text', content: '<p>Now rich</p>', blocks: null }))
    // Still here to go back to while the page is open.
    press('Study note')
    expect(screen.getByTestId('blocks')).toHaveTextContent('Leaves make food.')
    await wait(1600)
    expect(updateNote).toHaveBeenLastCalledWith('n1', expect.objectContaining({ noteFormat: 'study', blocks: LIVE.blocks }))
  })
})

describe('AdminNoteEditor: publishing', () => {
  const draft = { ...LIVE, status: 'draft' }

  it('refuses an unfinished note and names what is wrong, until it is fixed', async () => {
    getNote.mockResolvedValue(draft)
    open('/admin/lessons/n1/edit')
    await flush()
    press('Add sample')
    press('Publish')
    await flush()
    expect(publishNote).not.toHaveBeenCalled()
    expect(screen.getByText(/example words/)).toBeInTheDocument()
    press('Edit blocks')
    expect(screen.queryByText(/example words/)).toBeNull()
    press('Publish')
    await flush()
    expect(updateNote.mock.lastCall[1].blocks[0].text).toBe('New words')
    expect(updateNote.mock.invocationCallOrder.at(-1)).toBeLessThan(publishNote.mock.invocationCallOrder[0])
    expect(screen.getByRole('button', { name: 'Update the live note' })).toBeInTheDocument()
  })

  it('does not publish when the latest edits could not be saved', async () => {
    getNote.mockResolvedValue(draft)
    updateNote.mockRejectedValue(new Error('offline'))
    open('/admin/lessons/n1/edit')
    await flush()
    type('Leaves again')
    press('Publish')
    await flush()
    expect(publishNote).not.toHaveBeenCalled()
  })

  it('can publish an old slide lesson, and never saves over it', async () => {
    getNote.mockResolvedValue({ id: 'n1', title: 'Old', subject: 'English', grade: '7', status: 'draft', slides: [{ t: 1 }] })
    open('/admin/lessons/n1/edit')
    await flush()
    expect(screen.queryByRole('button', { name: /save draft/i })).toBeNull()
    press('Publish')
    await flush()
    expect(publishNote).toHaveBeenCalledWith('n1')
    expect(updateNote).not.toHaveBeenCalled()
  })
})

describe('AdminNoteEditor: a new note with no title or subject', () => {
  it('says so, keeps it on this device and brings it back', async () => {
    const { unmount } = open('/admin/lessons/new')
    press('Edit blocks')
    expect(screen.getByText('Not saved yet. Add a title and a subject.')).toBeInTheDocument()
    unmount()
    expect(createNote).not.toHaveBeenCalled()
    open('/admin/lessons/new')
    await flush()
    expect(screen.getByTestId('blocks')).toHaveTextContent('New words')
    // Once saved it is not offered again.
    createNote.mockResolvedValue('new1')
    getNote.mockResolvedValue({ ...NOTE, id: 'new1' })
    fireEvent.click(screen.getByText('Pick subject'))
    type('Roots')
    await wait(2000)
    expect(createNote).toHaveBeenCalledTimes(1)
    expect(localStorage).toHaveLength(0)
  })
})
