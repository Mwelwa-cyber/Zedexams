/**
 * The Android back button against the REAL shared dialogs.
 *
 * backHandlerCore closes an open dialog by sending it an Escape, on the
 * strength of "every sheet here already closes on Escape". The node test
 * (scripts/test-back-handler-core.mjs) proves the ordering with fakes; this
 * proves the premise, with the components a learner actually meets — a
 * dialog that stops listening for Escape, or drops `aria-modal`, fails here.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

import BottomSheet from './BottomSheet'
import ConfirmDialog from './ConfirmDialog'
import ResponsiveModal from './ResponsiveModal'
import ActionMenu from './ActionMenu'
import useBackHandler from '../hooks/useBackHandler'
import { handleBackPress, __resetBackHandlers } from '../utils/backHandlerCore'

beforeEach(() => { __resetBackHandlers() })

function press() {
  let taken
  act(() => { taken = handleBackPress() })
  return taken
}

describe('Android back closes an open dialog', () => {
  it('BottomSheet', () => {
    const onClose = vi.fn()
    render(<BottomSheet open onClose={onClose} title="Tools"><p>body</p></BottomSheet>)
    expect(press()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ConfirmDialog — back is Cancel, never Confirm', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<ConfirmDialog open title="Delete?" onCancel={onCancel} onConfirm={onConfirm} />)
    expect(press()).toBe(true)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('ResponsiveModal', () => {
    const onClose = vi.fn()
    render(<ResponsiveModal onClose={onClose}><p>Upgrade</p></ResponsiveModal>)
    expect(press()).toBe(true)
    expect(onClose).toHaveBeenCalledWith('esc')
  })

  it('a closed dialog takes nothing', () => {
    render(<BottomSheet open={false} onClose={() => {}} title="Tools" />)
    render(<ConfirmDialog open={false} title="x" />)
    expect(press()).toBe(false)
  })

  it('a non-modal dialog (cookie banner, nudge) is not something to close', () => {
    render(<div role="dialog" aria-label="Cookie consent">We use cookies</div>)
    expect(press()).toBe(false)
  })
})

describe('Android back closes an open pop-up menu', () => {
  it('ActionMenu — closes the menu, and the page is not asked', () => {
    const page = vi.fn()
    function Page() {
      useBackHandler(true, page)
      return <ActionMenu label="More" items={[{ label: 'Rename', onSelect: () => {} }]} />
    }
    render(<Page />)
    const trigger = screen.getByRole('button', { expanded: false })
    fireEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    expect(press()).toBe(true)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(page).not.toHaveBeenCalled()

    // Closed now, so the next press belongs to the page.
    expect(press()).toBe(true)
    expect(page).toHaveBeenCalledTimes(1)
  })

  it('an open accordion (aria-expanded with no aria-haspopup) is not a menu', () => {
    render(<button type="button" aria-expanded="true">Chapter 1</button>)
    expect(press()).toBe(false)
  })
})

describe('useBackHandler', () => {
  function Page({ active, onBack, overlay }) {
    useBackHandler(active, onBack, { overlay })
    return <p>page</p>
  }

  it('takes the press only while active, and lets go on unmount', () => {
    const onBack = vi.fn()
    const { rerender, unmount } = render(<Page active={false} onBack={onBack} />)
    expect(press()).toBe(false)
    rerender(<Page active onBack={onBack} />)
    expect(press()).toBe(true)
    expect(onBack).toHaveBeenCalledTimes(1)
    unmount()
    expect(press()).toBe(false)
  })

  it('an open dialog is closed before the page is asked', () => {
    const onBack = vi.fn()
    const onCancel = vi.fn()
    render(<><Page active onBack={onBack} /><ConfirmDialog open title="Sure?" onCancel={onCancel} /></>)
    expect(press()).toBe(true)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('always calls the latest handler without re-registering', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = render(<Page active onBack={first} />)
    rerender(<Page active onBack={second} />)
    press()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('a handler returning false passes the press on', () => {
    render(<Page active onBack={() => false} />)
    expect(press()).toBe(false)
  })
})
