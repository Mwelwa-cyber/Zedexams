/** Run: node src/shared/utils/appLink.test.js */
import assert from 'node:assert/strict'
import { inAppLink, siteLinkPath, tapIsFor } from './appLink.js'

const open = {
  'https://zedexams.com/daily': '/daily',
  'https://www.zedexams.com/quiz/ab_C-1?mode=exam': '/quiz/ab_C-1?mode=exam',
  'https://zedexams.com': '/',
  'https://zedexams.com/': '/',
  '/dashboard': '/dashboard',
  '/study-topic?subject=mathematics&topic=sets-%28review%29': '/study-topic?subject=mathematics&topic=sets-%28review%29',
  '/teacher/notes-guides#top': '/teacher/notes-guides#top',
}
for (const [link, path] of Object.entries(open)) assert.equal(inAppLink(link), path, link)

for (const link of [
  'https://example.com/daily', 'http://zedexams.com/daily', 'https://zedexams.com.evil.com/x',
  'https://zedexams.com@evil.com/x', 'https://evil.com/https://zedexams.com/x', '//evil.com/x', '/a//b',
  '/\\evil.com', 'javascript:alert(1)', 'daily', '', null, undefined, 7, '/a b', '/a<b>', '/../x',
  '/api/email/unsubscribe?t=1', 'https://zedexams.com/api/tts', `/${'a'.repeat(900)}`,
]) assert.equal(inAppLink(link), null, String(link))

for (const [link, path] of Object.entries({
  'https://zedexams.com': '/',
  'https://zedexams.com?utm_source=wa': '/',
  'https://zedexams.com/papers/p1?from=a/b;c': '/papers/p1',
  'https://zedexams.com/games/bee/ab12#x': '/games/bee/ab12#x',
  'https://zedexams.com/notes/map.png': null,
  'https://zedexams.com/share/a%2Fb': null,
  'https://zedexams.com/api/tts': null,
  'https://evil.com/papers': null,
  '/papers': null,
  '': null,
})) assert.equal(siteLinkPath(link), path, link)
assert.equal(siteLinkPath(undefined), null)

assert.equal(tapIsFor('u1', 'u1'), true)
assert.equal(tapIsFor('u1', 'u2'), false, 'another child on the same phone')
assert.equal(tapIsFor('u1', null), false, 'nobody signed in')
assert.equal(tapIsFor('', 'u2'), true, 'an older message names nobody')
console.log('✓ appLink')
