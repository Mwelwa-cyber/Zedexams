import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BottomSheet from './BottomSheet'

/**
 * A minimal harness mirroring how the dashboard uses the sheet: an opener
 * button captures focus, and the sheet's onClose is an inline callback (new
 * identity every render). A counter button inside the sheet forces the parent
 * to rerender WHILE the sheet stays open — the exact situation that regressed
 * focus restoration ("Next recommendation" / "View all").
 */
function Harness() {
  const [open, setOpen] = useState(false)
  const [n, setN] = useState(0)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open sheet</button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Sheet">
        <button type="button" onClick={() => setN((v) => v + 1)}>Bump {n}</button>
      </BottomSheet>
    </>
  )
}

describe('BottomSheet', () => {
  it('does not capture a press that starts on the close button', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    const close = screen.getByRole('button', { name: 'Close' })
    const strip = close.closest('.tdv2m-sheet-grip')
    strip.setPointerCapture = vi.fn()
    fireEvent.pointerDown(close, { pointerId: 1 })
    expect(strip.setPointerCapture).not.toHaveBeenCalled()
    fireEvent.pointerDown(strip, { pointerId: 1 })
    expect(strip.setPointerCapture).toHaveBeenCalled()
  })

  it('keeps focus inside the sheet across in-sheet rerenders, then restores the opener on close', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const opener = screen.getByRole('button', { name: 'Open sheet' })
    opener.focus()
    await user.click(opener)

    const bump = screen.getByRole('button', { name: /Bump/ })

    // Rerender the sheet WITHOUT closing it (the "Next recommendation" /
    // "View all" case, which changes the inline onClose identity). Regression
    // guard: the old effect keyed on `onClose` re-ran on every such rerender,
    // and its setup re-stole focus to the sheet's own close button (and its
    // cleanup transiently yanked focus back to the opener). Focus must simply
    // stay on the control the user just activated.
    await user.click(bump)
    expect(bump).toHaveFocus()
    expect(opener).not.toHaveFocus()
    await user.click(bump)
    expect(bump).toHaveFocus()

    // Closing still returns focus to the element that opened the sheet.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Sheet' })).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('locks body scroll while open and releases it on close', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(document.body.style.overflow).toBe('')
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    expect(document.body.style.overflow).toBe('hidden')
    await user.keyboard('{Escape}')
    expect(document.body.style.overflow).toBe('')
  })

  it('Tab goes round inside the sheet, both ways', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open sheet' }))
    const close = screen.getByRole('button', { name: 'Close' })
    const bump = screen.getByRole('button', { name: /Bump/ })
    expect(close).toHaveFocus()
    await user.tab()
    expect(bump).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()
    await user.tab({ shift: true })
    expect(bump).toHaveFocus()
  })

  it('the learner look is drawn on the body, with its own classes and the same ways to close', () => {
    const onClose = vi.fn()
    const { container } = render(
      <BottomSheet look="learner" open onClose={onClose} title="Unlock this paper"><p>body</p></BottomSheet>,
    )
    expect(container).toBeEmptyDOMElement()
    const dialog = screen.getByRole('dialog', { name: 'Unlock this paper' })
    expect(dialog).toHaveClass('lhx-popup')
    expect(dialog.closest('.lhx')).toBeInTheDocument()
    expect(document.querySelector('[class*="tdv2m-"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(document.querySelector('.lhx-popup-backdrop'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  // The sheet has to be there until the click lands on it. Gone at the press,
  // the browser gives the click to whatever is behind: an exam answer.
  it('a tap outside is the sheet\'s own: it stays through the press and closes on the click', () => {
    const onClose = vi.fn()
    render(<BottomSheet look="learner" open onClose={onClose} title="Leave the exam"><p>body</p></BottomSheet>)
    const outside = document.querySelector('.lhx-popup-backdrop')
    fireEvent.pointerDown(outside)
    fireEvent.pointerUp(outside)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(outside)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('while busy nothing closes it', () => {
    const onClose = vi.fn()
    render(<BottomSheet look="learner" busy open onClose={onClose} title="Paying"><p>body</p></BottomSheet>)
    const close = screen.getByRole('button', { name: 'Close' })
    expect(close).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(close)
    fireEvent.click(document.querySelector('.lhx-popup-backdrop'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
