import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rounds: 0 }))

vi.mock('../firebase/config', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: () => ({}), collection: () => ({}), query: () => ({}), where: () => ({}),
  setDoc: vi.fn(async () => {}),
  Timestamp: { now: () => ({}) },
  getDoc: async () => ({ exists: () => false }),
  getDocs: async () => ({
    docs: Array.from({ length: h.rounds }, () => ({ data: () => ({ subject: 'english', gameId: 'g' }) })),
  }),
}))

import { evaluateAndAwardGameBadges } from './gameBadgesService'

const finishRound = async (rounds) => {
  // The round just finished is saved before badges are worked out.
  h.rounds = rounds
  const { newlyEarned } = await evaluateAndAwardGameBadges({ game: { id: 'g', subject: 'english' }, score: 10, correct: 1, wrong: 5, accuracy: 10, bestStreak: 1 })
  return newlyEarned.map((b) => b.description || b.desc || b.title || b.name).join('|')
}

describe('the 10 rounds badge', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })

  it('is not given after 9 rounds', async () => {
    expect(await finishRound(9)).not.toMatch(/10 game rounds/)
  })

  it('is given after 10', async () => {
    expect(await finishRound(10)).toMatch(/10 game rounds/)
  })
})
