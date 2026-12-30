import { describe, it, expect, vi, beforeEach } from 'vitest'
import { idbSweepExpired } from './draftIdbStore.js'

/* Just enough of IndexedDB for the sweep: one store walked by a cursor. */
const DAY = 24 * 60 * 60 * 1000
let rows

function fakeDb() {
  const later = (fn) => queueMicrotask(fn)
  return {
    close() {},
    transaction() {
      const tx = {}
      tx.objectStore = () => ({
        openCursor() {
          const req = {}
          const list = [...rows]
          const step = () => {
            const value = list.shift()
            req.result = value && {
              value,
              delete: () => { rows = rows.filter((r) => r !== value) },
              continue: () => later(step),
            }
            req.onsuccess()
            if (!value) later(() => tx.oncomplete())
          }
          later(step)
          return req
        },
      })
      return tx
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', {
    open() {
      const req = { result: fakeDb() }
      queueMicrotask(() => req.onsuccess())
      return req
    },
  })
})

describe('idbSweepExpired', () => {
  it('clears only old drafts of the studio being opened', async () => {
    const at = (days) => Date.now() - days * DAY
    rows = [
      { key: 'plan-old', studioId: 'lesson_plan', savedAt: at(8) },
      { key: 'plan-new', studioId: 'lesson_plan', savedAt: at(1) },
      // Kept for 120 days by its own studio. Opening Lesson Plans used to
      // delete a class's marks after 7.
      { key: 'marks', studioId: 'sba_tracker', savedAt: at(30) },
      { key: 'marks-old', studioId: 'sba_tracker', savedAt: at(130) },
    ]
    await idbSweepExpired({ studioId: 'lesson_plan', ttl: 7 * DAY })
    expect(rows.map((r) => r.key)).toEqual(['plan-new', 'marks', 'marks-old'])
    await idbSweepExpired({ studioId: 'sba_tracker', ttl: 120 * DAY })
    expect(rows.map((r) => r.key)).toEqual(['plan-new', 'marks'])
  })
})
