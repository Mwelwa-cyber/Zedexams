import { describe, it, expect, vi } from 'vitest'

vi.mock('../../../firebase/config', () => ({ auth: {}, db: {}, default: {} }))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn(), serverTimestamp: vi.fn(),
}))

import { googleOnForLearners } from './speechSwitch'

describe('googleOnForLearners', () => {
  it('is on when nothing has been saved, matching the site before the switch', () => {
    expect(googleOnForLearners(null)).toBe(true)
    expect(googleOnForLearners({})).toBe(true)
  })
  it('is off only when an admin saved false', () => {
    expect(googleOnForLearners({ googleForLearners: false })).toBe(false)
    expect(googleOnForLearners({ googleForLearners: true })).toBe(true)
  })
})
