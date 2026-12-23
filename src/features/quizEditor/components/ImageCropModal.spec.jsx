/**
 * Behavioural tests for ImageCropModal's Phase 10 mobile/touch upgrades:
 * touch-target size, the initial-crop-from-detected-box behaviour, and the
 * expand/nudge/undo actions. The actual crop export (canvas + real image
 * decode) is not exercised here — jsdom has no real image pipeline; that path
 * is covered indirectly via manual QA and the pure geometry unit tests in
 * cropGeometry.test.js.
 *
 * The same drags and the PNG's pixels are checked in a real Chromium by
 * `npm run smoke:quiz-editor`.
 *
 * Run: npm run test:unit -- ImageCropModal
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImageCropModal from './ImageCropModal'

function overlayBox(container) {
  // The amber crop-selection box is the only element with cursor-move.
  return container.querySelector('.cursor-move')
}

describe('ImageCropModal — touch targets', () => {
  it('every resize handle meets the 28-32px minimum touch target', () => {
    const { container } = render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} />)
    const handles = container.querySelectorAll('[data-handle]')
    expect(handles.length).toBe(8)
    handles.forEach((h) => {
      expect(h.style.width).toBe('32px')
      expect(h.style.height).toBe('32px')
    })
  })
})

describe('ImageCropModal — initial crop rectangle', () => {
  it('defaults to a centred 70% box when no detected figure box is given', () => {
    const { container } = render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} />)
    const box = overlayBox(container)
    expect(box.style.left).toBe('15%')
    expect(box.style.top).toBe('15%')
    expect(box.style.width).toBe('70%')
  })

  it('opens at the AI-detected sourceFigureBox instead of the generic centred box when one is supplied', () => {
    const { container } = render(
      <ImageCropModal
        imageUrl="blob:test"
        onCropped={() => {}}
        onCancel={() => {}}
        initialBox={{ x: 0.2, y: 0.3, w: 0.4, h: 0.25 }}
      />,
    )
    const box = overlayBox(container)
    // Padded (~2.5%) and clamped, so not exactly 20%/30% — but nowhere near
    // the generic 15%/15%/70%/70% default.
    expect(box.style.left).not.toBe('15%')
    expect(box.style.top).not.toBe('15%')
    expect(box.style.width).not.toBe('70%')
  })

  it('names the return button "Last crop" when the box is the admin\'s own, "Auto-detect" otherwise', () => {
    const box = { x: 0.2, y: 0.3, w: 0.4, h: 0.25 }
    const own = render(
      <ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} initialBox={box} initialBoxIsLastCrop />,
    )
    expect(screen.getByRole('button', { name: /Last crop/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Auto-detect/ })).toBeNull()
    own.unmount()
    render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} initialBox={box} />)
    expect(screen.getByRole('button', { name: /Auto-detect/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Last crop/ })).toBeNull()
  })

  it('shows the page/question labels when provided', () => {
    render(
      <ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} pageNumber={6} questionNumber={23} />,
    )
    expect(screen.getByText(/Question 23/)).toBeInTheDocument()
    expect(screen.getByText(/Page 6/)).toBeInTheDocument()
  })
})

describe('ImageCropModal — expand / nudge / undo', () => {
  it('Expand +5% grows the crop box and Undo reverts it', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ImageCropModal
        imageUrl="blob:test"
        onCropped={() => {}}
        onCancel={() => {}}
        initialBox={{ x: 0.3, y: 0.3, w: 0.2, h: 0.2 }}
      />,
    )
    const before = overlayBox(container).style.width
    await user.click(screen.getByRole('button', { name: '+5%' }))
    const after = overlayBox(container).style.width
    expect(parseFloat(after)).toBeGreaterThan(parseFloat(before))

    const undoBtn = screen.getByRole('button', { name: /Undo/ })
    expect(undoBtn).not.toBeDisabled()
    await user.click(undoBtn)
    expect(overlayBox(container).style.width).toBe(before)
  })

  it('Undo is disabled until a change has been made', () => {
    render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('button', { name: /Undo/ })).toBeDisabled()
  })

  it('Nudge buttons move the box by a small fixed step', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ImageCropModal
        imageUrl="blob:test"
        onCropped={() => {}}
        onCancel={() => {}}
        initialBox={{ x: 0.3, y: 0.3, w: 0.2, h: 0.2 }}
      />,
    )
    const beforeLeft = overlayBox(container).style.left
    await user.click(screen.getByRole('button', { name: 'Nudge crop →' }))
    expect(overlayBox(container).style.left).not.toBe(beforeLeft)
  })

  it('"Full page" resets to the whole image and zoom to 1', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ImageCropModal
        imageUrl="blob:test"
        onCropped={() => {}}
        onCancel={() => {}}
        initialBox={{ x: 0.3, y: 0.3, w: 0.2, h: 0.2 }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Full page' }))
    const box = overlayBox(container)
    expect(box.style.left).toBe('0%')
    expect(box.style.top).toBe('0%')
    expect(box.style.width).toBe('100%')
  })

  it('Cancel calls onCancel without cropping', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={onCancel} />)
    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0])
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('ImageCropModal — source-paper page navigation', () => {
  it('renders no page-nav buttons unless handlers are supplied (existing flows untouched)', () => {
    render(
      <ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} pageNumber={6} questionNumber={23} />,
    )
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
  })

  it('renders ‹ › page-nav buttons and fires the handlers when supplied', async () => {
    const user = userEvent.setup()
    const onPrevPage = vi.fn()
    const onNextPage = vi.fn()
    render(
      <ImageCropModal
        imageUrl="blob:test"
        onCropped={() => {}}
        onCancel={() => {}}
        pageNumber={3}
        onPrevPage={onPrevPage}
        onNextPage={onNextPage}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Previous page' }))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(onPrevPage).toHaveBeenCalledTimes(1)
    expect(onNextPage).toHaveBeenCalledTimes(1)
  })

  it('can render only the available direction (first page has no ‹)', () => {
    render(
      <ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} pageNumber={1} onNextPage={() => {}} />,
    )
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument()
  })
})

describe('ImageCropModal — drawing and resizing with a finger', () => {
  function open() {
    const view = render(
      <ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} initialBox={{ x: 0.1, y: 0.6, w: 0.3, h: 0.25 }} />,
    )
    const img = screen.getByAltText('Crop source')
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 })
    return { ...view, img }
  }

  it.each(['mouse', 'touch'])('one %s pointer dragged over the picture draws a new box', (pointerType) => {
    const { container, img } = open()
    fireEvent.pointerDown(img, { pointerType, pointerId: 7, clientX: 200, clientY: 80 })
    fireEvent.pointerMove(img, { pointerType, pointerId: 7, clientX: 360, clientY: 240 })
    fireEvent.pointerUp(img, { pointerType, pointerId: 7, clientX: 360, clientY: 240 })
    const box = overlayBox(container)
    // One finger used to be swallowed by the pinch tracking and drew nothing.
    expect(box.style.left).toBe('50%')
    expect(box.style.top).toBe('10%')
    expect(box.style.width).toBe('40%')
    expect(box.style.height).toBe('20%')
  })

  it('a second finger turns the gesture into a pinch and stops the drawing', () => {
    const { container, img } = open()
    fireEvent.pointerDown(img, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 80 })
    fireEvent.pointerMove(img, { pointerType: 'touch', pointerId: 1, clientX: 240, clientY: 160 })
    const drawn = { width: overlayBox(container).style.width, height: overlayBox(container).style.height }
    expect(drawn.width).toBeTruthy()
    fireEvent.pointerDown(img, { pointerType: 'touch', pointerId: 2, clientX: 300, clientY: 300 })
    fireEvent.pointerMove(img, { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 600 })
    const box = overlayBox(container)
    expect(box.style.width).toBe(drawn.width)
    expect(box.style.height).toBe(drawn.height)
  })

  it('puts the corner handles on top of the edge handles', () => {
    // On a small box the 32px targets overlap and the later one in the
    // document takes the press; a corner must win or it resizes one side only.
    const { container } = open()
    const order = [...container.querySelectorAll('[data-handle]')].map(h => h.dataset.handle)
    expect(order.slice(0, 4).sort()).toEqual(['e', 'n', 's', 'w'])
    expect(order.slice(4).sort()).toEqual(['ne', 'nw', 'se', 'sw'])
  })
})

describe('ImageCropModal — two fingers move the zoomed picture', () => {
  it('scrolls the picture even when both fingers are on the crop box', () => {
    const { container } = render(<ImageCropModal imageUrl="blob:test" onCropped={() => {}} onCancel={() => {}} />)
    const box = overlayBox(container)
    const scroller = container.querySelector('.touch-none')
    scroller.scrollTop = 100
    const before = box.style.top
    const touch = (id, x, y) => ({ pointerId: id, pointerType: 'touch', clientX: x, clientY: y })
    fireEvent.pointerDown(box, touch(1, 100, 200))
    fireEvent.pointerDown(box, touch(2, 200, 200))
    fireEvent.pointerMove(scroller, touch(1, 100, 150))
    fireEvent.pointerMove(scroller, touch(2, 200, 150))
    expect(scroller.scrollTop).toBeGreaterThan(100)
    expect(box.style.top).toBe(before)
  })
})
