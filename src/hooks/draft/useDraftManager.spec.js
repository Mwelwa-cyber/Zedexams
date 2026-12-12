import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

// Mock the I/O layers so the hook can be exercised without IndexedDB / Firestore.
vi.mock('./draftIdbStore.js', () => ({
  writeLocalMirror: vi.fn(),
  idbGetDraft: vi.fn(async () => null),
  idbPutDraft: vi.fn(async () => {}),
  idbDeleteDraft: vi.fn(async () => {}),
  idbSweepExpired: vi.fn(async () => {}),
}))
vi.mock('./draftCloudSync.js', () => ({
  saveDraftRemote: vi.fn(async () => 'synced'),
  deleteDraftRemote: vi.fn(async () => {}),
  loadDraftMerged: vi.fn(async () => ({ draft: null, source: null, remoteVersions: [] })),
}))
vi.mock('./draftTabLock.js', () => ({
  createTabLock: () => ({ stop: () => {}, getStatus: () => 'owner' }),
}))
vi.mock('../../utils/criticalWork.js', () => ({
  beginCriticalWork: vi.fn(() => vi.fn()),
}))
// The hook reads the teacher's "Autosave drafts" preference off the profile.
let mockProfile = null
vi.mock('../../contexts/AuthContext.jsx', () => ({
  useAuth: () => ({ userProfile: mockProfile }),
}))

import { useDraftManager } from './useDraftManager.js'
import { idbPutDraft, idbGetDraft, idbDeleteDraft, writeLocalMirror } from './draftIdbStore.js'
import { saveDraftRemote, loadDraftMerged, deleteDraftRemote } from './draftCloudSync.js'
import { beginCriticalWork } from '../../utils/criticalWork.js'

const descriptor = {
  studioId: 'worksheet',
  schemaVersion: 1,
  serialize: (s) => ({ form: s.form }),
  hydrate: (p) => ({ form: p.form }),
  isNonEmpty: (p) => Boolean(p?.form?.topic),
}

const baseProps = {
  studioId: 'worksheet',
  uid: 'u1',
  draftId: 'worksheet-current',
  descriptor,
  enabled: true,
  debounceMs: 20,
}

beforeEach(() => {
  vi.clearAllMocks()
  mockProfile = null
})

describe('useDraftManager', () => {
  it('auto-saves locally and to the cloud after the debounce', async () => {
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...baseProps, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    // Empty form → nothing persisted.
    await new Promise((r) => setTimeout(r, 40))
    expect(idbPutDraft).not.toHaveBeenCalled()

    // A real edit → auto-save fires.
    rerender({ state: { form: { topic: 'Fractions' } } })
    await waitFor(() => expect(idbPutDraft).toHaveBeenCalled())
    await waitFor(() => expect(saveDraftRemote).toHaveBeenCalled())
    // Announced critical work while dirty (unload/PWA protection).
    expect(beginCriticalWork).toHaveBeenCalled()
  })

  it('offers a recoverable draft found on mount', async () => {
    loadDraftMerged.mockResolvedValueOnce({
      draft: { form: { topic: 'Recovered' }, savedAt: Date.now(), schemaVersion: 1 },
      source: 'remote',
      remoteVersions: [],
    })
    const onRestore = vi.fn()
    const { result } = renderHook(() =>
      useDraftManager({ ...baseProps, state: { form: { topic: '' } }, onRestore }),
    )
    await waitFor(() => expect(result.current.recovery.available).toBe(true))
    expect(result.current.source).toBe('remote')

    act(() => { result.current.acceptRecovery() })
    expect(onRestore).toHaveBeenCalledWith({ form: { topic: 'Recovered' } })
    expect(result.current.recovery.available).toBe(false)
  })

  it('clear() wipes local + cloud drafts', async () => {
    const { result } = renderHook(() =>
      useDraftManager({ ...baseProps, state: { form: { topic: 'x' } } }),
    )
    await act(async () => { await result.current.clear() })
    expect(idbDeleteDraft).toHaveBeenCalled()
    expect(deleteDraftRemote).toHaveBeenCalled()
  })

  it('does not read a draft when disabled', async () => {
    renderHook(() =>
      useDraftManager({ ...baseProps, enabled: false, state: { form: { topic: 'x' } } }),
    )
    await new Promise((r) => setTimeout(r, 30))
    expect(idbGetDraft).not.toHaveBeenCalled()
  })
})

// ── Loss scenarios: an edit made INSIDE the debounce window ──────────────────
// The debounce (2.5s in production) is a window in which the newest keystrokes
// exist only in React state. Refresh, tab-hide, or leaving the studio inside it
// used to lose them: the "synchronous last-gasp mirror" the store documents was
// only ever written AFTER the debounce.
describe('useDraftManager — never loses an edit inside the debounce window', () => {
  const slow = { ...baseProps, debounceMs: 60_000 } // the timer will never fire

  it('writes the mirror synchronously when the page is being hidden', () => {
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...slow, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Fractions' } } })
    expect(writeLocalMirror).not.toHaveBeenCalled()

    window.dispatchEvent(new Event('pagehide'))

    expect(writeLocalMirror).toHaveBeenCalledTimes(1)
    const [ident, payload] = writeLocalMirror.mock.calls[0]
    expect(ident).toEqual({ studioId: 'worksheet', uid: 'u1', draftId: 'worksheet-current' })
    expect(payload.form.topic).toBe('Fractions')
    // …and starts the full persist (IndexedDB + cloud) too, best effort.
    expect(idbPutDraft).toHaveBeenCalled()
  })

  it('also flushes when the tab goes to the background (mobile app switch)', () => {
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...slow, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Decimals' } } })
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(writeLocalMirror).toHaveBeenCalledTimes(1)
    expect(writeLocalMirror.mock.calls[0][1].form.topic).toBe('Decimals')
  })

  it('flushes when the studio unmounts (in-app navigation)', () => {
    const { rerender, unmount } = renderHook(
      ({ state }) => useDraftManager({ ...slow, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Ratios' } } })
    unmount()
    expect(writeLocalMirror).toHaveBeenCalledTimes(1)
    expect(writeLocalMirror.mock.calls[0][1].form.topic).toBe('Ratios')
  })

  it('does not re-write anything when nothing is pending', async () => {
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...baseProps, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Fractions' } } })
    await waitFor(() => expect(idbPutDraft).toHaveBeenCalled()) // debounce fired
    writeLocalMirror.mockClear()
    window.dispatchEvent(new Event('pagehide'))
    expect(writeLocalMirror).not.toHaveBeenCalled()
  })

  it('does not resurrect a draft the studio just cleared', async () => {
    const { rerender, result, unmount } = renderHook(
      ({ state }) => useDraftManager({ ...slow, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Fractions' } } })
    await act(async () => { await result.current.clear() })
    unmount()
    expect(writeLocalMirror).not.toHaveBeenCalled()
  })
})

describe('useDraftManager — the "Autosave drafts" preference', () => {
  it('writes nothing and offers nothing when the teacher switched autosave off', async () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...baseProps, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Fractions' } } })
    await new Promise((r) => setTimeout(r, 60))
    window.dispatchEvent(new Event('pagehide'))
    expect(idbGetDraft).not.toHaveBeenCalled()
    expect(idbPutDraft).not.toHaveBeenCalled()
    expect(writeLocalMirror).not.toHaveBeenCalled()
    expect(beginCriticalWork).not.toHaveBeenCalled()
  })

  it('is ON when the teacher has never touched the setting', async () => {
    mockProfile = { teacherPreferences: {} }
    const { rerender } = renderHook(
      ({ state }) => useDraftManager({ ...baseProps, state }),
      { initialProps: { state: { form: { topic: '' } } } },
    )
    rerender({ state: { form: { topic: 'Fractions' } } })
    await waitFor(() => expect(idbPutDraft).toHaveBeenCalled())
  })
})
