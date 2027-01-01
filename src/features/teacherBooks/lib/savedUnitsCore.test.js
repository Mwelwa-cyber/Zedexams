/** test:teacher-books-saved: reading a book without data, the rules for saved units. */
import assert from 'node:assert/strict'
import * as core from './savedUnitsCore.js'

let checks = 0
const ok = (name, fn) => { fn(); checks += 1; console.log(`  ok ${name}`) }

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2027, 0, 1, 12)
// A made-up book: two front pages, three units, a back cover on page 40.
const unit = (n, from, to) => ({ n, title: `Made-up ${n}`, topic: 1, from, to })
const book = { id: 'made-up', title: 'A made-up book', pages: 40, whole: true, units: [unit(1, 3, 14), unit(2, 15, 25), unit(3, 26, 39)] }

ok('a saved unit is read only while it was confirmed lately and the plan has not ended', () => {
  assert.equal(core.savedStillGood({ confirmedAt: NOW - DAY, planEndsAt: NOW + DAY }, NOW), true)
  assert.equal(core.savedStillGood({ confirmedAt: NOW - DAY, planEndsAt: null }, NOW), true, 'an admin has no end date')
  assert.equal(core.savedStillGood({ confirmedAt: NOW - DAY, planEndsAt: NOW - 1 }, NOW), false, 'the plan ended')
  assert.equal(core.savedStillGood({ confirmedAt: NOW - (core.CONFIRM_DAYS + 1) * DAY, planEndsAt: null }, NOW), false, 'not confirmed for too long')
  assert.equal(core.savedStillGood({ confirmedAt: NOW + 5 * DAY, planEndsAt: null }, NOW), false, 'a date in the future is not trusted')
  assert.equal(core.savedStillGood(null, NOW), false)
  assert.equal(core.savedStillGood({ planEndsAt: null }, NOW), false)
})

ok('only a reader with the whole book saves, and never a workbook', () => {
  assert.equal(core.maySaveUnits(book), true)
  assert.equal(core.maySaveUnits({ ...book, whole: false }), false)
  assert.equal(core.maySaveUnits({ ...book, kind: 'workbook' }), false)
  assert.equal(core.maySaveUnits(null), false)
})

ok('a unit is its pages; the last one holds the back cover; the front pages come once', () => {
  assert.deepEqual(core.unitPages(book, book.units[1]), Array.from({ length: 11 }, (_, i) => 15 + i))
  assert.deepEqual(core.unitPages(book, book.units[2]).slice(-2), [39, 40])
  assert.deepEqual(core.frontPages(book), [1, 2])
  assert.deepEqual(core.pagesToDrop(book, book.units[0], [2]), core.unitPages(book, book.units[0]), 'the front pages stay for the other unit')
  assert.deepEqual(core.pagesToDrop(book, book.units[0], []).slice(0, 2), [1, 2], 'the last unit out takes the front pages')
})

ok('the list of saved units is kept per reader and survives bad data', () => {
  let list = core.withUnit({}, { bookId: 'made-up', title: 'A made-up book', unitN: 2, planEndsAt: NOW + DAY, now: NOW })
  list = core.withUnit(list, { bookId: 'made-up', unitN: 1, planEndsAt: NOW + DAY, now: NOW })
  list = core.withUnit(list, { bookId: 'made-up', unitN: 2, planEndsAt: NOW + DAY, now: NOW })
  assert.deepEqual(list['made-up'], { title: 'A made-up book', units: [1, 2], confirmedAt: NOW, planEndsAt: NOW + DAY })
  assert.deepEqual(core.parseList(JSON.stringify(list)), list)
  assert.deepEqual(core.withoutUnit(list, 'made-up', 1)['made-up'].units, [2])
  assert.deepEqual(core.withoutUnit(core.withoutUnit(list, 'made-up', 1), 'made-up', 2), {}, 'a book with no unit left leaves the list')
  assert.deepEqual(core.parseList('not json'), {})
  assert.deepEqual(core.parseList('[1,2]'), {})
  assert.deepEqual(core.parseList(JSON.stringify({ x: { units: ['a', 0, 3] } })), { x: { title: '', units: [3], confirmedAt: 0, planEndsAt: null } })
  assert.equal(core.listKey('u1'), 'zx:tbk-saved:u1')
})

ok('only a book id as the server writes them is ever a key in the list', () => {
  assert.equal(core.okBookId('made-up-2'), true)
  for (const bad of ['__proto__', 'constructor', 'Made-Up', '', '-x', 'a/b', 7, null]) assert.equal(core.okBookId(bad), false, String(bad))
  const before = {}
  assert.equal(core.withUnit(before, { bookId: '__proto__', unitN: 1, now: NOW }), before)
  assert.equal(core.withoutUnit(before, '__proto__', 1), before)
  assert.deepEqual(core.parseList('{"__proto__":{"units":[1]},"made-up":{"units":[2]}}'), { 'made-up': { title: '', units: [2], confirmedAt: 0, planEndsAt: null } })
  assert.equal(({}).units, undefined, 'nothing reached Object.prototype')
})

ok('a saved copy names its reader, so another account on the phone is told apart', () => {
  assert.equal(core.uidOfKey(core.pageKey('u1', 'made-up', 7)), 'u1')
  assert.equal(core.uidOfKey(`https://localhost${core.contentsKey('u2', 'made-up')}`), 'u2')
  assert.equal(core.uidOfKey('/elsewhere/u1'), '')
  assert.notEqual(core.pageKey('u1', 'made-up', 7), core.pageKey('u2', 'made-up', 7))
})

ok('a plan end is read from a Timestamp, a Date, seconds or milliseconds', () => {
  assert.equal(core.endMs({ toMillis: () => 5000 }), 5000)
  assert.equal(core.endMs(new Date(6000)), 6000)
  assert.equal(core.endMs({ seconds: 7 }), 7000)
  assert.equal(core.endMs(1767225600), 1767225600000)
  assert.equal(core.endMs(1767225600000), 1767225600000)
  assert.equal(core.endMs(null), null)
  assert.equal(core.endMs(''), null)
})

ok('what the saved pages take is said in MB or KB', () => {
  assert.equal(core.sizeText(3.4 * 1024 * 1024), '3.4 MB')
  assert.equal(core.sizeText(640 * 1024), '640 KB')
  assert.equal(core.sizeText(0), '1 KB')
})

console.log(`teacher books, saved units: ${checks} checks passed`)
