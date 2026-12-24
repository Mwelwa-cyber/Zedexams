import { describe, expect, it } from 'vitest'
import {
  NUDGE_DAILY_CAP,
  NUDGE_MIN_GAP_MS,
  NUDGE_SNOOZE_MS,
  ONLINE_STALE_MS,
  QUEUE_RENEW_MS,
  QUEUE_TTL_MS,
  WAITING_FRESH_MS,
  dayKey,
  inQuietHours,
  liveCardCopy,
  lobbyView,
  logShown,
  logSnoozed,
  normalizeNudgeLog,
  nudgeQuietPath,
  othersWaiting,
  prefsAllowNudge,
  searchScreenLine,
  shouldNudge,
} from './duelLobbyCore'

const NOW = new Date(2026, 11, 13, 10, 0, 0).getTime()

describe('lobbyView', () => {
  it('reads nothing from a missing lobby', () => {
    expect(lobbyView(null, { now: NOW })).toEqual({ othersOnline: null, waitingNow: 0 })
  })

  it('leaves the learner themself out of the online count', () => {
    const v = lobbyView({ online: 4, onlineUpdatedAtMs: NOW - 1000 }, { now: NOW })
    expect(v.othersOnline).toBe(3)
    expect(lobbyView({ online: 1, onlineUpdatedAtMs: NOW }, { now: NOW }).othersOnline).toBe(0)
    expect(lobbyView({ online: 0, onlineUpdatedAtMs: NOW }, { now: NOW }).othersOnline).toBe(0)
  })

  it('does not trust a count the server stopped refreshing', () => {
    const v = lobbyView({ online: 9, onlineUpdatedAtMs: NOW - ONLINE_STALE_MS - 1 }, { now: NOW })
    expect(v.othersOnline).toBeNull()
    expect(lobbyView({ online: 9 }, { now: NOW }).othersOnline).toBeNull()
  })

  it('counts only waiting learners there is still time to reach', () => {
    const v = lobbyView({ waitingSince: [NOW - 5000, NOW - WAITING_FRESH_MS - 1, 'x'] }, { now: NOW })
    expect(v.waitingNow).toBe(1)
  })

  it('advertises a waiting learner for less time than the matcher keeps them', () => {
    expect(WAITING_FRESH_MS).toBeLessThan(QUEUE_TTL_MS)
  })
})

describe('copy', () => {
  it('a waiting learner lights the card', () => {
    expect(liveCardCopy({ waitingNow: 1, othersOnline: 3 }, 7)).toEqual({
      sub: 'A Grade 7 learner is waiting to race now', live: true,
    })
    expect(liveCardCopy({ waitingNow: 2, othersOnline: 3 }, 7).sub).toBe('2 Grade 7 learners are waiting to race now')
  })

  it('otherwise says how many others are online', () => {
    expect(liveCardCopy({ waitingNow: 0, othersOnline: 1 }, 7).sub).toBe('1 other Grade 7 learner online · 5 quick questions')
    expect(liveCardCopy({ waitingNow: 0, othersOnline: 5 }, 7).sub).toBe('5 other Grade 7 learners online · 5 quick questions')
    expect(liveCardCopy({ waitingNow: 0, othersOnline: 0 }, 7).sub).toBe('No other Grade 7 learners online right now')
  })

  it('falls back to the old line when there is no count', () => {
    expect(liveCardCopy({ waitingNow: 0, othersOnline: null }, 7)).toEqual({ sub: '5 quick questions', live: false })
    expect(liveCardCopy(null, 7).sub).toBe('5 quick questions')
  })

  it('the search screen line', () => {
    expect(searchScreenLine({ othersOnline: null }, 7)).toBeNull()
    expect(searchScreenLine({ othersOnline: 0 }, 7)).toMatch(/No other Grade 7 learners are online/)
    expect(searchScreenLine({ othersOnline: 1 }, 7)).toBe('1 other Grade 7 learner is online now.')
    expect(searchScreenLine({ othersOnline: 4 }, 7)).toBe('4 other Grade 7 learners are online now.')
  })
})

describe('notification preferences', () => {
  const base = {
    master: true,
    channels: { inApp: true, push: true, email: true },
    categories: { learning: true },
    quietHours: { enabled: false, start: '22:00', end: '06:00' },
    muteUntil: null,
  }

  it('allows by default and with no prefs', () => {
    expect(prefsAllowNudge(null, NOW)).toBe(true)
    expect(prefsAllowNudge(base, NOW)).toBe(true)
  })

  it('respects master, in-app channel, Learning category and mute', () => {
    expect(prefsAllowNudge({ ...base, master: false }, NOW)).toBe(false)
    expect(prefsAllowNudge({ ...base, channels: { inApp: false } }, NOW)).toBe(false)
    expect(prefsAllowNudge({ ...base, categories: { learning: false } }, NOW)).toBe(false)
    expect(prefsAllowNudge({ ...base, muteUntil: NOW + 1000 }, NOW)).toBe(false)
    expect(prefsAllowNudge({ ...base, muteUntil: NOW - 1000 }, NOW)).toBe(true)
  })

  it('quiet hours, including overnight ranges', () => {
    const at = (h, m = 0) => new Date(2026, 11, 13, h, m)
    const night = { enabled: true, start: '22:00', end: '06:00' }
    expect(inQuietHours(night, at(23))).toBe(true)
    expect(inQuietHours(night, at(5, 59))).toBe(true)
    expect(inQuietHours(night, at(6))).toBe(false)
    expect(inQuietHours(night, at(12))).toBe(false)
    expect(inQuietHours({ enabled: true, start: '13:00', end: '14:00' }, at(13, 30))).toBe(true)
    expect(inQuietHours({ ...night, enabled: false }, at(23))).toBe(false)
    expect(inQuietHours({ enabled: true, start: 'bad', end: '06:00' }, at(23))).toBe(false)
  })
})

describe('the nudge', () => {
  const waiting = { waitingNow: 1, othersOnline: 2 }
  const ok = { view: waiting, log: {}, now: NOW, pathname: '/dashboard', allowed: true }

  it('shows when someone is waiting and nothing holds it back', () => {
    expect(shouldNudge(ok)).toBe(true)
  })

  it('needs someone actually waiting', () => {
    expect(shouldNudge({ ...ok, view: { waitingNow: 0, othersOnline: 9 } })).toBe(false)
  })

  it('stays away from races, quizzes, notes, papers and the timer, but shows on lists', () => {
    expect(nudgeQuietPath('/games/duel/live')).toBe(true)
    expect(nudgeQuietPath('/games/duel')).toBe(true)
    expect(nudgeQuietPath('/games/duel/')).toBe(true)
    expect(nudgeQuietPath('/games')).toBe(false)
    expect(nudgeQuietPath('/games/')).toBe(false)
    expect(nudgeQuietPath('/games/duelling-words')).toBe(false)
    expect(nudgeQuietPath('/games/leaderboard')).toBe(false)
    for (const busy of [
      '/take-quiz', '/quizzes', '/quiz/q1', '/results/r1', '/daily', '/focus', '/notes/n1',
      '/papers/p1', '/papers/p1/some-name', '/papers/p1/quiz', '/topics/7/science/plants',
      '/games/play/number-path', '/games/bee', '/games/bee/b1/play', '/lessons/l1', '/setup',
    ]) expect(nudgeQuietPath(busy), busy).toBe(true)
    for (const browsing of [
      '/dashboard', '/papers', '/papers/leaderboard', '/notes', '/topics', '/progress',
      '/daily/leaderboard', '/games/stickers',
    ]) expect(nudgeQuietPath(browsing), browsing).toBe(false)
    expect(shouldNudge({ ...ok, pathname: '/games' })).toBe(true)
    expect(shouldNudge({ ...ok, pathname: '/games/duel/live' })).toBe(false)
  })

  it('does not count this account’s own live queue entry', () => {
    const view = { waitingNow: 1 }
    expect(othersWaiting(view, null, NOW)).toBe(1)
    expect(othersWaiting(view, { createdAtMs: NOW - 5000 }, NOW)).toBe(0)
    expect(othersWaiting({ waitingNow: 2 }, { createdAtMs: NOW - 5000 }, NOW)).toBe(1)
    // An old or already-matched entry of ours is not in the lobby's list.
    expect(othersWaiting(view, { createdAtMs: NOW - WAITING_FRESH_MS - 1 }, NOW)).toBe(1)
    expect(othersWaiting(view, { createdAtMs: NOW - 5000, matchId: 'm1' }, NOW)).toBe(1)
    expect(othersWaiting({ waitingNow: 0 }, { createdAtMs: NOW }, NOW)).toBe(0)
  })

  it('renews a waiting learner’s queue entry before the matcher or the pop-up drop it', () => {
    expect(QUEUE_RENEW_MS).toBeLessThan(WAITING_FRESH_MS)
    expect(QUEUE_RENEW_MS).toBeLessThan(QUEUE_TTL_MS)
  })

  it('never shows to an account that may not race', () => {
    expect(shouldNudge({ ...ok, allowed: false })).toBe(false)
  })

  it('follows notification settings', () => {
    expect(shouldNudge({ ...ok, prefs: { master: false } })).toBe(false)
  })

  it('waits at least the gap between two nudges', () => {
    const log = logShown({}, NOW)
    expect(shouldNudge({ ...ok, log, now: NOW + NUDGE_MIN_GAP_MS - 1 })).toBe(false)
    expect(shouldNudge({ ...ok, log, now: NOW + NUDGE_MIN_GAP_MS })).toBe(true)
  })

  it('caps the day, and the cap resets the next day', () => {
    let log = {}
    let t = NOW - 2 * 60 * 60 * 1000 // 08:00, so the shows stay on one day
    for (let i = 0; i < NUDGE_DAILY_CAP; i++) {
      log = logShown(log, t)
      t += NUDGE_MIN_GAP_MS
    }
    expect(normalizeNudgeLog(log).shownToday).toBe(NUDGE_DAILY_CAP)
    expect(shouldNudge({ ...ok, log, now: t })).toBe(false)
    const tomorrow = new Date(2026, 11, 14, 9, 0).getTime()
    expect(shouldNudge({ ...ok, log, now: tomorrow })).toBe(true)
    expect(logShown(log, tomorrow).shownToday).toBe(1)
  })

  it('"Not now" snoozes for a couple of hours', () => {
    const log = logSnoozed({}, NOW)
    expect(shouldNudge({ ...ok, log, now: NOW + NUDGE_SNOOZE_MS - 1 })).toBe(false)
    expect(shouldNudge({ ...ok, log, now: NOW + NUDGE_SNOOZE_MS })).toBe(true)
  })

  it('tolerates junk in storage', () => {
    expect(normalizeNudgeLog('nope')).toEqual({ lastShownAt: null, day: null, shownToday: 0, snoozeUntil: null })
    expect(shouldNudge({ ...ok, log: { shownToday: 'x', lastShownAt: 'y' } })).toBe(true)
  })

  it('dayKey is the local calendar day', () => {
    expect(dayKey(NOW)).toBe('2026-12-13')
  })
})
