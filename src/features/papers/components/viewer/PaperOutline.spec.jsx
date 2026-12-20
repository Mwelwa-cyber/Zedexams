import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PaperOutline from './PaperOutline.jsx'

// The operator's pick (2026-12-20): papers and quizzes show the shape of what
// is coming while they load, not a box with only "Loading paper…" in it.
describe('PaperOutline', () => {
  it('draws a page outline and keeps the words for screen readers', () => {
    const { container } = render(<PaperOutline />)
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Loading paper…')).toHaveClass('sr-only')
    // Outline blocks, all decorative.
    expect(container.querySelectorAll('.zx-sk').length).toBeGreaterThan(8)
    expect(container.querySelector('[aria-hidden="true"] .zx-sk')).toBeInTheDocument()
  })

  it('keeps the box the height its caller reserved, so nothing jumps', () => {
    render(<PaperOutline height="60vh" />)
    expect(screen.getByTestId('paper-outline').style.minHeight).toBe('60vh')
  })

  it('draws rows for a list, with its own label', () => {
    const { container } = render(<PaperOutline kind="list" label="Loading…" />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(container.querySelectorAll('.zx-sk').length).toBe(15)
  })
})
