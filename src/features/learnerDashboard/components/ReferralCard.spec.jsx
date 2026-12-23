import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: mockProfile }) }))

import ReferralCard from './ReferralCard'

const shareText = () => decodeURIComponent(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href'))

describe('ReferralCard names the plan the reader knows', () => {
  for (const [role, plan, other] of [['learner', 'Premium', /\bPro\b/], ['student', 'Premium', /\bPro\b/], ['teacher', 'Pro', /Premium/]]) {
    it(`${role}: ${plan}`, () => {
      mockProfile = { role, referralCode: 'ABCD2345', displayName: 'Mara' }
      const { container } = render(<ReferralCard />)
      expect(container.textContent).toContain(`goes ${plan}`)
      expect(container.textContent).toContain(`first ${plan} purchase`)
      expect(shareText()).toContain(`When you go ${plan}`)
      expect(container.textContent + shareText()).not.toMatch(other)
    })
  }
})
