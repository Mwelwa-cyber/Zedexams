import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PLAY_STORE_URL, STRIP_AWAY_MS, playStoreUrl, stripAwayRecord, stripIsAway, updateNeeded } from './androidUpdateCore.js'

// Where people are sent: Google Play, whatever is saved.
assert.equal(playStoreUrl(''), PLAY_STORE_URL)
assert.equal(playStoreUrl(undefined), PLAY_STORE_URL)
for (const other of ['https://zedexams.com/app.apk', 'http://play.google.com/store', 'https://play.google.com.evil.example/x', 'javascript:alert(1)', 'market://details?id=x']) {
  assert.equal(playStoreUrl(other), PLAY_STORE_URL, other)
}
assert.equal(playStoreUrl(' https://play.google.com/store/apps/details?id=com.zedexams.android&hl=en '), 'https://play.google.com/store/apps/details?id=com.zedexams.android&hl=en')
const gradle = readFileSync(new URL('../../../../android/app/build.gradle', import.meta.url), 'utf8')
assert.ok(PLAY_STORE_URL.endsWith(`=${/applicationId\s*=?\s*"([^"]+)"/.exec(gradle)[1]}`), 'our Play page is for our own app')

// Nobody is stopped until the owner sets a number.
for (const oldestAllowed of [undefined, null, '', 0, '0', 'abc', -5, NaN]) {
  assert.equal(updateNeeded({ installed: 10, latest: 20, oldestAllowed }), 'strip', String(oldestAllowed))
  assert.equal(updateNeeded({ installed: 20, latest: 20, oldestAllowed }), null)
}
assert.equal(updateNeeded({ installed: 10, latest: 20, oldestAllowed: 15 }), 'must')
assert.equal(updateNeeded({ installed: 10, latest: '20', oldestAllowed: '15' }), 'must')
assert.equal(updateNeeded({ installed: 15, latest: 20, oldestAllowed: 15 }), 'strip')
assert.equal(updateNeeded({ installed: 20, latest: 20, oldestAllowed: 20 }), null)
// A number above the newest build, or with no newest build set, stops nobody.
assert.equal(updateNeeded({ installed: 20, latest: 20, oldestAllowed: 200 }), null)
assert.equal(updateNeeded({ installed: 20, latest: 0, oldestAllowed: 200 }), null)
// The app does not know its own number.
for (const installed of [null, undefined, 0, NaN]) assert.equal(updateNeeded({ installed, latest: 20, oldestAllowed: 15 }), null)

const now = 1_800_000_000_000
assert.equal(stripIsAway(stripAwayRecord(20, now), 20, now + 1000), true)
assert.equal(stripIsAway(stripAwayRecord(20, now), 20, now + STRIP_AWAY_MS), false)
assert.equal(stripIsAway(stripAwayRecord(20, now), 21, now + 1000), false)
assert.equal(stripIsAway('20', 20, now), false)
assert.equal(stripIsAway('', 20, now), false)

console.log('androidUpdateCore: all passed')
