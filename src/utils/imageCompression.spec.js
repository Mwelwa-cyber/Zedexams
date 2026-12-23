import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../firebase/attestedStorage', () => ({ uploadBytes: vi.fn(), deleteObject: vi.fn() }))

import { compressImage } from './imageCompression.js'
import { compressImportedImage } from './quizDocumentImport.js'

// The output is JPEG, which has no transparency: without white underneath, a
// transparent PNG diagram becomes black lines on black.
describe.each([
  ['compressImage', compressImage],
  ['compressImportedImage', compressImportedImage],
])('%s', (_name, compress) => {
  let calls
  beforeEach(() => {
    calls = []
    vi.stubGlobal('Image', class {
      width = 40
      height = 20
      set src(_v) { setTimeout(() => this.onload(), 0) }
    })
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    const context = {
      fillRect: (...a) => calls.push(['fill', context.fillStyle, ...a]),
      drawImage: () => calls.push(['draw']),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
    HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(['x']))
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('paints white under the picture before drawing it', async () => {
    await compress(new Blob(['png']))
    expect(calls).toEqual([['fill', '#ffffff', 0, 0, 40, 20], ['draw']])
  })
})
