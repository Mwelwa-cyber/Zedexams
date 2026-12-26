/**
 * Offline, Firestore answers from the phone with nothing. That is "could not
 * look", so a teacher's own lists must fail, never read as "you have none".
 */
import { describe, it, expect, vi } from 'vitest'

const answer = vi.hoisted(() => ({ fromCache: true }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {}, auth: { currentUser: { uid: 't1' } }, storage: {} }))
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: () => ({}), doc: () => ({}), query: () => ({}), where: () => null, orderBy: () => null, limit: () => null,
  startAfter: () => null, documentId: () => null,
  getDocs: async () => ({ docs: [], empty: true, size: 0, forEach() {}, metadata: { fromCache: answer.fromCache } }),
}))

vi.mock('firebase/functions', async (original) => ({
  ...(await original()), getFunctions: () => ({}), httpsCallable: () => async () => ({}),
}))

import { getMyAssessments } from '../../../hooks/firestore/authoringData'
import { listTeacherRegisters } from '../../../utils/classRegister'

import { createFirestorePageFetcher } from './firestorePage'

const page = createFirestorePageFetcher({ db: {}, path: 'assessments', orderByFields: [{ field: 'createdAt' }] })
const paperList = async () => (await page({ pageSize: 10 })).items

describe.each([['paper list', paperList], ['papers', getMyAssessments], ['classes', listTeacherRegisters]])('a teacher’s own %s', (_name, read) => {
  it('fails when only the phone answered, with nothing', async () => {
    answer.fromCache = true
    await expect(read('t1')).rejects.toBeTruthy()
  })
  it('is an empty list when the server says so', async () => {
    answer.fromCache = false
    expect(await read('t1')).toEqual([])
  })
})
