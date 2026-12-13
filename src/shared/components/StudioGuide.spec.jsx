import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import StudioGuide from './StudioGuide.jsx'

const STEPS = [
  { title: 'Set up the lesson', text: 'Pick your class and subject.' },
  { title: 'Choose the topic', text: 'Pick a topic and subtopic.' },
]

function renderGuide(props = {}) {
  const onClose = vi.fn()
  const utils = render(
    <StudioGuide open onClose={onClose} title="How it works" steps={STEPS} {...props} />,
  )
  return { onClose, ...utils }
}

describe('StudioGuide', () => {
  it('renders nothing while closed', () => {
    render(<StudioGuide open={false} onClose={() => {}} steps={STEPS} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('is a modal dialog listing the steps in order', () => {
    renderGuide()
    const dialog = screen.getByRole('dialog', { name: 'How it works' })
    // aria-modal is what lets the Android back button find and close it.
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Set up the lesson')
    expect(items[1]).toHaveTextContent('Choose the topic')
  })

  it('closes on Escape, on the close button, on the scrim and on "Got it"', () => {
    const { onClose } = renderGuide()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close guide' }))
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('moves focus into the panel when it opens', () => {
    renderGuide()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })

  it('runs the primary and secondary actions and shows their notes', () => {
    const tryIt = vi.fn()
    const sample = vi.fn()
    renderGuide({
      primary: { label: 'Try an example', note: 'Fills the form.', onClick: tryIt },
      secondary: { label: 'See a sample', note: 'Costs nothing.', onClick: sample },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }))
    fireEvent.click(screen.getByRole('button', { name: 'See a sample' }))
    expect(tryIt).toHaveBeenCalledTimes(1)
    expect(sample).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Fills the form.')).toBeInTheDocument()
    expect(screen.getByText('Costs nothing.')).toBeInTheDocument()
  })

  it('a busy primary action is disabled and says what it is doing', () => {
    const tryIt = vi.fn()
    renderGuide({
      primary: { label: 'Try an example', busyLabel: 'Finding an example…', busy: true, onClick: tryIt },
    })
    const button = screen.getByRole('button', { name: 'Finding an example…' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(tryIt).not.toHaveBeenCalled()
  })

  it('announces why the primary action could not finish', () => {
    renderGuide({
      primary: { label: 'Try an example', onClick: () => {} },
      error: 'We could not load an example just now.',
    })
    expect(screen.getByRole('alert')).toHaveTextContent('We could not load an example just now.')
  })

  it('offers no action buttons when the studio passes none', () => {
    renderGuide()
    // Close, the scrim and "Got it" only.
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })
})
