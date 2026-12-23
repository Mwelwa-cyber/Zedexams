import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: { role: 'teacher' } }),
}))
// Offline, a Firestore write never settles until the connection is back.
vi.mock('firebase/firestore', () => ({
  addDoc: () => new Promise(() => {}),
  collection: () => ({}),
  serverTimestamp: () => null,
}))

import FeedbackDialog from './FeedbackDialog'

describe('FeedbackDialog on a dead connection', () => {
  it('can be closed while sending, and says the message will send later', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const onClose = vi.fn()
    render(<FeedbackDialog open onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'More papers' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/It will send when you are back online/)).toBeInTheDocument()
    online.mockRestore()
  })
})
