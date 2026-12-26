import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LAST_PAGE_MAX_AGE_MS, lastPageRecord, mayReopen, pageToReopen } from './lastPageCore.js'

const now = 1_800_000_000_000
const raw = (over = {}) => JSON.stringify({ path: '/notes/n1', uid: 'u1', at: now - 60_000, ...over })

// Opened again: the same account, a short while ago.
assert.equal(pageToReopen({ raw: raw(), uid: 'u1', now }), '/notes/n1')
assert.equal(pageToReopen({ raw: raw({ path: '/study-topic?subject=maths&topic=ratio' }), uid: 'u1', now }), '/study-topic?subject=maths&topic=ratio')

// Not opened: another account, nobody, too long ago, a clock put back, nonsense.
assert.equal(pageToReopen({ raw: raw(), uid: 'u2', now }), null)
assert.equal(pageToReopen({ raw: raw(), uid: undefined, now }), null)
assert.equal(pageToReopen({ raw: raw({ uid: undefined }), uid: undefined, now }), null)
assert.equal(pageToReopen({ raw: raw({ at: now - LAST_PAGE_MAX_AGE_MS }), uid: 'u1', now }), null)
assert.equal(pageToReopen({ raw: raw({ at: now + 60_000 }), uid: 'u1', now }), null)
assert.equal(pageToReopen({ raw: raw({ at: undefined }), uid: 'u1', now }), null)
for (const bad of [null, '', 'null', '{', '[]', '7']) assert.equal(pageToReopen({ raw: bad, uid: 'u1', now }), null)

// The pages themselves. A kept page that is not on the list is never followed.
for (const path of [
  '/notes', '/notes/g7eng_n_1_3', '/papers', '/papers/english-ecz-2025', '/papers/english-ecz-2025/quiz', '/quiz/q1',
  '/take-quiz?subject=english', '/teacher/assessment-papers/new', '/teacher/assessment-papers/p1/edit',
  '/teacher/generate/homework?gen=g1', '/teacher/register/c1/attendance', '/teacher/library',
]) assert.equal(mayReopen(path), true, path)
for (const path of [
  '/', '/dashboard', '/teacher', '/admin', '/admin/users', '/login', '/register?step=age', '/auth/action?oobCode=x', '/verify-email',
  '/setup', '/pricing', '/plans', '/my-subscription', '/teacher/subscription', '/teacher/welcome-to-pro', '/guardian-unlock?t=x',
  '/for-guardians', '/for-guardians/request/r1', '/guardian', '/family/x', '/settings', '/settings/guardian', '/delete-account',
  '/profile', '/share/t', '/parent/t', '/games/play/g1', '/games/duel/live', '/games/bee/c1/play',
  '//evil.example', 'https://evil.example/notes/x', '', null, undefined,
]) assert.equal(mayReopen(path), false, String(path))

assert.equal(lastPageRecord({ path: '/dashboard', uid: 'u1', now }), null)
assert.equal(lastPageRecord({ path: '/notes/n1', uid: null, now }), null)
assert.equal(pageToReopen({ raw: lastPageRecord({ path: '/notes/n1', uid: 'u1', now }), uid: 'u1', now: now + 5 }), '/notes/n1')

// Every page on the list is a page the app has.
const routes = ['App.jsx', 'routes/teacherRoutes.jsx'].map((f) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')).join('\n')
const source = readFileSync(new URL('./lastPageCore.js', import.meta.url), 'utf8')
const named = [...source.slice(source.indexOf('REOPEN = ['), source.indexOf('\n]')).matchAll(/[a-z][a-z-]{2,}/g)].map((m) => m[0]).filter((w) => w !== 'const')
for (const name of new Set(named)) assert.ok(new RegExp(`/${name}['"/]`).test(routes), `no route has "${name}" in it`)

console.log('lastPageCore: all passed')
