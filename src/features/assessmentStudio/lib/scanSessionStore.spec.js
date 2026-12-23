import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearScanSession, loadScanSession, saveScanSession } from './scanSessionStore'

// Just enough IndexedDB for one object store: requests settle on a microtask and
// the transaction completes once nothing is left queued.
function fakeIndexedDb(records) {
  function transaction() {
    const tx = {}
    let pending = 0
    const settle = (req, result) => {
      pending += 1
      queueMicrotask(() => {
        req.result = result()
        req.onsuccess?.()
        pending -= 1
        queueMicrotask(() => { if (pending === 0) tx.oncomplete?.() })
      })
      return req
    }
    tx.objectStore = () => ({
      get: key => settle({}, () => records.get(key)),
      put: (value, key) => settle({}, () => { records.set(key, value) }),
      delete: key => settle({}, () => { records.delete(key) }),
      openCursor: () => {
        const keys = [...records.keys()]
        const req = {}
        const step = () => settle(req, () => {
          const key = keys.shift()
          if (key === undefined) return null
          return { value: records.get(key), delete: () => records.delete(key), continue: step }
        })
        return step()
      },
    })
    return tx
  }
  return {
    open: () => {
      const req = { result: { transaction, close: () => {}, objectStoreNames: { contains: () => true } } }
      queueMicrotask(() => req.onsuccess?.())
      return req
    },
  }
}

describe('scanSessionStore', () => {
  let records
  beforeEach(() => {
    records = new Map()
    vi.stubGlobal('indexedDB', fakeIndexedDb(records))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('never offers one account the pages another account scanned', async () => {
    await saveScanSession('teacher-a', [{ id: 'p1' }])
    expect(await loadScanSession('teacher-b')).toEqual([])
    expect(await loadScanSession('teacher-a')).toEqual([{ id: 'p1' }])
  })

  it('clears only its own account, and stores nothing without one', async () => {
    await saveScanSession('teacher-a', [{ id: 'p1' }])
    await clearScanSession('teacher-b')
    await saveScanSession('', [{ id: 'p2' }])
    expect([...records.keys()]).toEqual(['user:teacher-a'])
    expect(await loadScanSession('')).toEqual([])
  })

  it('removes the old shared record and expired sessions without offering them', async () => {
    records.set('current', { pages: [{ id: 'old' }], savedAt: Date.now() })
    records.set('user:teacher-a', { pages: [{ id: 'stale' }], savedAt: Date.now() - 25 * 60 * 60 * 1000 })
    expect(await loadScanSession('teacher-b')).toEqual([])
    expect(records.size).toBe(0)
  })
})
