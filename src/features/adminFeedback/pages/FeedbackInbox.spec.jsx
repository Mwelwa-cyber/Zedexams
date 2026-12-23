import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const listeners = []
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../feedback', () => ({
  FEEDBACK_TYPES: [{ value: 'feature', label: '💡 Idea' }],
  FEEDBACK_STATUSES: ['new', 'planned', 'done', 'declined'],
  STUDIO_FEEDBACK_TYPE: { value: 'studio', label: '⭐ Studio rating' },
}))
vi.mock('../../studioFeedback', () => ({ STUDIO_FEEDBACK_RATING_LABELS: [], studioToolLabel: () => '' }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: () => ({}), orderBy: () => null, limit: () => null,
  doc: () => ({}), updateDoc: vi.fn(), serverTimestamp: () => null,
  onSnapshot: (_q, _options, next, fail) => { listeners.push({ next, fail }); return () => {} },
}))

import { act } from 'react'
import FeedbackInbox from './FeedbackInbox'

describe('FeedbackInbox', () => {
  it('says a failed load failed, and tries again with a new listener', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<FeedbackInbox />)
    act(() => listeners[0].fail(new Error('permission-denied')))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load suggestions')
    expect(screen.queryByText(/No suggestions have come in yet/)).not.toBeInTheDocument()
    expect(screen.queryByText('0 new')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(listeners).toHaveLength(2)
    act(() => listeners[1].next({ docs: [] }))
    expect(screen.getByText(/No suggestions have come in yet/)).toBeInTheDocument()
  })

  it('does not call the empty copy an offline device holds an empty inbox', () => {
    listeners.length = 0
    render(<FeedbackInbox />)
    act(() => listeners[0].next({ docs: [], metadata: { fromCache: true } }))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load suggestions')
    act(() => listeners[0].next({ docs: [], metadata: { fromCache: false } }))
    expect(screen.getByText(/No suggestions have come in yet/)).toBeInTheDocument()
  })
})
