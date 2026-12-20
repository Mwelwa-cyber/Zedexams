/**
 * Settings > Menu colour (Z-Study). The rules are node-tested in
 * shared/utils/learnerMenuColour.test.js; what needs a DOM is that Light navy
 * is picked at first, a pick is shown and remembered on the device, and the
 * learner shell's root gets the class the stylesheet colours the menu by.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import MenuColourPage from './MenuColourPage'
import useLearnerMenuColour from '../../../shared/hooks/useLearnerMenuColour.js'
import { menuColourClass } from '../../../shared/utils/learnerMenuColour.js'

function Shell({ children }) {
  // The learner shell's root class, so it can be checked here.
  const [colour] = useLearnerMenuColour()
  return <div data-testid="root" className={['lhx', menuColourClass(colour)].filter(Boolean).join(' ')}>{children}</div>
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/settings/menu-colour']}>
      <Shell><MenuColourPage /></Shell>
    </MemoryRouter>,
  )
}

beforeEach(() => { window.localStorage.clear() })

describe('MenuColourPage', () => {
  it('offers Light navy, Soft orange and White, with Light navy picked at first', () => {
    mount()
    expect(screen.getAllByRole('radio').map((o) => o.textContent.replace('✓', ''))).toEqual([
      'Light navyPale blue-grey, navy words',
      'Soft orangeLight peach, brown words',
      'WhiteThe plain menu',
    ])
    expect(screen.getByRole('radio', { name: /Light navy/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('root').className).toBe('lhx zs-menu-navy')
  })

  it('colours the menu at once and remembers the pick', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: /Soft orange/ }))
    expect(screen.getByRole('radio', { name: /Soft orange/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('root').className).toBe('lhx zs-menu-orange')
    expect(screen.getByRole('status')).toHaveTextContent('Soft orange is on.')
    unmount()
    mount()
    expect(screen.getByRole('radio', { name: /Soft orange/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('White keeps the plain menu', () => {
    mount()
    fireEvent.click(screen.getByRole('radio', { name: /White/ }))
    expect(screen.getByTestId('root').className).toBe('lhx')
  })
})
