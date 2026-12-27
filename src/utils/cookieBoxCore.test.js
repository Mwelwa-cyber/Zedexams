import assert from 'node:assert/strict'
import { SECOND_PAGE, isCookieBoxQuietPath, mayShowCookieBox, nextCookieBoxMemory } from './cookieBoxCore.js'

// The first page is never asked on, however it is reached.
assert.equal(nextCookieBoxMemory(null, '/', false), '/')
assert.equal(nextCookieBoxMemory(null, '/papers/', false), '/papers')
assert.equal(nextCookieBoxMemory('/papers', '/papers/', true), '/papers', 'the same page is not a second one')
assert.equal(mayShowCookieBox('/', '/'), false)
assert.equal(mayShowCookieBox(null, '/'), false)

// A redirect before anybody touched the screen is still the first page.
assert.equal(nextCookieBoxMemory('/', '/dashboard', false), '/dashboard')
assert.equal(nextCookieBoxMemory('/dashboard', '/notes', true), SECOND_PAGE)

// Once a second page has been opened it stays that way, back on page one too.
assert.equal(nextCookieBoxMemory(SECOND_PAGE, '/', false), SECOND_PAGE)
assert.equal(mayShowCookieBox(SECOND_PAGE, '/'), true)
assert.equal(mayShowCookieBox(SECOND_PAGE, '/login'), false)

const quiet = [
  '/login', '/login/', '/register', '/setup', '/verify-email', '/auth/action',
  '/guardian-unlock', '/my-subscription', '/teacher/subscription',
  '/quiz/abc', '/exam/abc', '/take-quiz', '/quizzes', '/daily',
  '/papers/p1/quiz', '/papers/p1/practice', '/topics/7/english/tenses',
  '/games/play/g1', '/games/duel', '/games/duel/live', '/games/daily', '/games/bee/c1/play',
  '/zedphonics/alphabet', '/zedphonics/lesson/s', '/zedphonics/birds', '/preferences',
]
for (const path of quiet) assert.equal(isCookieBoxQuietPath(path), true, `${path} must be quiet`)

const ordinary = [
  '/', '/dashboard', '/papers', '/papers/p1', '/papers/p1/2019-english', '/papers/leaderboard', '/topics',
  '/games', '/games/leaderboard', '/games/bee', '/notes', '/notes/n1', '/quizzes/all', '/daily/leaderboard',
  '/results/r1', '/pricing', '/privacy', '/teachers', '/teacher', '/zedphonics', '/zedphonics/teacher', '/zedphonics/teacher/class', '/zedphonics/worksheets', '/settings',
]
for (const path of ordinary) assert.equal(isCookieBoxQuietPath(path), false, `${path} must not be quiet`)

console.log('cookieBoxCore: all checks passed')
