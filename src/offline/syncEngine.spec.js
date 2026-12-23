/**
 * syncEngine.flush — when "Last synced" is stamped. Nothing queued used to mean
 * no stamp at all, so Downloads and storage read "Never" after every Sync now.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('./offlineStore.js', () => ({
  listActions: vi.fn(async () => []),
  replaceOutbox: vi.fn(async () => {}),
  setMeta: vi.fn(async () => {}),
}))

const { flush, _reset } = await import('./syncEngine.js')
const { listActions, setMeta } = await import('./offlineStore.js')

beforeEach(() => { _reset(); vi.clearAllMocks() })
afterEach(() => vi.restoreAllMocks())

describe('flush', () => {
  it('stamps the time when a person asks and nothing is waiting', async () => {
    await flush({ requested: true })
    expect(setMeta).toHaveBeenCalledWith('lastSyncAt', expect.any(Number))
  })

  it('does not stamp on the background poll', async () => {
    await flush()
    expect(setMeta).not.toHaveBeenCalled()
  })

  it('does not stamp while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await flush({ requested: true })
    expect(setMeta).not.toHaveBeenCalled()
  })

  it('does not stamp while an action is still waiting for its retry', async () => {
    listActions.mockResolvedValueOnce([
      { id: 'a', kind: 'quiz-result', status: 'pending', attempts: 1, nextAttemptAt: Date.now() + 60_000 },
    ])
    await flush({ requested: true })
    expect(setMeta).not.toHaveBeenCalled()
  })
})
