import { describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), doc: vi.fn((_db, _c, id) => id), query: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
  getDoc: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(async () => {}), deleteDoc: vi.fn(),
  serverTimestamp: () => 'now', writeBatch: vi.fn(),
}))
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(), httpsCallable: vi.fn() }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {}, auth: { currentUser: { uid: 'a1' } } }))

import { getDoc, getDocs, setDoc } from 'firebase/firestore'
import { listWordsForAdmin, saveWord } from './spellingContentService'

const WORD = { word: 'neighbour', grade: 7, band: 'silent', contextSentence: 'Our ___ helped us.', status: 'approved', approved: true, active: true }
const stored = (data) => getDoc.mockResolvedValueOnce({ exists: () => Boolean(data), id: 'g7_neighbour', data: () => data })
const written = () => setDoc.mock.calls.at(-1)[1]

describe('saving a spelling word', () => {
  it('never approves a word because the form said so', async () => {
    stored(null)
    await saveWord(WORD)
    expect(written()).toMatchObject({ status: 'pending', approved: false })

    stored({ ...WORD, status: 'rejected', approved: false })
    await saveWord({ ...WORD, id: 'g7_neighbour' })
    expect(written()).toMatchObject({ status: 'rejected', approved: false })
  })

  it('keeps a real approval when only the sound changed, and sends new words back to review', async () => {
    stored(WORD)
    await saveWord({ ...WORD, id: 'g7_neighbour', audio: 'https://zedexams.com/a.mp3', status: 'draft', approved: false })
    expect(written()).toMatchObject({ status: 'approved', approved: true })

    stored(WORD)
    await saveWord({ ...WORD, id: 'g7_neighbour', contextSentence: 'My ___ sells maize.' })
    expect(written()).toMatchObject({ status: 'pending', approved: false })
  })

  it('puts a word marked approved that nobody approved back in review', async () => {
    stored({ ...WORD, approved: false })
    await saveWord({ ...WORD, id: 'g7_neighbour' })
    expect(written()).toMatchObject({ status: 'pending', approved: false })
  })

  it('does not write a new word over one that is already there', async () => {
    setDoc.mockClear()
    stored(WORD)
    await expect(saveWord({ ...WORD, contextSentence: 'My ___ sells maize.' })).rejects.toThrow(/already in the Grade 7 list/)
    expect(setDoc).not.toHaveBeenCalled()
  })
})

it('an empty answer from the phone itself is a failed read, not an empty list', async () => {
  getDocs.mockResolvedValueOnce({ empty: true, docs: [], metadata: { fromCache: true } })
  await expect(listWordsForAdmin({ grade: 7 })).rejects.toThrow()
  getDocs.mockResolvedValueOnce({ empty: true, docs: [], metadata: { fromCache: false } })
  await expect(listWordsForAdmin({ grade: 7 })).resolves.toEqual([])
})
