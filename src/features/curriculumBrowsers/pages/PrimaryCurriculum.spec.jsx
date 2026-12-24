import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PrimaryCurriculum from './PrimaryCurriculum.jsx'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const open = () => render(<MemoryRouter><PrimaryCurriculum /></MemoryRouter>)
const search = (text) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

describe('PrimaryCurriculum search', () => {
  it('leaves only what matches on the page', () => {
    open()
    expect(screen.getByText(/Primary Education at a Glance/)).toBeInTheDocument()
    search('fractions')
    for (const gone of [/at a Glance/, /Timetable — /, /Cross-Cutting Themes \(18/, /Assessment at Primary/, /Exit Profile/]) {
      expect(screen.queryByText(gone)).toBeNull()
    }
    // The grade tables that name fractions stay, under their heading.
    expect(screen.getByText('Grade-by-Grade Overviews')).toBeInTheDocument()
    expect(screen.getByText(/Grade 5 · Upper Primary/)).toBeInTheDocument()
  })

  it('finds a theme by its own row', () => {
    open()
    search('anti-corruption')
    expect(screen.getByText('Anti-corruption')).toBeInTheDocument()
    expect(screen.queryByText('Mental health')).toBeNull()
    expect(screen.queryByText('Grade-by-Grade Overviews')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says when nothing is found, and where to look next', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Assessment' }))
    search('fractions')
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found for “fractions” in Assessment')
    fireEvent.click(screen.getByRole('button', { name: 'Look on the whole page' }))
    expect(screen.queryByRole('status')).toBeNull()
    search('qqqq')
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found for “qqqq”')
    for (const link of screen.getAllByRole('link', { name: 'Open the full 2023 syllabus' })) {
      expect(link).toHaveAttribute('href', '/teacher/syllabi')
    }
  })
})
