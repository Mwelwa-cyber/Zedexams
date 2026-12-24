/**
 * The two other ways to start a note: slides made with AI, which are paid for
 * and must survive a refresh, and a document, which asks what it is for.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const { callable } = vi.hoisted(() => ({ callable: vi.fn() }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => callable }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/AiGenerationProgress', () => ({ default: () => null }))
vi.mock('../../../shared/components/TopicSubtopicPicker', () => ({
  default: ({ topic, onChangeTopic }) => <input aria-label="Topic" value={topic} onChange={(e) => onChangeTopic(e.target.value)} />,
}))
vi.mock('../components/SlideNotesReader', () => ({ SlideNotesReader: ({ deck }) => <p>Slides: {deck.header.title}</p> }))
vi.mock('../../../utils/teacherLibraryService', () => ({ getGeneration: vi.fn() }))
vi.mock('../lib/firestore', () => ({ createNote: vi.fn() }))
vi.mock('../lib/noteImport', () => ({ importNoteDocument: vi.fn() }))

import { AdminVisualNotesGenerator } from './AdminVisualNotesGenerator'
import { AdminNoteImport } from './AdminNoteImport'
import { getGeneration } from '../../../utils/teacherLibraryService'
import { createNote } from '../lib/firestore'
import { importNoteDocument } from '../lib/noteImport'

const deck = { header: { title: 'The heart' }, slides: [{ type: 'hero', subtitle: 'Blood' }] }
const Address = () => { const { pathname, search } = useLocation(); return <output data-testid="at">{pathname + search}</output> }
const at = () => screen.getByTestId('at').textContent
const open = (path, element) => render(
  <MemoryRouter initialEntries={[path]}>
    <Address />
    <Routes><Route path={path.split('?')[0]} element={element} /><Route path="*" element={<p>Elsewhere</p>} /></Routes>
  </MemoryRouter>,
)
const settle = () => act(async () => {})

beforeEach(() => { vi.clearAllMocks(); createNote.mockResolvedValue('n1') })

describe('picture slides', () => {
  it('puts the finished slides in the address, so a refresh finds them', async () => {
    callable.mockResolvedValue({ data: { deck, generationId: 'g1' } })
    open('/admin/lessons/visual/new', <AdminVisualNotesGenerator />)
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Integrated Science' } })
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'The heart' } })
    fireEvent.click(screen.getByText('Make the slides'))
    await settle()
    expect(screen.getByText('Slides: The heart')).toBeInTheDocument()
    expect(at()).toBe('/admin/lessons/visual/new?gen=g1')
  })

  it('opens them again from the address with what was asked for, and saves them once', async () => {
    getGeneration.mockResolvedValue({ id: 'g1', tool: 'slide_notes', status: 'complete', output: deck, inputs: { grade: 'G6', subject: 'integrated_science', topic: 'The heart' } })
    open('/admin/lessons/visual/new?gen=g1', <AdminVisualNotesGenerator />)
    await settle()
    expect(screen.getByText('Slides: The heart')).toBeInTheDocument()
    expect(screen.getByLabelText('Grade')).toHaveValue('6')
    expect(callable).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Save as draft note'))
    await settle()
    expect(createNote).toHaveBeenCalledWith(expect.objectContaining({ grade: '6', subject: 'Integrated Science', sourceGenerationId: 'g1' }))
    expect(at()).toBe('/admin/lessons/n1/edit')
  })
})

describe('bringing in a document', () => {
  const words = 'A plant makes its food in the leaf. '.repeat(4)
  it('asks for the grade and subject first, and takes the title from the first heading', async () => {
    importNoteDocument.mockResolvedValue({ blocks: [{ id: 'h', type: 'heading', text: '**Leaves** at work' }, { id: 'p', type: 'paragraph', text: words }], warnings: [] })
    open('/admin/lessons/import', <AdminNoteImport />)
    fireEvent.change(screen.getByPlaceholderText(/Paste notes/), { target: { value: words } })
    const make = () => screen.getByText('Make a note from this text').closest('button')
    expect(screen.getByText('Choose a file').closest('button')).toBeDisabled()
    expect(make()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Mathematics' } })
    fireEvent.click(make())
    await settle()
    expect(createNote).toHaveBeenCalledWith(expect.objectContaining({ title: 'Leaves at work', grade: '5', subject: 'Mathematics' }))
    expect(at()).toBe('/admin/lessons/n1/edit')
  })

  it('keeps the pasted text when it does not work', async () => {
    importNoteDocument.mockRejectedValue(Object.assign(new Error('x'), { code: 'functions/unavailable' }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    open('/admin/lessons/import', <AdminNoteImport />)
    fireEvent.change(screen.getByLabelText('Grade'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Mathematics' } })
    fireEvent.change(screen.getByPlaceholderText(/Paste notes/), { target: { value: words } })
    fireEvent.click(screen.getByText('Make a note from this text'))
    await settle()
    expect(screen.getByRole('alert').textContent).not.toMatch(/functions\//)
    expect(screen.getByPlaceholderText(/Paste notes/)).toHaveValue(words)
  })
})
