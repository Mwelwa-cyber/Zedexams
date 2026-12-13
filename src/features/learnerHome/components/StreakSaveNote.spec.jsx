import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import StreakSaveNote from './StreakSaveNote'

describe('StreakSaveNote', () => {
  it('says the streak can still be kept on the forgivable day', () => {
    render(<StreakSaveNote streak={5} atRisk />)
    expect(screen.getByRole('note')).toHaveTextContent(
      'You missed yesterday. Finish one thing today and your 5-day streak carries on.',
    )
  })

  it('renders nothing on an ordinary day or with no streak', () => {
    const { container, rerender } = render(<StreakSaveNote streak={5} atRisk={false} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<StreakSaveNote streak={0} atRisk />)
    expect(container).toBeEmptyDOMElement()
  })
})
