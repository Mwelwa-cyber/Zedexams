import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// The classic Lesson Editor wrote a draft after every edit and labelled the
// toolbar "Auto-saved" — but nothing ever read it back, so a refresh lost the
// lesson. These tests drive the REAL editor: a refresh must bring the lesson
// back, the last edit must survive an immediate page-leave, the switch must be
// honoured, and a draft must never leak between accounts.

let mockProfile = {}
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, isAdmin: false, userProfile: mockProfile }),
}))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    createLesson: vi.fn(), updateLesson: vi.fn(), getLessonById: vi.fn(),
    getAllQuizzes: vi.fn(async () => []), getMyQuizzes: vi.fn(async () => []),
  }),
}))
vi.mock('firebase/storage', () => ({ getDownloadURL: vi.fn(), ref: vi.fn() }))
vi.mock('../../../firebase/attestedStorage', () => ({ uploadBytes: vi.fn() }))
vi.mock('../../../firebase/config', () => ({ storage: {} }))
vi.mock('../lib/pptxImporter', () => ({ importPowerPointLesson: vi.fn() }))
vi.mock('../lib/pptxPresentationRenderer', () => ({ renderPowerPointToImages: vi.fn() }))
vi.mock('../../../utils/imageCompression', () => ({ compressImage: vi.fn(async () => new Blob(['x'])) }))
let mockTeaching = { profile: {}, assignments: [], context: {} }
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => mockTeaching }))
vi.mock('../components/SlideEditor', () => ({
  default: ({ slide, index, onDelete, onPickImage }) => (
    <div>
      <button onClick={() => onDelete(index)}>Delete slide</button>
      <button onClick={() => onPickImage(slide.id, new File(['x'], 'plant.png', { type: 'image/png' }))}>Pick</button>
      <p>picture: {slide.imageUrl || 'none'}</p>
    </div>
  ),
}))
vi.mock('../components/SlideRenderer', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import LessonEditor from './LessonEditor'
import { getDownloadURL, ref } from 'firebase/storage'
import { uploadBytes } from '../../../firebase/attestedStorage'
import { createEmptyLesson } from '../lib/lessonConstants'
import { lessonDraftKey } from '../lib/lessonDraftCore'

const KEY = lessonDraftKey('u1', null)
const seedDraft = (over = {}) => localStorage.setItem(KEY, JSON.stringify({
  form: { ...createEmptyLesson('quick-lesson'), title: 'Photosynthesis' },
  quickNotes: 'chlorophyll notes',
  selectedMode: 'quick-lesson',
  savedAt: Date.now() - 1000,
  ...over,
}))
const renderEditor = () => render(<MemoryRouter initialEntries={['/teacher/lessons/new']}><LessonEditor /></MemoryRouter>)
const titleInput = () => screen.getByPlaceholderText('The Respiratory System')

beforeEach(() => {
  localStorage.clear()
  mockProfile = {}
  mockTeaching = { profile: {}, assignments: [], context: {} }
})

describe('LessonEditor — the draft actually comes back', () => {
  it('restores an unsaved new lesson after a refresh', async () => {
    seedDraft()
    renderEditor()
    expect(await screen.findByText('Restored your unsaved lesson.')).toBeTruthy()
    expect(titleInput().value).toBe('Photosynthesis')
  })

  it('brings back the PowerPoint answers box with the draft', async () => {
    seedDraft({
      selectedMode: 'pptx_viewer',
      form: {
        ...createEmptyLesson('pptx_viewer'), title: 'Deck',
        answers: [{ id: 'a1', answer: 'The lungs' }],
      },
    })
    renderEditor()
    await screen.findByText('Restored your unsaved lesson.')
    expect([...document.querySelectorAll('textarea')].some((t) => t.value.includes('The lungs'))).toBe(true)
  })

  it('shows the mode picker (and restores nothing) when there is no draft', () => {
    renderEditor()
    expect(screen.queryByText('Restored your unsaved lesson.')).toBeNull()
    expect(screen.queryByPlaceholderText('The Respiratory System')).toBeNull()
  })

  it('does not restore when Autosave drafts is switched off', () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    seedDraft()
    renderEditor()
    expect(screen.queryByText('Restored your unsaved lesson.')).toBeNull()
    expect(screen.queryByPlaceholderText('The Respiratory System')).toBeNull()
  })

  it('never restores another account’s draft on a shared device', () => {
    localStorage.setItem(lessonDraftKey('someone-else', null), JSON.stringify({
      form: { ...createEmptyLesson('quick-lesson'), title: 'Not yours' },
      quickNotes: '', selectedMode: 'quick-lesson', savedAt: Date.now(),
    }))
    renderEditor()
    expect(screen.queryByPlaceholderText('The Respiratory System')).toBeNull()
  })

  it('ignores an expired draft', () => {
    seedDraft({ savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000 })
    renderEditor()
    expect(screen.queryByText('Restored your unsaved lesson.')).toBeNull()
  })

  it('sweeps the old, never-restorable un-namespaced drafts', async () => {
    localStorage.setItem('zedexams-lesson-draft-slide-builder', '{"old":true}')
    seedDraft()
    renderEditor()
    await screen.findByText('Restored your unsaved lesson.')
    expect(localStorage.getItem('zedexams-lesson-draft-slide-builder')).toBeNull()
  })
})

describe('LessonEditor — the last edit survives a refresh', () => {
  it('writes an edit made an instant before the page is left', async () => {
    seedDraft()
    renderEditor()
    await screen.findByText('Restored your unsaved lesson.')
    fireEvent.change(titleInput(), { target: { value: 'Photosynthesis 2' } })
    // No debounce has elapsed — the old editor lost exactly this edit.
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Photosynthesis')
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Photosynthesis 2')
  })

  it('does not file a draft for an editor nobody has typed in', async () => {
    seedDraft()
    const { unmount } = renderEditor()
    await screen.findByText('Restored your unsaved lesson.')
    localStorage.removeItem(KEY)
    // Back to the mode picker: untouched → nothing to save.
    fireEvent.click(screen.getByText('Start another way'))
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})

describe('LessonEditor — a new slide lesson', () => {
  const startBlank = () => {
    renderEditor()
    fireEvent.click(screen.getByText('Make slides'))
  }

  it('starts on the teacher’s own class, subject and term, and keeps no draft until something is typed', () => {
    mockTeaching = {
      profile: {}, context: { termNumber: 3 },
      assignments: [{ id: 'a1', grade: 'G5', subject: 'mathematics', isActive: true }],
    }
    startBlank()
    expect(['Grade', 'Subject', 'Term'].map((l) => screen.getByLabelText(l).value)).toEqual(['5', 'Mathematics', '3'])
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
    fireEvent.change(titleInput(), { target: { value: 'Fractions' } })
    window.dispatchEvent(new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)).form.title).toBe('Fractions')
  })

  it('brings a deleted slide back with Undo', () => {
    startBlank()
    const titles = () => [...document.querySelectorAll('button[draggable="true"]')].map((b) => b.textContent)
    const before = titles()
    fireEvent.click(screen.getByText('Delete slide'))
    expect(titles()).toHaveLength(before.length - 1)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(titles()).toEqual(before)
  })

  it('saves a chosen picture in the teacher’s own lesson pictures', async () => {
    ref.mockImplementation((_s, path) => path)
    uploadBytes.mockImplementation(async (path) => ({ ref: path }))
    getDownloadURL.mockResolvedValue('https://files.example/plant.jpg')
    startBlank()
    fireEvent.click(screen.getByText('Pick'))
    expect(await screen.findByText('picture: https://files.example/plant.jpg')).toBeTruthy()
    expect(uploadBytes.mock.calls[0][0]).toMatch(/^lesson-images\/u1\/[^/]+\/picture-[^/]+\.jpg$/)
  })

  it('says so when a picture could not be saved, and leaves the slide as it was', async () => {
    uploadBytes.mockRejectedValue(new Error('offline'))
    startBlank()
    fireEvent.click(screen.getByText('Pick'))
    expect(await screen.findByText(/The picture was not added/)).toBeTruthy()
    expect(screen.getByText('picture: none')).toBeTruthy()
  })

  it('says who checks the lesson', () => {
    startBlank()
    expect(screen.getByRole('button', { name: 'Send for checking' })).toBeTruthy()
    expect(screen.getByText(/An admin checks it, then learners can open it/)).toBeTruthy()
  })
})
