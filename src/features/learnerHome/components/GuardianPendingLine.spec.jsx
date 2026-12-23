import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

let profile
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: profile }) }))

import GuardianPendingLine from './GuardianPendingLine'

const mount = (p) => { profile = p; return render(<MemoryRouter><GuardianPendingLine /></MemoryRouter>) }
const kid = (guardian, extra = {}) => ({ role: 'learner', isMinor: true, guardian, ...extra })

describe('GuardianPendingLine', () => {
  it.each([
    ['no profile yet', null],
    ['approved', kid({ consentStatus: 'granted' })],
    ['declined', kid({ consentStatus: 'denied' })],
    ['an older account nobody was asked about', kid(null)],
    ['an adult learner', kid(null, { isMinor: false })],
    ['a teacher', { role: 'teacher' }],
  ])('draws nothing: %s', (_name, p) => {
    expect(mount(p).container).toBeEmptyDOMElement()
  })

  it.each([
    ['pending', { consentStatus: 'pending', contact: 'mum@example.com' }, /waiting for your grown-up to say yes/i],
    ['expired', { consentStatus: 'expired', contact: 'mum@example.com' }, /waiting for your grown-up to say yes/i],
    ['skipped at sign-up', { consentStatus: 'pending', contact: '' }, /ask your grown-up to say yes/i],
  ])('%s: one link to Settings > Guardian', (_name, guardian, words) => {
    mount(kid(guardian))
    expect(screen.getByRole('link', { name: words })).toHaveAttribute('href', '/settings/guardian')
  })
})
