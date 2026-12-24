import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ActionMenu, { shouldOpenUpward } from './ActionMenu'

const phone = { menuHeight: 210, viewportHeight: 844, dockHeight: 74 }

describe('ActionMenu', () => {
  afterEach(() => vi.restoreAllMocks())

  it('opens upward only when the menu would go behind the dock and fits above', () => {
    expect(shouldOpenUpward({ ...phone, triggerTop: 200, triggerBottom: 240 })).toBe(false)
    expect(shouldOpenUpward({ ...phone, triggerTop: 600, triggerBottom: 640 })).toBe(true)
    // No room above either: stay below, where the page can be scrolled.
    expect(shouldOpenUpward({ ...phone, viewportHeight: 400, triggerTop: 240, triggerBottom: 280 })).toBe(false)
  })

  it('draws the menu above a button near the bottom of the screen', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 700, bottom: 740 })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(210)
    const onSelect = vi.fn()
    render(<ActionMenu label="Download" items={[{ label: 'Paper (Word)', onSelect }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(screen.getByRole('menu').className).toContain('bottom-full')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Paper (Word)' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
