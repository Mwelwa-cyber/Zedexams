/**
 * The studio's one view switch.
 *
 * Before it there were three, each naming the views differently: a segmented
 * "Builder / Preview / Key / Spec" row in the builder, a "Builder / Preview /
 * Marking key / Spec table" chip row drawn again by the preview and the spec
 * table, and a floating bottom dock. These pin the single set of names, and
 * that the Bank is one of them.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { StudioTabs, StudioTopStack, STUDIO_TABS } from './StudioTabs.jsx'

vi.mock('./studioIcons', () => ({ default: () => null }))

describe('StudioTabs', () => {
  it('names the five views once, the same everywhere', () => {
    render(<StudioTabs view="builder" onChange={() => {}} />)
    const tabs = within(screen.getByRole('navigation', { name: 'Paper views' })).getAllByRole('button')
    expect(tabs.map(tab => tab.textContent.trim())).toEqual(['Build', 'Preview', 'Marking key', 'Spec table', 'Bank'])
  })

  it('the first tab is "Build" — never "Builder"', () => {
    render(<StudioTabs view="builder" onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Build' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Builder' })).toBeNull()
  })

  it('marks the showing view as the current page, and only that one', () => {
    render(<StudioTabs view="marking-key" onChange={() => {}} />)
    const current = screen.getAllByRole('button').filter(b => b.getAttribute('aria-current') === 'page')
    expect(current.map(b => b.textContent.trim())).toEqual(['Marking key'])
  })

  it('each tab asks for its own view', () => {
    const onChange = vi.fn()
    render(<StudioTabs view="builder" onChange={onChange} />)
    for (const tab of STUDIO_TABS) {
      fireEvent.click(screen.getByRole('button', { name: tab.label }))
    }
    expect(onChange.mock.calls.map(call => call[0])).toEqual(['builder', 'preview', 'marking-key', 'tos', 'bank'])
  })

  it('the Bank is a tab, beside the others', () => {
    const onChange = vi.fn()
    render(<StudioTabs view="builder" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bank' }))
    expect(onChange).toHaveBeenCalledWith('bank')
  })
})

describe('StudioTopStack', () => {
  it('publishes its height on the studio root, for the bar pinned beneath it', () => {
    const { container, unmount } = render(
      <div className="studio-v2">
        <StudioTopStack><div>bars</div></StudioTopStack>
      </div>,
    )
    const root = container.querySelector('.studio-v2')
    // jsdom lays nothing out, so the value is 0px — what matters is that the
    // property is set, and cleared again when the stack goes away.
    expect(root.style.getPropertyValue('--sv-top-stack-h')).toBe('0px')
    unmount()
    expect(root.style.getPropertyValue('--sv-top-stack-h')).toBe('')
  })

  it('renders its children inside the pinned box', () => {
    render(
      <div className="studio-v2">
        <StudioTopStack><button type="button">a bar</button></StudioTopStack>
      </div>,
    )
    expect(screen.getByRole('button', { name: 'a bar' }).closest('.sv-top-stack')).not.toBeNull()
  })
})
