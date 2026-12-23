import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FlashcardStudyOverlay from './FlashcardStudyOverlay'

describe('FlashcardStudyOverlay', () => {
  it('opens the card whose dot is pressed', () => {
    const onGoTo = vi.fn()
    const onNext = vi.fn()
    const noop = () => {}
    render(
      <FlashcardStudyOverlay
        cards={[1, 2, 3].map((n) => ({ front: `Q${n}`, back: `A${n}`, category: 'Term' }))}
        index={2}
        isFlipped={false}
        masteredCards={new Set()}
        onPrev={noop} onNext={onNext} onGoTo={onGoTo} onFlip={noop} onClose={noop}
        onMarkMastered={noop} onMarkReview={noop}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Card 1' }))
    expect(onGoTo).toHaveBeenCalledWith(0)
    expect(onNext).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Card 3' })).toHaveAttribute('aria-current', 'true')
  })
})
