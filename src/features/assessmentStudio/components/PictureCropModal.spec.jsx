/**
 * PictureCropModal — the crop step before a picked picture goes into a paper.
 *
 * jsdom has no image decoder and no canvas, so the picture's size is set on
 * the <img> by hand and the canvas is stubbed. The geometry itself is tested
 * under plain node (lib/pictureCrop.test.js).
 *
 * Run: npm run test:unit -- PictureCropModal
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import PictureCropModal from './PictureCropModal.jsx'

let urlCount = 0
const createObjectURL = vi.fn(() => `blob:test/${++urlCount}`)
const revokeObjectURL = vi.fn()
URL.createObjectURL = createObjectURL
URL.revokeObjectURL = revokeObjectURL

const photo = () => new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' })

function renderModal(props = {}) {
  const onUse = vi.fn()
  const onCancel = vi.fn()
  const file = props.file || photo()
  const view = render(<PictureCropModal file={file} onUse={onUse} onCancel={onCancel} {...props} />)
  return { ...view, onUse, onCancel, file }
}

// Stand in for the browser decoding a 4000 × 3000 (4:3) phone photo.
function loadPicture(width = 4000, height = 3000) {
  const img = screen.getByAltText('The picture you chose')
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  fireEvent.load(img)
  return img
}

const useButton = () => screen.getByRole('button', { name: /use picture/i })
const box = () => screen.getByTestId('picture-crop-box')

beforeEach(() => {
  urlCount = 0
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
})

describe('PictureCropModal', () => {
  it('names what the picture is for and waits for the picture before it can be used', () => {
    renderModal({ subject: 'option B' })
    expect(screen.getByRole('dialog', { name: 'Crop the picture for option B' })).toBeInTheDocument()
    expect(useButton()).toBeDisabled()
    loadPicture()
    expect(useButton()).toBeEnabled()
  })

  it('opens on the whole picture, and using it unchanged passes the original file on untouched', () => {
    const { onUse, file } = renderModal()
    loadPicture()
    expect(box().style.left).toBe('0%')
    expect(box().style.width).toBe('100%')
    fireEvent.click(useButton())
    expect(onUse).toHaveBeenCalledTimes(1)
    expect(onUse.mock.calls[0][0]).toBe(file)
  })

  it('offers Free and Square: a square on a landscape photo is the full height, centred', () => {
    renderModal()
    loadPicture(4000, 3000)
    expect(document.querySelectorAll('[data-handle]')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    expect(screen.getByRole('button', { name: 'Square' })).toHaveAttribute('aria-pressed', 'true')
    expect(box().style.width).toBe('75%')
    expect(box().style.left).toBe('12.5%')
    expect(box().style.height).toBe('100%')
    // A square resizes from its corners only.
    expect(document.querySelectorAll('[data-handle]')).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: /whole picture/i }))
    expect(box().style.width).toBe('100%')
  })

  it('draws a new box when a finger drags across the picture', () => {
    renderModal()
    loadPicture()
    const layer = screen.getByTestId('picture-crop-layer')
    layer.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 })
    fireEvent.pointerDown(layer, { pointerType: 'touch', pointerId: 3, clientX: 40, clientY: 30 })
    fireEvent.pointerMove(layer, { pointerType: 'touch', pointerId: 3, clientX: 360, clientY: 270 })
    fireEvent.pointerUp(layer, { pointerType: 'touch', pointerId: 3, clientX: 360, clientY: 270 })
    expect(box().style.left).toBe('10%')
    expect(box().style.top).toBe('10%')
    expect(box().style.width).toBe('80%')
    expect(box().style.height).toBe('80%')
  })

  it('treats a tap on the picture as a tap, not a new tiny box', () => {
    renderModal()
    loadPicture()
    const layer = screen.getByTestId('picture-crop-layer')
    layer.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 })
    fireEvent.pointerDown(layer, { pointerType: 'touch', pointerId: 4, clientX: 200, clientY: 150 })
    fireEvent.pointerMove(layer, { pointerType: 'touch', pointerId: 4, clientX: 202, clientY: 151 })
    fireEvent.pointerUp(layer, { pointerType: 'touch', pointerId: 4 })
    expect(box().style.width).toBe('100%')
  })

  it('moves the box with the arrow keys', () => {
    renderModal()
    loadPicture(4000, 3000)
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    fireEvent.keyDown(box(), { key: 'ArrowRight' })
    expect(box().style.left).toBe('14.5%')
    fireEvent.keyDown(box(), { key: 'ArrowRight', shiftKey: true })
    expect(box().style.left).toBe('24.5%')
  })

  it('Cancel, the close button and Escape add nothing', () => {
    const { onUse, onCancel } = renderModal()
    loadPicture()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: /cancel and close/i }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(3)
    expect(onUse).not.toHaveBeenCalled()
  })

  it('a tap on the dim backdrop cancels, but a press that started on the picture does not', () => {
    const { onCancel } = renderModal()
    loadPicture()
    const scrim = document.querySelector('.sv-crop-scrim')
    fireEvent.pointerDown(scrim)
    fireEvent.click(scrim)
    expect(onCancel).toHaveBeenCalledTimes(1)
    const layer = screen.getByTestId('picture-crop-layer')
    layer.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 })
    fireEvent.pointerDown(layer, { pointerId: 9, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(layer, { pointerId: 9 })
    fireEvent.click(scrim)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps its clicks to itself, so a tap in here never marks an answer option correct', () => {
    const onRowClick = vi.fn()
    const onUse = vi.fn()
    render(
      <div onClick={onRowClick}>
        <PictureCropModal file={photo()} onUse={onUse} onCancel={vi.fn()} />
      </div>,
    )
    loadPicture()
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    fireEvent.click(screen.getByRole('button', { name: 'Free' }))
    expect(onRowClick).not.toHaveBeenCalled()
  })

  it('a picture this browser cannot show can still be added as it is', () => {
    const { onUse, file } = renderModal()
    fireEvent.error(screen.getByAltText('The picture you chose'))
    expect(screen.getByRole('alert')).toHaveTextContent(/can't be shown here/i)
    fireEvent.click(screen.getByRole('button', { name: /add as it is/i }))
    expect(onUse.mock.calls[0][0]).toBe(file)
  })

  it('releases the picture when it closes', () => {
    const { unmount } = renderModal()
    unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test/1')
  })
})

describe('PictureCropModal — saving a crop', () => {
  let drawImage
  let getContext
  let toBlob

  beforeEach(() => {
    drawImage = vi.fn()
    getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
      fillStyle: '',
      imageSmoothingQuality: 'low',
    })
    toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type) {
      cb(new Blob(['cropped'], { type }))
    })
  })

  afterEach(() => {
    getContext.mockRestore()
    toBlob.mockRestore()
  })

  it('cuts the chosen part, at no more than 1600px, as a JPEG named after the original', async () => {
    const { onUse } = renderModal()
    loadPicture(4000, 3000)
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    await act(async () => { fireEvent.click(useButton()) })
    expect(drawImage).toHaveBeenCalledTimes(1)
    const [, sx, sy, sw, sh, dx, dy, dw, dh] = drawImage.mock.calls[0]
    expect([sx, sy, sw, sh]).toEqual([500, 0, 3000, 3000])
    expect([dx, dy, dw, dh]).toEqual([0, 0, 1600, 1600])
    expect(toBlob.mock.calls[0][1]).toBe('image/jpeg')
    const saved = onUse.mock.calls[0][0]
    expect(saved).toBeInstanceOf(File)
    expect(saved.name).toBe('photo-cropped.jpg')
    expect(saved.type).toBe('image/jpeg')
  })

  it('if the crop cannot be made, says so and still offers the picture as it is', async () => {
    toBlob.mockImplementation((cb) => cb(null))
    const { onUse, file } = renderModal()
    loadPicture()
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    await act(async () => { fireEvent.click(useButton()) })
    expect(onUse).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be cropped/i)
    fireEvent.click(screen.getByRole('button', { name: /add as it is/i }))
    expect(onUse.mock.calls[0][0]).toBe(file)
  })
})
