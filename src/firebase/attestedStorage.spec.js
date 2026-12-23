import { describe, it, expect, vi } from 'vitest'

// An UploadTask is thenable: awaited, it waits for the upload and becomes a
// snapshot. The wrapper must hand the caller the task itself.
const task = vi.hoisted(() => ({
  on: () => {},
  snapshot: { ref: 'ref' },
  then: (done) => Promise.resolve({ state: 'success' }).then(done),
}))
vi.mock('firebase/storage', () => ({
  uploadBytes: vi.fn(),
  uploadBytesResumable: vi.fn(() => task),
  uploadString: vi.fn(),
  deleteObject: vi.fn(),
}))
vi.mock('./config', () => ({ assertStorageWriteAttested: vi.fn(async () => {}) }))

import { uploadBytesResumable } from './attestedStorage'

describe('attested uploadBytesResumable', () => {
  it('resolves to the task, not to the finished snapshot', async () => {
    const result = await uploadBytesResumable('ref', 'bytes')
    expect(result.task).toBe(task)
  })
})
