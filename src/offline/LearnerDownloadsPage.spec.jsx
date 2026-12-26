/**
 * Downloads and storage for a learner (/offline, learner shell, Z-Study).
 * The page reads the same device store as the teacher's Offline Library; what
 * needs checking here is that a saved item shows its own title (never the raw
 * id), Remove takes it off, and the empty state reads plainly.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../shared/components/SeoHelmet', () => ({ default: () => null }))

const store = { entries: [], payloads: {} }
vi.mock('./offlineStore.js', () => ({
  listEntries: vi.fn(async () => store.entries),
  getContent: vi.fn(async (type, id) => ({ payload: store.payloads[`${type}:${id}`] ?? null })),
  clearUnpinned: vi.fn(async () => { if (!store.stuck) store.entries = store.entries.filter((e) => e.pinned) }),
  clearPinned: vi.fn(async () => { store.entries = store.entries.map((e) => ({ ...e, pinned: false })) }),
}))
const unpin = vi.fn(async (type, id) => {
  store.entries = store.entries.map((e) => (e.type === type && e.id === id ? { ...e, pinned: false } : e))
})
vi.mock('./contentCache.js', () => ({ unpin: (...a) => unpin(...a) }))
vi.mock('../features/papers', () => ({
  listSavedPapers: async () => store.papers,
  removePaperOffline: async (id) => { store.papers = store.papers.filter((p) => p.id !== id) },
}))
vi.mock('../features/notes', () => ({
  listSavedReadings: async () => store.readings,
  forgetReading: async (r) => { store.readings = store.readings.filter((x) => x.audioPath !== r.audioPath) },
}))
vi.mock('../utils/pastPapers', () => ({ getCachedPublishedPapers: () => [{ id: 'old', title: 'Grade 7 Science 2019' }] }))

import LearnerDownloadsPage, { savedItemTitle, storageBarParts } from './LearnerDownloadsPage'

function mount() {
  return render(
    <MemoryRouter initialEntries={['/offline']}>
      <div className="lhx"><LearnerDownloadsPage /></div>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  unpin.mockClear()
  store.entries = []
  store.payloads = {}
  store.papers = []
  store.readings = []
  store.stuck = false
})

describe('savedItemTitle', () => {
  it('uses the saved copy\'s title, and a plain name when there is none', () => {
    expect(savedItemTitle({ title: ' Photosynthesis ' }, 'note')).toBe('Photosynthesis')
    expect(savedItemTitle(null, 'note')).toBe('Saved note')
    expect(savedItemTitle({}, 'mystery')).toBe('Saved item')
  })
})

describe('storageBarParts', () => {
  it('splits the bar between downloads and files saved while reading', () => {
    expect(storageBarParts({ totalBytes: 0 })).toEqual({ down: 0, cache: 0 })
    expect(storageBarParts({ totalBytes: 100, downloadedBytes: 25, cacheBytes: 75 })).toEqual({ down: 25, cache: 75 })
  })
})

describe('LearnerDownloadsPage', () => {
  it('shows each download by its title, not its id, and removes it', async () => {
    store.entries = [{ key: 'note:abc123', type: 'note', id: 'abc123', size: 4096, pinned: true }]
    store.payloads['note:abc123'] = { title: 'Photosynthesis' }
    mount()
    expect(await screen.findByText('Photosynthesis')).toBeTruthy()
    expect(screen.queryByText('abc123')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Photosynthesis' }))
    await waitFor(() => expect(unpin).toHaveBeenCalledWith('note', 'abc123'))
    expect(await screen.findByText(/Nothing downloaded yet/)).toBeTruthy()
  })

  it('has one page heading and a way back to Settings', async () => {
    mount()
    expect(await screen.findByRole('heading', { level: 1, name: 'Downloads and storage' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Back to Settings/ })).toBeTruthy()
  })

  it('says what each button did, and never claims something that did not happen', async () => {
    store.entries = [{ key: 'note:x', type: 'note', id: 'x', size: 4096, pinned: false }]
    mount()
    const clear = await screen.findByRole('button', { name: 'Clear files saved while reading' })
    await waitFor(() => expect(clear).toBeEnabled())
    store.stuck = true
    fireEvent.click(clear)
    expect(await screen.findByText('That did not work. Try again.')).toBeTruthy()
    store.stuck = false
    await waitFor(() => expect(clear).toBeEnabled())
    fireEvent.click(clear)
    expect(await screen.findByText(/^Cleared 4/)).toBeTruthy()
    // Nothing left to clear: the button is switched off.
    expect(clear).toBeDisabled()
  })

  it('lists papers and recordings too, opens them, and Remove all clears everything', async () => {
    store.entries = [{ key: 'note:n1', type: 'note', id: 'n1', size: 1024, pinned: true }]
    store.payloads['note:n1'] = { title: 'Fruits' }
    store.papers = [{ id: 'm25', title: 'Grade 7 Mathematics 2025', size: 2048 }, { id: 'old', title: '', size: 1024 }]
    store.readings = [{ audioPath: 'note-audio/a.mp3', wordsPath: 'note-audio/a.words.json', title: 'The Flower', size: 1024 }]
    mount()
    expect(await screen.findByRole('link', { name: 'Fruits' })).toHaveAttribute('href', '/notes/n1')
    expect(screen.getByRole('link', { name: 'Grade 7 Mathematics 2025' })).toHaveAttribute('href', '/papers/m25')
    expect(screen.getByRole('link', { name: 'Grade 7 Science 2019' })).toBeTruthy()
    expect(screen.getByText('The Flower (Listen)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Grade 7 Mathematics 2025' }))
    expect(await screen.findByText('Removed Grade 7 Mathematics 2025.')).toBeTruthy()
    expect(store.papers).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remove all downloads' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove all' }))
    expect(await screen.findByText(/Nothing downloaded yet/)).toBeTruthy()
    expect([store.papers, store.readings]).toEqual([[], []])
  })
})
