// SaveContext — autosave status + undo lifecycle.
//
// Regression focus: the sticky bar keeps showing "Undo" through the
// "All changes saved" linger, so the undo snapshot must survive until the bar
// settles back to idle. Clearing it the moment a save landed left a visible
// Undo button that silently did nothing.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const updateProfileFields = vi.fn().mockResolvedValue(undefined)

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    userProfile: { id: 'u1', displayName: 'Old Name' },
    updateProfileFields,
  }),
}))

import { SettingsSaveProvider, useSettingsSave } from './SaveContext'

function Harness() {
  const { status, canUndo, commit, undo } = useSettingsSave()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="can-undo">{String(canUndo)}</span>
      <button type="button" onClick={() => commit({ displayName: 'New Name' })}>edit</button>
      <button type="button" onClick={undo}>undo</button>
    </div>
  )
}

function renderHarness() {
  return render(
    <SettingsSaveProvider>
      <Harness />
    </SettingsSaveProvider>,
  )
}

// Run the debounce (750ms) + resolve the mocked write so status lands on 'saved'.
async function editAndSave() {
  fireEvent.click(screen.getByText('edit'))
  await act(async () => {
    vi.advanceTimersByTime(800)
  })
}

describe('SettingsSaveProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    updateProfileFields.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounces a commit into one write and reports saved', async () => {
    renderHarness()
    expect(screen.getByTestId('status').textContent).toBe('idle')

    await editAndSave()

    expect(updateProfileFields).toHaveBeenCalledTimes(1)
    expect(updateProfileFields).toHaveBeenCalledWith({ displayName: 'New Name' })
    expect(screen.getByTestId('status').textContent).toBe('saved')
    expect(screen.getByTestId('can-undo').textContent).toBe('true')
  })

  it('undo still reverts during the "All changes saved" linger', async () => {
    renderHarness()
    await editAndSave()
    expect(screen.getByTestId('status').textContent).toBe('saved')

    // The bar still offers Undo here — clicking it must write the old value
    // back, not silently no-op.
    await act(async () => {
      fireEvent.click(screen.getByText('undo'))
    })

    expect(updateProfileFields).toHaveBeenCalledTimes(2)
    expect(updateProfileFields).toHaveBeenLastCalledWith({ displayName: 'Old Name' })
    expect(screen.getByTestId('can-undo').textContent).toBe('false')
  })

  it('ends the undo burst once the bar settles back to idle', async () => {
    renderHarness()
    await editAndSave()

    await act(async () => {
      vi.advanceTimersByTime(2000) // SAVED_LINGER_MS
    })
    expect(screen.getByTestId('status').textContent).toBe('idle')
    expect(screen.getByTestId('can-undo').textContent).toBe('false')

    // With the burst over, undo has nothing to revert — no extra write.
    await act(async () => {
      fireEvent.click(screen.getByText('undo'))
    })
    expect(updateProfileFields).toHaveBeenCalledTimes(1)
  })

  // Two switches in one map, flipped quickly. Each panel writes the whole map,
  // so the second has to be built on the first, whether the first is still
  // waiting or already on its way.
  describe('a second change before the first has come back', () => {
    function Prefs() {
      const { commit, undo, profile, readProfile } = useSettingsSave()
      const flip = (key) => {
        const now = readProfile().prefs || { a: false, b: false }
        commit({ prefs: { ...now, [key]: !now[key] }, 'nested.deep': { [key]: true } })
      }
      return (
        <div>
          <span data-testid="prefs">{JSON.stringify(profile?.prefs ?? null)}</span>
          <span data-testid="deep">{JSON.stringify(profile?.nested?.deep ?? null)}</span>
          <button type="button" onClick={() => flip('a')}>a</button>
          <button type="button" onClick={() => flip('b')}>b</button>
          <button type="button" onClick={undo}>undo</button>
        </div>
      )
    }
    const renderPrefs = () => render(<SettingsSaveProvider><Prefs /></SettingsSaveProvider>)

    it('shows a change at once and keeps it when another follows', async () => {
      renderPrefs()
      fireEvent.click(screen.getByText('a'))
      expect(screen.getByTestId('prefs').textContent).toBe('{"a":true,"b":false}')
      expect(screen.getByTestId('deep').textContent).toBe('{"a":true}')
      fireEvent.click(screen.getByText('b'))
      await act(async () => { vi.advanceTimersByTime(800) })
      expect(updateProfileFields.mock.calls[0][0].prefs).toEqual({ a: true, b: true })
    })

    it('keeps the first change while its write is still in flight', async () => {
      let land
      updateProfileFields.mockImplementationOnce(() => new Promise((resolve) => { land = resolve }))
      renderPrefs()
      fireEvent.click(screen.getByText('a'))
      await act(async () => { vi.advanceTimersByTime(800) })
      fireEvent.click(screen.getByText('b'))
      await act(async () => { land() })
      await act(async () => { vi.advanceTimersByTime(800) })
      expect(updateProfileFields.mock.calls[1][0].prefs).toEqual({ a: true, b: true })
    })

    it('Undo removes a field that did not exist before', async () => {
      renderPrefs()
      fireEvent.click(screen.getByText('a'))
      await act(async () => { vi.advanceTimersByTime(800) })
      await act(async () => { fireEvent.click(screen.getByText('undo')) })
      expect(updateProfileFields).toHaveBeenLastCalledWith({}, { remove: ['prefs', 'nested.deep'] })
      expect(screen.getByTestId('prefs').textContent).toBe('null')
    })

    it('Undo before anything was sent writes nothing', async () => {
      renderPrefs()
      fireEvent.click(screen.getByText('a'))
      await act(async () => { fireEvent.click(screen.getByText('undo')) })
      await act(async () => { vi.advanceTimersByTime(2000) })
      expect(updateProfileFields).not.toHaveBeenCalled()
      expect(screen.getByTestId('prefs').textContent).toBe('null')
    })

    it('a write that fails after Undo is not queued again', async () => {
      let fail
      updateProfileFields.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
      renderPrefs()
      fireEvent.click(screen.getByText('a'))
      await act(async () => { vi.advanceTimersByTime(800) })
      await act(async () => { fireEvent.click(screen.getByText('undo')) })
      await act(async () => { fail(new Error('refused')) })
      await act(async () => { vi.advanceTimersByTime(5000) })
      expect(updateProfileFields).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('prefs').textContent).toBe('null')
    })
  })
})
