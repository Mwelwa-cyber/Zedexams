/**
 * The note editor never loses or duplicates work: one save at a time, edits
 * made during a save are kept and saved, leaving the page saves what is
 * waiting, nothing is saved over a note that did not load, and "Generate
 * pictures" starts from the stored edits and is not undone by a later save.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { callable } = vi.hoisted(() => ({ callable: vi.fn() }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => callable }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }))
vi.mock('../lib/smart', () => ({ generateNoteSmart: vi.fn(), smartErrorMessage: () => '' }))
vi.mock('../lib/firestore', () => ({
  createNote: vi.fn(), updateNote: vi.fn(), deleteNote: vi.fn(), getNote: vi.fn(),
}))
vi.mock('../components/NoteMetaPanel', () => ({
  NoteMetaPanel: ({ title, onTitleChange, onSubjectChange }) => (
    <div>
      <input aria-label="Title" value={title} onChange={(e) => onTitleChange(e.target.value)} />
      <button type="button" onClick={() => onSubjectChange('Mathematics')}>Pick subject</button>
    </div>
  ),
}))
vi.mock('../components/StudyNoteEditor', () => ({ StudyNoteEditor: () => null }))
vi.mock('../components/NoteEditor', () => ({ NoteEditor: () => null }))
vi.mock('../components/NoteUploader', () => ({ NoteUploader: () => null }))
vi.mock('../components/PublishToggle', () => ({ PublishToggle: () => null }))
vi.mock('../components/SlideNotesReader', () => ({ SlideNotesReader: () => null }))

import { AdminNoteEditor } from './AdminNoteEditor'
import { createNote, updateNote, getNote } from '../lib/firestore'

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
    fireEvent.click(screen.getByRole('button', { name: /all notes/i }))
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
    fireEvent.click(screen.getByRole('button', { name: /generate pictures/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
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
