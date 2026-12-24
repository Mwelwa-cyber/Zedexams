import { describe, it, expect, vi, beforeEach } from 'vitest'

// The picture-bank upload helpers must reject non-raster images (SVG in
// particular) before they ever reach Storage — the storage.rules validator is
// the security backstop, this is the friendly-message + defence-in-depth layer.
// We mock the Firebase surface so the pure input-validation branch runs without
// a live backend: a rejected file must throw BEFORE uploadBytes is called.

const uploadBytes = vi.fn(async () => ({ ref: {} }))
const getDownloadURL = vi.fn(async () => 'https://example.test/x.png')

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  deleteDoc: vi.fn(),
  doc: vi.fn(() => ({ id: 'pic123' })),
  getDocs: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  setDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(),
}))
vi.mock('firebase/storage', () => ({
  ref: vi.fn(() => ({})),
  uploadBytes: (...args) => uploadBytes(...args),
  getDownloadURL: (...args) => getDownloadURL(...args),
  deleteObject,
}))
const nameCallable = vi.hoisted(() => vi.fn())
const deleteObject = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(() => ({})),
  httpsCallable: vi.fn(() => nameCallable),
}))
vi.mock('../firebase/config', () => ({
  default: {},
  db: {},
  storage: {},
  // Storage writes go through the attested wrappers (App Check enforcement);
  // an attested device is the default for these tests.
  assertStorageWriteAttested: vi.fn(() => Promise.resolve({ ok: true, reason: 'attested' })),
}))
vi.mock('./generateDiagram', () => ({ generateDiagram: vi.fn() }))

const { getDocs, setDoc } = await import('firebase/firestore')
const { generateDiagram } = await import('./generateDiagram')
const {
  uploadBankPicture, uploadStagedBankPicture, warmPictureUrls, nameStagedPictures, deleteBankPicture,
  listBankPictures, generateBankPicture,
} = await import('./pictureBankService')

// Real PNG magic bytes; a "<script>" payload for the renamed-file threat.
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]
const SCRIPT_BYTES = [0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e, 0x00, 0x00, 0x00, 0x00]

function fakeFile({ type, size = 1024, name = 'pic', bytes = PNG_BYTES }) {
  return {
    type,
    size,
    name,
    // assertFileSignature reads the leading bytes via slice().arrayBuffer().
    slice() {
      return { async arrayBuffer() { return Uint8Array.from(bytes).buffer } }
    },
  }
}

describe('nameStagedPictures', () => {
  const ids = Array.from({ length: 95 }, (_, i) => `p${i}`)
  beforeEach(() => { nameCallable.mockReset() })

  it('sends a long list in batches the callable accepts and adds up the results', async () => {
    nameCallable.mockImplementation(async ({ pictureIds }) => ({ data: { named: pictureIds.length, warnings: ['w'] } }))
    const res = await nameStagedPictures(ids)
    expect(nameCallable.mock.calls.map(([d]) => d.pictureIds.length)).toEqual([40, 40, 15])
    expect(res).toMatchObject({ named: 95, total: 95, warnings: ['w', 'w', 'w'] })
  })

  it('keeps what was named when a later batch fails', async () => {
    nameCallable.mockResolvedValueOnce({ data: { named: 40 } }).mockRejectedValueOnce(new Error('offline'))
    const res = await nameStagedPictures(ids)
    expect(res.named).toBe(40)
    expect(res.warnings[0]).toMatch(/offline/)
  })
})

describe('deleteBankPicture', () => {
  it('leaves the file, because papers that use the picture show the same one', async () => {
    expect(await deleteBankPicture({ id: 'p1', storagePath: 'picture-bank/p1.png' })).toBe(true)
    expect(deleteObject).not.toHaveBeenCalled()
  })
})

describe('what the admin page is told', () => {
  it('says it could not look, instead of an empty bank', async () => {
    getDocs.mockRejectedValueOnce(new Error('no'))
    await expect(listBankPictures()).rejects.toThrow('no')
    getDocs.mockResolvedValueOnce({ empty: true, docs: [], metadata: { fromCache: true } })
    await expect(listBankPictures()).rejects.toThrow()
    getDocs.mockResolvedValueOnce({ empty: true, docs: [], metadata: { fromCache: false } })
    expect(await listBankPictures()).toEqual([])
  })

  it('keeps a picture made with AI away from teachers until an admin adds it', async () => {
    generateDiagram.mockResolvedValue({ url: 'https://example.test/ear.png' })
    await generateBankPicture({ prompt: 'an ear', name: 'Ear', keywords: 'ear', uid: 'a' })
    expect(setDoc).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ status: 'staged', name: 'Ear', keywords: ['ear'] }))
  })
})

describe('pictureBankService upload validation', () => {
  beforeEach(() => {
    uploadBytes.mockClear()
    getDownloadURL.mockClear()
  })

  const meta = { name: 'Cell diagram', keywords: 'cell,biology', subject: 'science', uid: 'admin1' }

  it('rejects an SVG on the active upload path without touching Storage', async () => {
    await expect(
      uploadBankPicture(fakeFile({ type: 'image/svg+xml', name: 'payload.svg' }), meta),
    ).rejects.toThrow(/SVG is not allowed/i)
    expect(uploadBytes).not.toHaveBeenCalled()
  })

  it('rejects an SVG on the staged bulk-upload path', async () => {
    await expect(
      uploadStagedBankPicture(fakeFile({ type: 'image/svg+xml', name: 'payload.svg' }), { uid: 'admin1' }),
    ).rejects.toThrow(/SVG is not allowed/i)
    expect(uploadBytes).not.toHaveBeenCalled()
  })

  it('rejects a non-image (PDF masquerading) upload', async () => {
    await expect(
      uploadBankPicture(fakeFile({ type: 'application/pdf', name: 'doc.pdf' }), meta),
    ).rejects.toThrow(/JPEG, PNG or WebP/i)
    expect(uploadBytes).not.toHaveBeenCalled()
  })

  it('rejects an oversized raster image', async () => {
    await expect(
      uploadBankPicture(fakeFile({ type: 'image/png', size: 11 * 1024 * 1024, name: 'big.png' }), meta),
    ).rejects.toThrow(/10 MB limit/i)
    expect(uploadBytes).not.toHaveBeenCalled()
  })

  it('rejects a file declared image/png whose real bytes are not an image (STOR-003)', async () => {
    await expect(
      uploadBankPicture(fakeFile({ type: 'image/png', name: 'evil.png', bytes: SCRIPT_BYTES }), meta),
    ).rejects.toThrow(/contents don't match/i)
    expect(uploadBytes).not.toHaveBeenCalled()
  })

  it('accepts a PNG within the limit and uploads it', async () => {
    await expect(
      uploadBankPicture(fakeFile({ type: 'image/png', name: 'cell.png' }), meta),
    ).resolves.toBe('pic123')
    expect(uploadBytes).toHaveBeenCalledTimes(1)
  })
})

describe('warmPictureUrls', () => {
  beforeEach(() => {
    getDownloadURL.mockClear()
    getDownloadURL.mockImplementation(async () => 'https://example.test/x.png')
  })

  it('resolves every picture missing a cached url and reports each by id', async () => {
    const pictures = [
      { id: 'a', storagePath: 'p/a.png' },
      { id: 'b', storagePath: 'p/b.png' },
      { id: 'c', url: 'https://already-cached.example/c.png' }, // no Storage round trip
    ]
    const resolved = {}
    await warmPictureUrls(pictures, (id, url) => { resolved[id] = url })

    expect(resolved).toEqual({
      a: 'https://example.test/x.png',
      b: 'https://example.test/x.png',
    })
    // Only the two rows missing `.url` should ever touch Storage.
    expect(getDownloadURL).toHaveBeenCalledTimes(2)
  })

  it('never opens more than a handful of Storage requests at once', async () => {
    // Regression for the un-capped version: a bank of 500 rows used to fire
    // one getDownloadURL() per row simultaneously.
    const pictures = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, storagePath: `p/${i}.png` }))
    let inFlight = 0
    let maxInFlight = 0
    getDownloadURL.mockImplementation(async () => {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await Promise.resolve()
      inFlight -= 1
      return 'https://example.test/x.png'
    })

    const resolved = []
    await warmPictureUrls(pictures, (id) => resolved.push(id))

    expect(resolved).toHaveLength(40)
    expect(maxInFlight).toBeLessThanOrEqual(6)
  })

  it('is a no-op with no pending pictures', async () => {
    const onResolved = vi.fn()
    await warmPictureUrls([{ id: 'a', url: 'https://already.example/a.png' }], onResolved)
    expect(onResolved).not.toHaveBeenCalled()
    expect(getDownloadURL).not.toHaveBeenCalled()
  })
})
