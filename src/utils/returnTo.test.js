/* Run: node src/utils/returnTo.test.js */
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
const {
  RETURN_TO_TTL_MS, clearReturnTo, joinLink, readReturnTo, rememberReturnTo, returnPathFromSearch, safeReturnPath,
} = await import('./returnTo.js')

const now = 1_800_000_000_000

// Kept, readable for 24 hours, then gone.
rememberReturnTo('/papers/mathematics-ecz-2025/quiz?mode=practice', now)
assert.equal(readReturnTo(now + 1000), '/papers/mathematics-ecz-2025/quiz?mode=practice')
assert.equal(readReturnTo(now + RETURN_TO_TTL_MS), null, 'a day old')
assert.equal(readReturnTo(now - 1000), null, 'written in the future: a clock that moved')
clearReturnTo()
assert.equal(readReturnTo(now), null)

// Only pages of this site, and never a page that is part of joining.
for (const bad of [
  undefined, null, '', 'papers', 'https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', '/x/..//evil.com',
  'javascript:alert(1)', '/', '/login', '/login/', '/login?next=/papers', '/register?role=teacher', '/verify-email',
  '/auth/action?mode=verifyEmail', '/setup', '/dashboard', '/teacher', '/admin',
]) {
  assert.equal(safeReturnPath(bad), null, String(bad))
  rememberReturnTo(bad, now)
  assert.equal(readReturnTo(now), null, `never stored: ${bad}`)
}
assert.equal(safeReturnPath('/teacher/lesson-plans'), '/teacher/lesson-plans')
assert.equal(safeReturnPath('/notes/a#b'), '/notes/a')

// Storage a person edited is checked again on the way out.
for (const v of ['{', '"x"', '{"path":"//evil.com","at":1800000000000}', '{"path":"/papers"}', '{"path":5,"at":1800000000000}']) {
  localStorage.setItem('zedexams:return-to', v)
  assert.equal(readReturnTo(now), null, v)
}

// The links.
assert.equal(joinLink('/register', '/papers/x'), '/register?next=%2Fpapers%2Fx')
assert.equal(joinLink('/register?role=teacher', '/papers/x?a=1&b=2'), '/register?role=teacher&next=%2Fpapers%2Fx%3Fa%3D1%26b%3D2')
assert.equal(joinLink('/register?role=teacher', 'https://evil.com'), '/register?role=teacher')
assert.equal(joinLink('/login', null), '/login')
assert.equal(returnPathFromSearch(joinLink('/login', '/papers/x?a=1&b=2').slice('/login'.length)), '/papers/x?a=1&b=2', 'there and back')
assert.equal(returnPathFromSearch('?next=/games'), '/games')
assert.equal(returnPathFromSearch('?next=/register'), null)

console.log('returnTo: ok')
