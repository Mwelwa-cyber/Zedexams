import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import SavedCopyNote, { SAVED_NOTE_DELAY_MS } from './SavedCopyNote'

afterEach(() => { vi.useRealTimers() })

describe('SavedCopyNote', () => {
  it('says nothing while the page is fresh', () => {
    const { container } = render(<SavedCopyNote state={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('waits a moment before saying the latest is loading', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<SavedCopyNote state="updating" />)
    expect(container).toBeEmptyDOMElement()
    act(() => { vi.advanceTimersByTime(SAVED_NOTE_DELAY_MS) })
    expect(screen.getByRole('note')).toHaveTextContent('Showing your saved copy while the latest loads.')
    rerender(<SavedCopyNote state={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says at once that the saved copy stays when the latest could not be fetched', () => {
    render(<SavedCopyNote state="kept" />)
    expect(screen.getByRole('note')).toHaveTextContent('It updates when your connection is back.')
  })
})
