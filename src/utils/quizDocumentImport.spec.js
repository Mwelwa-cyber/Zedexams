import { describe, it, expect, vi } from 'vitest'

vi.mock('firebase/storage', () => ({
  ref: (_storage, path) => ({ path }),
  getDownloadURL: async (ref) => `https://storage/${ref.path}`,
}))
vi.mock('../firebase/attestedStorage', () => ({
  uploadBytes: async (ref) => ({ ref }),
  deleteObject: async () => {},
}))

import { uploadImportedQuestionImages } from './quizDocumentImport.js'
import { assertNoBlobImageUrls } from './importedQuizAssets.js'

describe('uploadImportedQuestionImages', () => {
  it('uploads stacked extra figures too, so no blob: URL blocks the save', async () => {
    const [saved] = await uploadImportedQuestionImages([{
      text: 'x',
      images: [
        { url: 'blob:fig', alt: 'Fig 2', width: 'full', imageAssetId: 'a1' },
        { url: 'https://x/old.png', alt: '', width: 'full' },
      ],
    }], {
      storage: {}, uid: 'u1', assets: { a1: { blob: new Blob(['x']) } }, compressImage: async (f) => f,
    })
    expect(saved.images[0].url).toMatch(/^https:\/\/storage\/quiz-images\/u1\/imports\//)
    expect(saved.images[0]).toMatchObject({ alt: 'Fig 2', width: 'full' })
    expect(saved.images[0]).not.toHaveProperty('imageAssetId')
    expect(saved.images[1].url).toBe('https://x/old.png')
    expect(() => assertNoBlobImageUrls([saved])).not.toThrow()
  })
})
