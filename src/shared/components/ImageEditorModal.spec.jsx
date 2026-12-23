import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../utils/imageEnhance', () => ({
  loadImage: vi.fn(async () => ({ naturalWidth: 200, naturalHeight: 100 })),
  enhanceImageFile: vi.fn(),
}))

import { loadImage } from '../../utils/imageEnhance'
import { handleBackPress } from '../utils/backHandlerCore.js'
import ImageEditorModal from './ImageEditorModal'

const ctx = { fillRect: vi.fn(), translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  HTMLCanvasElement.prototype.getContext = () => ctx
  HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(['x'], { type: 'image/jpeg' }))
  URL.createObjectURL = vi.fn(() => 'blob:turned')
  URL.revokeObjectURL = vi.fn()
})

describe('ImageEditorModal', () => {
  it('closes on Android back and names itself as a dialog', () => {
    const onClose = vi.fn()
    render(<ImageEditorModal imageUrl="/a.png" onApply={() => {}} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: /edit image/i })).toBeInTheDocument()
    expect(handleBackPress()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('turns the picture for real before the crop box is shown', async () => {
    render(<ImageEditorModal imageUrl="/a.png" onApply={() => {}} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /right/i }))
    fireEvent.click(screen.getByRole('button', { name: /crop/i }))

    await screen.findByRole('button', { name: /apply crop/i })
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2)
    const img = screen.getByAltText('Editing preview')
    expect(img).toHaveAttribute('src', 'blob:turned')
    expect(img.style.transform).toBe('rotate(0deg)')

    // The crop is then cut from the turned picture, with no second turn.
    fireEvent.click(screen.getByRole('button', { name: /apply crop/i }))
    await waitFor(() => expect(loadImage).toHaveBeenLastCalledWith('blob:turned'))
    expect(ctx.rotate).toHaveBeenLastCalledWith(0)
  })
})
