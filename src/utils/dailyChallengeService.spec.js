// getTodaysChallenge — "everyone gets the same challenge today".
//
// The pick is `day number % how many games`, over the games sorted by id, so
// it is the same for everyone only while everyone counts over the same list.
// On the live site on 2026-12-20 there were two: 16 live Grade 7 games, and
// 19 in the bundled seed that stands in when a read fails or runs past the
// 2.5 second timeout. A learner on a slow connection was shown Punctuation
// Pro while everyone else, and their own games page, had Ratio & Percentage.
//
// The fixture below IS that day: the sixteen ids the live collection held,
// and the date. The seed is the real one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ live: [], deleted: new Set(), auth: { currentUser: null }, streak: null }))

vi.mock('../firebase/config', () => ({ auth: h.auth, db: {} }))
vi.mock('./gameTombstones', () => ({ loadDeletedGameIds: async () => h.deleted }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  doc: () => ({}),
  query: () => ({}),
  where: () => ({}),
  setDoc: vi.fn(),
  Timestamp: { now: () => ({}) },
  // No admin override for the day: the rotation answers. `streak` is the
  // signed-in learner's dailyStreaks document.
  getDoc: async () => ({ exists: () => Boolean(h.streak), data: () => h.streak }),
  // `live: null` is the slow connection — the read that ran out of time.
  getDocs: async () => {
    if (h.live === null) {
      throw Object.assign(new Error("today's challenge games list timed out after 2500ms"), { code: 'client/read-timeout' })
    }
    return { docs: h.live.map((game) => ({ id: game.id, data: () => game })) }
  },
}))

import { getMyStreak, getTodaysChallenge } from './dailyChallengeService'

const LIVE = [
  'english_grammar_g7', 'english_meaning_match_g7', 'english_punctuation_g7', 'english_word_builder_g7',
  'english_word_power_g7', 'math_fraction_ladder_g7', 'math_number_target_g7', 'math_ratio_percent_g7',
  'science_body_systems_g7', 'social_know_zambia_capitals_g7', 'social_know_zambia_ceremony_g7',
  'social_know_zambia_g7', 'social_know_zambia_journey_g7', 'social_know_zambia_neighbours_g7',
  'social_know_zambia_odd_g7', 'social_zambia_civics_g7',
].map((id) => ({ id, title: `Live ${id}`, grade: 7, type: 'timed_quiz', subject: 'mathematics', active: true }))

const online = (games = LIVE) => { h.live = games }
const slow = () => { h.live = null }
const today = () => getTodaysChallenge({ grade: 7 })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T09:00:00Z'))
  localStorage.clear()
  h.deleted = new Set()
  online()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("getTodaysChallenge on a slow connection", () => {
  it('online, counts over the live list', async () => {
    const pick = await today()
    expect(pick.source).toBe('rotation')
    expect(pick.dateId).toBe('2026-12-20')
    expect(pick.game.id).toBe('math_ratio_percent_g7')
  })

  it('gives the SAME game when the next read runs out of time', async () => {
    const before = await today()
    slow()
    const after = await today()
    // It was 'english_punctuation_g7': the seed's pick, not the live one.
    expect(after.game.id).toBe(before.game.id)
    expect(after.source).toBe('rotation')
    // The bundled twin, with the whole game in it, not the few fields kept.
    expect(after.game.title).toBe('Ratio & Percentage')
  })

  it('still falls back to the seed on a device that has never loaded the live list', async () => {
    const live = await today()
    localStorage.clear()
    slow()
    const fresh = await today()
    expect(fresh.source).toBe('rotation')
    expect(fresh.game).toBeTruthy()
    // The premise of this whole file: on this day the two lists disagree.
    expect(fresh.game.id).not.toBe(live.game.id)
  })

  it('keeps a game that is live but not in the bundle', async () => {
    // Seventeen now, and the seventeenth sorts last: today's pick.
    online([...LIVE, { id: 'zz_new_game_g7', title: 'Brand New', grade: 7, type: 'timed_quiz', subject: 'science', active: true }])
    const before = await today()
    expect(before.game.id).toBe('zz_new_game_g7')
    slow()
    const after = await today()
    expect(after.game).toMatchObject({ id: 'zz_new_game_g7', title: 'Brand New', grade: 7, type: 'timed_quiz' })
  })

  it('never picks a game an admin has deleted since', async () => {
    await today()
    h.deleted = new Set(['math_ratio_percent_g7'])
    slow()
    const after = await today()
    expect(after.game.id).not.toBe('math_ratio_percent_g7')
    expect(LIVE.map((g) => g.id)).toContain(after.game.id)
  })

  it('remembers each grade apart', async () => {
    await today()
    slow()
    const other = await getTodaysChallenge({ grade: 4 })
    // Grade 7's list is not Grade 4's: a Grade 4 game from the seed, or none.
    expect(other.game === null || Number(other.game.grade) === 4).toBe(true)
  })

  it('is unharmed when the device will not store anything', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    const pick = await today()
    expect(pick.game.id).toBe('math_ratio_percent_g7')
    slow()
    const after = await today()
    expect(after.game).toBeTruthy()
  })

  it('ignores a remembered list that is not a list', async () => {
    localStorage.setItem('zx:daily-rotation:v1:7', '{"games":"nope"}')
    slow()
    const pick = await today()
    expect(pick.game).toBeTruthy()
    localStorage.setItem('zx:daily-rotation:v1:7', 'not json')
    expect((await today()).game).toBeTruthy()
  })
})

describe('getMyStreak', () => {
  const streakLastPlayed = (lastPlayedDate) => {
    h.auth.currentUser = { uid: 'u1' }
    h.streak = { streak: 12, longestStreak: 15, lastPlayedDate }
    return getMyStreak()
  }
  afterEach(() => { h.auth.currentUser = null; h.streak = null })

  it.each(['2026-12-20', '2026-12-19'])('shows a streak last played on %s', async (day) => {
    expect((await streakLastPlayed(day)).streak).toBe(12)
  })

  it('shows 0 once a day was missed, and keeps the best', async () => {
    expect(await streakLastPlayed('2026-12-18')).toMatchObject({ streak: 0, longestStreak: 15, lastPlayedDate: '2026-12-18' })
  })
})
