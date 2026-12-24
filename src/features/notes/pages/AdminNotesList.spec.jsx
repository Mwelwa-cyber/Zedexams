/**
 * /admin/lessons lists everyone's notes, keeps its search and filters in the
 * address, and never says "no notes" when it could not look.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const { live } = vi.hoisted(() => ({ live: { args: null, onChange: null, onError: null } }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'me' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/SeedImportPanel', () => ({ SeedImportPanel: () => null }))
vi.mock('../lib/firestore', () => ({
  subscribeAdminNotes: (args, onChange, onError) => { Object.assign(live, { args, onChange, onError }); return () => {} },
  fetchMakerNames: async () => ({ other: 'Bupe Phiri' }),
}))
import { AdminNotesList } from './AdminNotesList'
import { noteDraftKey, writeNoteDraft, buildNoteDraft } from '../lib/noteDraftCore'

const NOTES = [
  { id: 'a', title: 'Leaves', subject: 'Integrated Science', grade: '7', status: 'published', createdBy: 'other' },
  { id: 'b', title: 'Ratio', subject: 'Mathematics', grade: '7', status: 'draft', createdBy: 'me' },
]
const Address = () => { const { pathname, search } = useLocation(); return <output data-testid="at">{pathname + search}</output> }
const open = (path = '/admin/lessons') => render(
  <MemoryRouter initialEntries={[path]}>
    <Address />
    <Routes><Route path="/admin/lessons" element={<AdminNotesList />} /><Route path="*" element={null} /></Routes>
  </MemoryRouter>,
)
const answer = (rows, blind = false) => act(async () => { live.onChange(rows, { blind }) })
const at = () => screen.getByTestId('at').textContent

beforeEach(() => { localStorage.clear() })

describe('AdminNotesList', () => {
  it('shows every admin’s notes, says who made each, and finds one by that name', async () => {
    writeNoteDraft(noteDraftKey('me', 'a'), buildNoteDraft({ form: { noteFormat: 'study', blocks: [] } }))
    open()
    await answer(NOTES)
    expect(live.args.createdBy).toBeUndefined()
    expect(screen.getByText(/Bupe Phiri/)).toBeInTheDocument()
    expect(screen.getAllByText(/changes are waiting/)).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Search the notes'), { target: { value: 'bupe' } })
    expect(screen.getByText('Leaves')).toBeInTheDocument()
    expect(screen.queryByText('Ratio')).toBeNull()
    expect(at()).toBe('/admin/lessons?q=bupe')
  })

  it('opens with the filters in its address', async () => {
    open('/admin/lessons?subject=Mathematics&status=draft&by=me')
    expect(live.args).toMatchObject({ subject: 'Mathematics', status: 'draft', createdBy: 'me' })
    await answer([])
    expect(screen.getByText('No notes match these filters.')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Show all notes'))
    expect(at()).toBe('/admin/lessons')
  })

  it('says it could not load them, and tries again', async () => {
    open()
    await act(async () => { live.onError(new Error('no')) })
    expect(screen.getByText('Could not load the notes')).toBeInTheDocument()
    expect(screen.queryByText('No notes yet')).toBeNull()
    fireEvent.click(screen.getByText('Try again'))
    await answer(NOTES)
    expect(screen.getByText('Ratio')).toBeInTheDocument()
  })

  it('does not call an empty answer from the device "no notes"', async () => {
    open()
    await answer([], true)
    expect(screen.queryByText('No notes yet')).toBeNull()
  })
})
