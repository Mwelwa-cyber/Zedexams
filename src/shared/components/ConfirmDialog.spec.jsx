import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ConfirmDialog from './ConfirmDialog.jsx'

const baseProps = {
  open: true,
  title: 'Delete quiz?',
  message: 'This cannot be undone.',
  confirmLabel: 'Delete',
  cancelLabel: 'Keep',
}

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    render(<ConfirmDialog open={false} title="Delete quiz?" />)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('renders an alertdialog with title, message and both actions when open', () => {
    render(<ConfirmDialog {...baseProps} onConfirm={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByText('Delete quiz?')).toBeInTheDocument()
    expect(screen.getByText('This cannot be undone.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep' })).toBeInTheDocument()
  })

  it('calls onConfirm / onCancel from the respective buttons', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<ConfirmDialog {...baseProps} onConfirm={onConfirm} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('cancels on Escape', () => {
    const onCancel = vi.fn()
    render(<ConfirmDialog {...baseProps} onConfirm={() => {}} onCancel={onCancel} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('cancels on a backdrop click', () => {
    const onCancel = vi.fn()
    const { container } = render(
      <ConfirmDialog {...baseProps} onConfirm={() => {}} onCancel={onCancel} />,
    )
    // The outermost fixed container is the backdrop click target.
    fireEvent.mouseDown(container.firstChild)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('ignores Escape and backdrop while loading', () => {
    const onCancel = vi.fn()
    const { container } = render(
      <ConfirmDialog {...baseProps} loading onConfirm={() => {}} onCancel={onCancel} />,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(container.firstChild)
    expect(onCancel).not.toHaveBeenCalled()
    // Cancel button is disabled while the action is in flight.
    expect(screen.getByRole('button', { name: 'Keep' })).toBeDisabled()
  })

  // Children press the bright button. In a "Leave?" question that must be the
  // one that keeps them in.
  it('emphasis="cancel": staying is the main button, first, and has the focus', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmDialog
        {...baseProps} emphasis="cancel" title="Leave this quiz?"
        confirmLabel="Leave" cancelLabel="Keep going" onConfirm={onConfirm} onCancel={onCancel}
      />,
    )
    const [first, second] = screen.getAllByRole('button')
    expect(first).toHaveTextContent('Keep going')
    await waitFor(() => expect(first).toHaveFocus())
    expect(first.className).toContain('theme-accent-fill')
    expect(first.style.background).toContain('--lhx-action')
    expect(second).toHaveTextContent('Leave')
    expect(second.className).toContain('bg-transparent')
    expect(second.className).not.toMatch(/theme-accent-fill|--danger/)
    // Phone: staying on top, not the reversed column.
    expect(first.parentElement.className).not.toContain('flex-col-reverse')
    fireEvent.click(second)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(first)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('without it, the confirm button keeps its own style (teacher and admin screens)', () => {
    render(<ConfirmDialog {...baseProps} onConfirm={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('--danger')
    expect(screen.getByRole('button', { name: 'Keep' }).getAttribute('style')).toBeNull()
  })
})
