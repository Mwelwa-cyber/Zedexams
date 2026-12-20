/**
 * Settings > Background (Z-Study). The rules are node-tested in
 * shared/utils/learnerBackground.test.js; what needs a DOM is that a pick is
 * shown as picked, remembered on the device, and drawn by the learner shell on
 * every page: full on Home and this screen, soft on a quiz or a paper.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import BackgroundPage from './BackgroundPage'
import useLearnerBackground from '../../../shared/hooks/useLearnerBackground.js'
import { backgroundClass } from '../../../shared/utils/learnerBackground.js'

function Shell({ path, children }) {
  // The learner shell's two lines, so the class it draws can be checked here.
  const [choice] = useLearnerBackground()
  const bg = backgroundClass(path, choice)
  return <div data-testid="root" className={bg ? `lhx ${bg}` : 'lhx'}>{children}</div>
}

function mount(path = '/settings/background') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Shell path={path}><BackgroundPage /></Shell>
    </MemoryRouter>,
  )
}

beforeEach(() => { window.localStorage.clear() })

describe('BackgroundPage', () => {
  it('offers four backgrounds with Plain picked at first', () => {
    mount()
    const options = screen.getAllByRole('radio')
    expect(options.map((o) => o.textContent.replace('✓', ''))).toEqual([
      'PlainClean, no pictures',
      'School doodlesBooks, pencils, stars',
      'MathsNumbers, shapes, rulers',
      'ZambiaBaobab, Victoria Falls, fish eagle',
    ])
    expect(screen.getByRole('radio', { name: /Plain/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('root').className).toBe('lhx')
  })

  it('draws the picked background behind this screen at once, and remembers it', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: /Zambia/ }))
    expect(screen.getByRole('radio', { name: /Zambia/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('root').className).toBe('lhx zs-bg zs-bg-zambia')
    expect(screen.getByRole('status')).toHaveTextContent('Zambia is on. You can see it behind this page.')
    unmount()
    mount()
    expect(screen.getByRole('radio', { name: /Zambia/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('shows the picked background softer on quizzes and papers', () => {
    window.localStorage.setItem('zs:bg', 'maths')
    const { unmount } = mount('/quiz/q1')
    expect(screen.getByTestId('root').className).toBe('lhx zs-bg zs-bg-maths zs-bg-soft')
    unmount()
    mount('/dashboard')
    expect(screen.getByTestId('root').className).toBe('lhx zs-bg zs-bg-maths')
  })
})
