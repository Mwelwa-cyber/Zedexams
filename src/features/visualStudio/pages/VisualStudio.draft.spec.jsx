import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Generating a visual saves it, but EDITING it (labels, title, version,
// follow-ups) lived only in React state until Save — and a refresh drops the
// Studio back to Home. These drive the real Studio page + canvas: unsaved work is
// drafted, survives an immediate page-leave, is offered back on Home, resumes
// exactly, is honoured by the Autosave switch, and is dropped by a real Save.

let mockProfile = {}
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, isTeacher: true, isAdmin: false, userProfile: mockProfile }),
}))
const saveVisualAsset = vi.fn(async () => 'new-id')
vi.mock('../services/visualAssetService', () => ({
  uploadVisualImage: vi.fn(async () => ({ url: 'https://x/saved.png', storagePath: 'p', sizeBytes: 2048 })),
  saveVisualAsset: (...a) => saveVisualAsset(...a),
}))
vi.mock('../services/autoLabelService', () => ({ requestAutoLabels: vi.fn() }))
vi.mock('../lib/visualCanvasRaster', () => ({
  bakeVisual: vi.fn(async () => ({ blob: new Blob(['x']), width: 10, height: 10 })),
  downloadBlob: vi.fn(),
}))
vi.mock('../../../utils/studioHandoff', () => ({ writeVisualHandoff: vi.fn() }))
vi.mock('../../../utils/exportPreflight', () => ({ runExportPreflight: vi.fn() }))
vi.mock('../../../utils/htmlToPdf', () => ({ downloadHtmlAsPdf: vi.fn() }))
vi.mock('../../../utils/pictureBankService', () => ({ submitPictureToBank: vi.fn() }))
vi.mock('../../../shared/components/ImageEditorModal', () => ({ default: () => null }))
vi.mock('../components/ExportPreflightModal', () => ({ default: () => null }))
vi.mock('../components/VisualStudioHome', () => ({ default: () => <div>studio-home</div> }))
vi.mock('../components/GeneratePanel', () => ({ default: () => null }))
vi.mock('../components/TemplatesPanel', () => ({ default: () => null }))
vi.mock('../components/BlankPanel', () => ({ default: () => null }))
vi.mock('../components/MyVisualsGrid', () => ({ default: () => null }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import VisualStudioPage from './VisualStudioPage'
import VisualCanvas from '../components/VisualCanvas'
import { visualDraftKey, canvasSignature } from '../lib/visualDraftCore'

const KEY = visualDraftKey('u1')
const state0 = { objects: [], title: 'Plant cell', version: 'teacher', instruction: 'Name the parts', followUps: [] }
const seedDraft = (over = {}) => localStorage.setItem(KEY, JSON.stringify({
  savedAt: Date.now() - 1000,
  visual: { title: 'Plant cell', grade: '7', subject: 'science', imageUrl: 'https://x/y.png', style: 'bw_test_diagram' },
  state: { ...state0, title: 'Plant cell (my edit)', objects: [{ id: 'o1', type: 'label', x: 0.2, y: 0.3, text: 'nucleus' }] },
  baselineSignature: canvasSignature(state0),
  ...over,
}))
const renderStudio = () => render(<MemoryRouter><VisualStudioPage /></MemoryRouter>)
const titleInput = () => screen.getByLabelText('Visual title')

beforeEach(() => {
  localStorage.clear()
  mockProfile = {}
  vi.clearAllMocks()
})

describe('Visual Studio — unsaved canvas work is offered back', () => {
  it('shows a resume banner on Home when a draft exists', async () => {
    seedDraft()
    renderStudio()
    expect(await screen.findByText(/You have an unsaved visual/i)).toBeTruthy()
    expect(screen.getByText('Plant cell (my edit)')).toBeTruthy()
  })

  it('shows no banner when there is no draft', () => {
    renderStudio()
    expect(screen.queryByText(/You have an unsaved visual/i)).toBeNull()
  })

  it('shows no banner when Autosave drafts is switched off', () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    seedDraft()
    renderStudio()
    expect(screen.queryByText(/You have an unsaved visual/i)).toBeNull()
  })

  it('refuses a draft whose image can no longer be loaded (blob: URL)', () => {
    seedDraft({ visual: { title: 'x', imageUrl: 'blob:http://x/1' } })
    renderStudio()
    expect(screen.queryByText(/You have an unsaved visual/i)).toBeNull()
  })

  it('Resume reopens the canvas exactly as it was left', async () => {
    seedDraft()
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }))
    expect(titleInput().value).toBe('Plant cell (my edit)')
    expect(screen.queryByText(/You have an unsaved visual/i)).toBeNull()
  })

  it('Discard removes the draft for good', async () => {
    seedDraft()
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }))
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(screen.queryByText(/You have an unsaved visual/i)).toBeNull()
  })
})

describe('Visual Studio — the canvas drafts what is edited', () => {
  async function openResumed() {
    seedDraft()
    renderStudio()
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }))
  }

  it('writes an edit made an instant before the page is left', async () => {
    await openResumed()
    fireEvent.change(titleInput(), { target: { value: 'Plant cell v3' } })
    expect(JSON.parse(localStorage.getItem(KEY)).state.title).toBe('Plant cell (my edit)') // debounce has not fired
    window.dispatchEvent(new Event('pagehide'))
    const saved = JSON.parse(localStorage.getItem(KEY))
    expect(saved.state.title).toBe('Plant cell v3')
    expect(saved.state.objects).toHaveLength(1) // the label survives
    expect(saved.visual.imageUrl).toBe('https://x/y.png')
  })

  it('writes nothing when the switch is off, even for an edited canvas', () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    render(<MemoryRouter><VisualCanvas visual={{ title: 'T', imageUrl: 'https://x/y.png', labels: [] }} onBack={() => {}} /></MemoryRouter>)
    fireEvent.change(titleInput(), { target: { value: 'edited with autosave off' } })
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('files nothing for a canvas that has not been changed', () => {
    const { unmount } = render(<MemoryRouter><VisualCanvas visual={{ title: 'T', imageUrl: 'https://x/y.png', labels: [] }} onBack={() => {}} /></MemoryRouter>)
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('a real Save to My Visuals drops the draft and it is not written back', async () => {
    await openResumed()
    fireEvent.click(screen.getByRole('button', { name: /Save to My Visuals/i }))
    await waitFor(() => expect(saveVisualAsset).toHaveBeenCalled())
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull())
    window.dispatchEvent(new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
