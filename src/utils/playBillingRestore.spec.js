import { beforeEach, describe, expect, it, vi } from 'vitest'

const restorePlayPlan = vi.fn()
vi.mock('./playBilling', () => ({ restorePlayPlan: (...a) => restorePlayPlan(...a) }))
vi.mock('./analytics', () => ({ capture: vi.fn() }))

let mod
beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  mod = await import('./playBillingRestore')
})
const T = 1_000_000

describe('maybeRestorePlayPurchases', () => {
  it('a check that failed is tried again on the next return to the app', async () => {
    restorePlayPlan.mockResolvedValueOnce({ kind: 'failed' }).mockResolvedValue({ kind: 'none' })
    await mod.maybeRestorePlayPurchases('u1', T)
    await mod.maybeRestorePlayPurchases('u1', T + 1000)
    await mod.maybeRestorePlayPurchases('u1', T + 2000)
    expect(restorePlayPlan).toHaveBeenCalledTimes(2)
  })

  it('asks again after ten minutes, and at once for another account', async () => {
    restorePlayPlan.mockResolvedValue({ kind: 'none' })
    await mod.maybeRestorePlayPurchases('u1', T)
    await mod.maybeRestorePlayPurchases('u2', T + 1)
    await mod.maybeRestorePlayPurchases('u1', T + mod.CHECK_EVERY_MS)
    expect(restorePlayPlan).toHaveBeenCalledTimes(3)
  })

  it('after a payment we are not sure about, every return checks until the plan opens', async () => {
    restorePlayPlan.mockResolvedValueOnce({ kind: 'none' }).mockResolvedValue({ kind: 'active' })
    mod.noteUnsettledPlayPurchase()
    for (let i = 0; i < 4; i += 1) await mod.maybeRestorePlayPurchases('u1', T + i)
    expect(restorePlayPlan).toHaveBeenCalledTimes(2)
  })

  it('no internet: waits', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await mod.maybeRestorePlayPurchases('u1', T)
    online.mockRestore()
    expect(restorePlayPlan).not.toHaveBeenCalled()
  })
})
