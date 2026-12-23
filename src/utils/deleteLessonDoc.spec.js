import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'

const batch = { delete: vi.fn(), set: vi.fn(), commit: vi.fn(async () => {}) }
let stored
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'), writeBatch: () => batch, arrayUnion: (v) => ({ add: v }),
  getDoc: async () => ({ exists: () => !!stored, data: () => stored }),
}))
const { deleteLessonDoc } = await import('./deleteLessonDoc')

describe('deleteLessonDoc', () => {
  beforeEach(() => vi.clearAllMocks())

  it('remembers a built-in note in the same write as the delete', async () => {
    stored = { seedKey: 'g7sci_n_1_1' }
    await deleteLessonDoc('n1')
    expect(batch.delete).toHaveBeenCalledWith('lessons/n1')
    expect(batch.set).toHaveBeenCalledWith('settings/notesSeedSync', { deletedSeedKeys: { add: 'g7sci_n_1_1' } }, { merge: true })
    expect(batch.commit).toHaveBeenCalledOnce()
  })

  it("only deletes any other lesson (a teacher may not write settings)", async () => {
    stored = { title: 'My lesson', seedKey: null }
    await deleteLessonDoc('n2')
    expect(batch.delete).toHaveBeenCalledWith('lessons/n2')
    expect(batch.set).not.toHaveBeenCalled()
  })

  it.each(['src/hooks/firestore/adminData.js', 'src/features/notes/lib/firestore.js'])('is how %s deletes', (file) => {
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('await deleteLessonDoc(')
    expect(text).not.toMatch(/deleteDoc\(doc\(db, (NOTES|'lessons')/)
  })
})
