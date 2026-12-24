/** Home's subject tiles: which term a tap opens. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

import { MySubjectsSection } from './HomeSections'

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="at">{pathname + search}</p>
}

const tapped = (subject) => {
  render(
    <MemoryRouter>
      <MySubjectsSection subjects={[{ id: 'mathematics', label: 'Mathematics', total: 23, done: 0, percent: null, ...subject }]} activeTerm={1} openTerm={1} />
      <Where />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: /Mathematics/ }))
  return screen.getByTestId('at').textContent
}

describe('MySubjectsSection', () => {
  it('opens the term the tile counts', () => {
    expect(tapped({ state: 'not-started' })).toBe('/subjects/mathematics?term=1')
  })

  it('names no term when the notes are in another one, so the page can open that', () => {
    expect(tapped({ state: 'notes-elsewhere', notesElsewhereTerms: [2] })).toBe('/subjects/mathematics')
  })
})
