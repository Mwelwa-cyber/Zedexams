/**
 * The contact form asks a signed-in learner for the message and nothing they
 * have already told us; on the public pages it asks who is writing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const addDoc = vi.fn(() => Promise.resolve({ id: 'm1' }))
vi.mock('firebase/firestore', () => ({
  addDoc: (...a) => addDoc(...a), collection: () => 'contactMessages', serverTimestamp: () => 'now',
}))
vi.mock('../../../firebase/config', () => ({ db: {} }))

import ContactDialog from './ContactDialog'

const learner = { name: 'Chanda Mwale', email: 'chanda@example.com', role: 'learner' }
const mount = (props = {}) => render(<ContactDialog open onClose={vi.fn()} {...props} />)

beforeEach(() => addDoc.mockClear())
afterEach(() => { document.documentElement.style.overflow = '' })

describe('ContactDialog', () => {
  it('asks a learner we know for the message only, and sends who they are', async () => {
    mount({ sender: learner, title: 'What went wrong?', source: 'settings-report' })
    expect(screen.getByRole('dialog', { name: 'What went wrong?' })).toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.queryByLabelText(/Phone/)).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText(/We will write to chanda@example.com/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'The quiz froze' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText('Message sent')
    expect(addDoc).toHaveBeenCalledWith('contactMessages', expect.objectContaining({
      name: 'Chanda Mwale', email: 'chanda@example.com', role: 'learner', message: 'The quiz froze', source: 'settings-report',
    }))
  })

  it('asks a learner with no email on the account for one, and for nothing else about them', () => {
    mount({ sender: { ...learner, email: '' } })
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.queryByLabelText('Your name')).toBeNull()
    expect(screen.queryByLabelText(/Phone/)).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('still asks a visitor who they are', () => {
    mount()
    expect(screen.getByLabelText('Your name')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText(/Phone/)).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toBeInTheDocument()
  })

  it('says out loud what is missing, and closes on Escape', async () => {
    const onClose = vi.fn()
    mount({ sender: learner, onClose })
    await waitFor(() => expect(screen.getByLabelText('Message')).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Please write a short message.')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

const SENDER = { name: 'Bwalya Chanda', email: 'bwalya@school.zm', role: 'teacher' }

describe('ContactDialog for a teacher', () => {
  it('asks a visitor for their details, and does not guess who they are', async () => {
    render(<ContactDialog open onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Talk to us' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your name')).toHaveValue('')
    expect(screen.getByLabelText("I'm a…")).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Choose one' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Mary' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'mary@example.com' } })
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText('Message sent')
    expect(addDoc.mock.calls[0][1]).not.toHaveProperty('role')
  })

  it('takes a visitor to the box that needs fixing and says so beside it', () => {
    render(<ContactDialog open onClose={vi.fn()} />)
    const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    const name = screen.getByLabelText('Your name')
    const email = screen.getByLabelText('Email')

    send()
    expect(name).toHaveFocus()
    expect(name).toHaveAccessibleDescription('Please enter your name.')

    fireEvent.change(name, { target: { value: 'Mary' } })
    fireEvent.change(email, { target: { value: 'mary@' } })
    send()
    expect(email).toHaveFocus()
    expect(email).toHaveAccessibleDescription('Please enter a valid email address.')
    expect(name).not.toHaveAttribute('aria-invalid')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(addDoc).not.toHaveBeenCalled()
  })

  it('lets the phone fill in name, email and number', () => {
    render(<ContactDialog open onClose={vi.fn()} />)
    expect(screen.getByLabelText('Your name')).toHaveAttribute('autocomplete', 'name')
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email')
    expect(screen.getByLabelText(/Phone/)).toHaveAttribute('autocomplete', 'tel')
  })

  it('shows Childline 116 on a child safety report, before and after sending', async () => {
    render(<ContactDialog open onClose={vi.fn()} sender={SENDER} source="child-safety" />)
    expect(screen.getByRole('link', { name: '116' })).toHaveAttribute('href', 'tel:116')
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'I am worried about a child' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText('Message sent')
    expect(addDoc.mock.calls[0][1].source).toBe('child-safety')
    expect(screen.getByRole('link', { name: '116' })).toHaveAttribute('href', 'tel:116')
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
