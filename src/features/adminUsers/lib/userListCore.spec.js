import { describe, it, expect } from 'vitest'
import {
  csvDate, csvFilename, filterUsers, formatSignInTime, latestSignIn, sharedNameIds, sortUsersByJoined,
  sortUsersByLastSignIn, userCsvRows,
} from './userListCore'

const at = (iso) => ({ toMillis: () => Date.parse(iso), seconds: Math.floor(Date.parse(iso) / 1000) })

const USERS = [
  { id: 'a', displayName: 'Martha Phiri', email: 'martha@example.com', role: 'teacher', createdAt: at('2026-09-25T08:00:00Z'), emailVerified: false },
  { id: 'b', displayName: 'Mwelwa', email: 'mwelwa@example.com', role: 'teacher', status: 'deleted', createdAt: at('2026-07-14T08:00:00Z') },
  { id: 'c', displayName: 'Mahenga', email: 'one@example.com', role: 'teacher', grade: 5, createdAt: at('2026-04-11T08:00:00Z'), emailVerified: true },
  { id: 'd', displayName: 'mahenga ', email: 'two@example.com', role: 'teacher', grade: 5, createdAt: at('2026-04-11T09:00:00Z'), school: 'Sanga Secondary' },
  { id: 'e', displayName: 'Bright Mwita', email: 'bright@example.com', role: 'teacher', createdAt: at('2026-12-13T07:05:00Z'), status: 'suspended' },
  { id: 'f', displayName: 'No date', email: 'x@example.com', role: 'learner' },
  { id: 'g', displayName: 'Boss', email: 'boss@example.com', role: 'superAdmin', createdAt: at('2026-01-01T00:00:00Z') },
]

describe('sortUsersByJoined', () => {
  it('puts the newest sign-up first and undated accounts last', () => {
    expect(sortUsersByJoined(USERS).map((u) => u.id)).toEqual(['e', 'a', 'b', 'd', 'c', 'g', 'f'])
  })
  it('does not mutate the input', () => {
    const copy = [...USERS]
    sortUsersByJoined(USERS)
    expect(USERS).toEqual(copy)
  })
})

describe('sharedNameIds', () => {
  it('flags accounts that share a name, ignoring case, spaces and deleted accounts', () => {
    const ids = sharedNameIds([...USERS, { id: 'h', displayName: 'Mwelwa', status: 'active' }])
    expect([...ids].sort()).toEqual(['c', 'd'])
  })
})

describe('filterUsers', () => {
  const ids = (opts) => filterUsers(USERS, opts).map((u) => u.id)

  it('hides deleted accounts by default and shows them on request', () => {
    expect(ids({})).not.toContain('b')
    expect(ids({ statusFilter: 'deleted' })).toEqual(['b'])
    expect(ids({ statusFilter: 'all' })).toContain('b')
    expect(ids({ statusFilter: 'suspended' })).toEqual(['e'])
    expect(ids({ statusFilter: 'active' })).toEqual(['a', 'c', 'd', 'f', 'g'])
  })
  it('filters by email status', () => {
    expect(ids({ verifiedFilter: 'unverified' })).toEqual(['a'])
    expect(ids({ verifiedFilter: 'verified' })).toEqual(['c'])
  })
  it('searches name, email and school', () => {
    expect(ids({ term: 'BRIGHT' })).toEqual(['e'])
    expect(ids({ term: 'two@' })).toEqual(['d'])
    expect(ids({ term: 'sanga' })).toEqual(['d'])
    expect(ids({ term: ' phiri  martha ' })).toEqual(['a'])
  })
  it('applies the role picker only on All users, and counts super admins as admins', () => {
    expect(ids({ roleFilter: 'learner' })).toEqual(['f'])
    expect(ids({ roleFilter: 'admin' })).toEqual(['g'])
    expect(ids({ roleFilter: 'learner', lockedRole: 'teacher' })).toHaveLength(6)
  })
  it('can show only accounts that are online', () => {
    expect(ids({ onlineOnly: true, onlineIds: new Set(['c', 'e']) })).toEqual(['c', 'e'])
    expect(ids({ onlineOnly: true, onlineIds: null })).toEqual([])
  })
})

describe('CSV export', () => {
  it('writes the join date as a readable date, not a Firestore object', () => {
    const [row] = userCsvRows([USERS[0]])
    expect(row.joined).toBe('2026-09-25T08:00:00.000Z')
    expect(row).toMatchObject({ name: 'Martha Phiri', role: 'Teacher', status: 'active', emailVerified: 'no' })
    expect(csvDate(undefined)).toBe('')
  })
  it('names the file after the list and the day', () => {
    expect(csvFilename('teacher', new Date('2026-12-13T10:00:00Z'))).toBe('zedexams-teachers-2026-12-13.csv')
    expect(csvFilename('all', new Date('2026-12-13T10:00:00Z'))).toBe('zedexams-users-2026-12-13.csv')
  })
})

describe('last signed in', () => {
  const ms = (iso) => Date.parse(iso)
  const SIGN_INS = {
    a: { lastSignInAt: ms('2026-12-01T08:00:00Z'), lastActiveAt: ms('2026-12-14T06:00:00Z') },
    c: { lastSignInAt: ms('2026-12-10T08:00:00Z'), lastActiveAt: null },
    d: { lastSignInAt: null, lastActiveAt: null },
  }

  it('takes the later of signed in and last used', () => {
    expect(latestSignIn(SIGN_INS.a)).toBe(ms('2026-12-14T06:00:00Z'))
    expect(latestSignIn(SIGN_INS.c)).toBe(ms('2026-12-10T08:00:00Z'))
    expect(latestSignIn(SIGN_INS.d)).toBeNull()
    expect(latestSignIn(undefined)).toBeNull()
  })

  it('sorts the most recent first, and accounts with no time last by join date', () => {
    expect(sortUsersByLastSignIn(USERS, SIGN_INS).map((u) => u.id)).toEqual(['a', 'c', 'e', 'b', 'd', 'g', 'f'])
  })

  it('does not mutate the input', () => {
    const copy = [...USERS]
    sortUsersByLastSignIn(USERS, SIGN_INS)
    expect(USERS).toEqual(copy)
  })

  it('reads as today, yesterday, a weekday, or a date', () => {
    const now = new Date(2026, 11, 14, 15, 0)
    expect(formatSignInTime(new Date(2026, 11, 14, 9, 5).getTime(), now)).toBe('Today, 09:05')
    expect(formatSignInTime(new Date(2026, 11, 13, 21, 40).getTime(), now)).toBe('Yesterday, 21:40')
    expect(formatSignInTime(new Date(2026, 11, 10, 7, 0).getTime(), now)).toBe('Thu, 07:00')
    expect(formatSignInTime(new Date(2026, 10, 2, 7, 0).getTime(), now)).toBe('02 Nov 2026')
    expect(formatSignInTime(null, now)).toBe('')
  })

  it('goes into the CSV as dates', () => {
    const [row] = userCsvRows([USERS[0]], SIGN_INS)
    expect(row.lastSignedIn).toBe('2026-12-01T08:00:00.000Z')
    expect(row.lastUsed).toBe('2026-12-14T06:00:00.000Z')
    expect(userCsvRows([USERS[2]], {})[0].lastSignedIn).toBe('')
  })
})
