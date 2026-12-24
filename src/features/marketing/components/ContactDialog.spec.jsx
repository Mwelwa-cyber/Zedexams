import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const addDoc = vi.hoisted(() => vi.fn())
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({ addDoc, collection: () => ({}), serverTimestamp: () => 'now' }))

import ContactDialog from './ContactDialog'

const SENDER = { name: 'Bwalya Chanda', email: 'bwalya@school.zm', role: 'teacher' }

describe('ContactDialog', () => {
  beforeEach(() => { addDoc.mockReset(); addDoc.mockResolvedValue({ id: 'm1' }) })

  it('asks a visitor for their details, starting on parent, as before', () => {
    render(<ContactDialog open onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Talk to us' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your name')).toHaveValue('')
    expect(screen.getByLabelText("I'm a…")).toHaveValue('parent')
  })

  it('does not ask a signed-in teacher for what we know, and sends it', async () => {
    render(<ContactDialog open onClose={vi.fn()} sender={SENDER} title="Report a problem" source="teacher-help-bug" />)
    expect(screen.getByRole('heading', { name: 'Report a problem' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Your name')).toBeNull()
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(screen.queryByLabelText("I'm a…")).toBeNull()
    expect(screen.getByText(/We will write to bwalya@school.zm/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'My register will not save' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1))
    expect(addDoc.mock.calls[0][1]).toMatchObject({
      name: SENDER.name, email: SENDER.email, role: 'teacher', message: 'My register will not save',
    })
  })

  it('still asks when the account has no email', () => {
    render(<ContactDialog open onClose={vi.fn()} sender={{ name: 'Bwalya', email: '', role: 'teacher' }} />)
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText("I'm a…")).toHaveValue('teacher')
    expect(screen.getByLabelText('Your name')).toHaveValue('Bwalya')
  })

  it('stops the page behind from scrolling, and lets it go', () => {
    const { unmount } = render(<ContactDialog open onClose={vi.fn()} />)
    expect(document.documentElement.style.overflow).toBe('hidden')
    unmount()
    expect(document.documentElement.style.overflow).toBe('')
  })
})
