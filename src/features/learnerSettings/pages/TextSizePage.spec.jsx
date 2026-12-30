/**
 * Settings > Text size. The rules are node-tested in
 * shared/utils/learnerTextSize.test.js; what needs a DOM is that a pick is
 * shown, reaches <html> at once and is remembered. Which pages it is on:
 * app/LearnerTextSize.spec.jsx.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import TextSizePage from './TextSizePage'
import { useLearnerTextOnPage } from '../../../shared/hooks/useLearnerText'

const onPage = () => document.documentElement.getAttribute('data-learner-text')
// What app/LearnerTextSize.jsx does on a learner page.
function OnPage() { useLearnerTextOnPage(true); return null }

function mount() {
  return render(
    <MemoryRouter initialEntries={['/settings/text-size']}>
      <OnPage /><TextSizePage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-learner-text')
})

describe('TextSizePage', () => {
  it('offers Normal, Large and Largest, with Normal picked and nothing on the page', () => {
    mount()
    expect(screen.getAllByRole('radio').map((o) => o.querySelector('.lhx-tsize-name').textContent))
      .toEqual(['Normal', 'Large', 'Largest'])
    expect(screen.getByRole('radio', { name: 'Normal' })).toHaveAttribute('aria-checked', 'true')
    expect(onPage()).toBeNull()
  })

  it('changes the page at once, remembers the pick, and goes back to Normal', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: 'Largest' }))
    expect(onPage()).toBe('largest')
    expect(screen.getByRole('status')).toHaveTextContent('Largest is on.')
    unmount()
    document.documentElement.removeAttribute('data-learner-text')
    mount()
    expect(onPage()).toBe('largest')
    fireEvent.click(screen.getByRole('radio', { name: 'Normal' }))
    expect(onPage()).toBeNull()
  })
})
