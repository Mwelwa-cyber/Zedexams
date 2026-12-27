/** test:teacher-books-core: units, the lock as it is drawn, and the size of a page. */
import assert from 'node:assert/strict'
import * as core from './bookCore.js'

let checks = 0
const ok = (name, fn) => { fn(); checks += 1; console.log(`  ok ${name}`) }

// A made-up book: 3 units, 40 pages, the first unit free.
const unit = (n, from, to, open = true) => ({
  n, title: `Made-up ${n}`, topic: n < 3 ? 1 : 2, from, to,
  ...(open ? { test: to - 3, answers: to - 1, notes: to, headings: [[from + 1, 'First lesson'], [from + 5, 'Second lesson']] } : {}),
})
const base = { id: 'b', title: 'A book', pages: 40, freeUnits: 1, topics: [{ n: 1, title: 'One', colour: '#123456' }, { n: 2, title: 'Two', colour: '#654321' }] }
const paid = { ...base, whole: true, freeTo: 14, units: [unit(1, 5, 14), unit(2, 15, 25), unit(3, 26, 39)] }
const unpaid = { ...base, whole: false, freeTo: 14, units: [unit(1, 5, 14), unit(2, 15, 25, false), unit(3, 26, 39, false)] }

ok('a page belongs to its unit, the first pages to the cover', () => {
  assert.equal(core.unitAt(paid, 1).n, 0)
  assert.equal(core.unitAt(paid, 4).n, 0)
  assert.equal(core.unitAt(paid, 5).n, 1)
  assert.equal(core.unitAt(paid, 25).n, 2)
  assert.equal(core.unitAt(paid, 40).n, 3) // the back cover
  assert.equal(core.lastPageOf(paid, paid.units[2]), 40)
  assert.equal(core.lastPageOf(paid, paid.units[0]), 14)
})
ok('the lock starts after the free pages, and never for a whole book', () => {
  assert.equal(core.isLocked(unpaid, 14), false)
  assert.equal(core.isLocked(unpaid, 15), true)
  assert.equal(core.isLocked(unpaid, 40), true)
  assert.equal(core.isLocked(paid, 40), false)
})
ok('a locked unit has no sheets at all', () => {
  assert.deepEqual(core.sheetsOf(unpaid, unpaid.units[1], 'one'), [])
  assert.equal(core.sheetsOf(unpaid, unpaid.units[0], 'one').length, 10)
})
ok('sheets are pairs on a computer; an odd last page stands alone', () => {
  assert.deepEqual(core.sheetsOf(paid, paid.units[0], 'two')[0], [5, 6])
  const last = core.sheetsOf(paid, paid.units[1], 'two').pop()
  assert.deepEqual(last, [25])
})
ok('no page is ever asked for past the open unit', () => {
  const sheets = core.sheetsOf(unpaid, unpaid.units[0], 'one')
  for (let at = 0; at <= sheets.length; at += 1) for (const p of core.pagesToLoad(sheets, at)) assert.ok(p >= 5 && p <= 14)
  assert.deepEqual(core.pagesToLoad(sheets, 0), [5, 6, 7])
  assert.deepEqual(core.pagesToLoad(sheets, 3), [8, 9, 10, 7])
})
ok('the heading of a page, with a test, answers and a locked unit', () => {
  assert.equal(core.headingAt(paid, 5), 'Made-up 1')
  assert.equal(core.headingAt(paid, 7), 'First lesson')
  assert.equal(core.headingAt(paid, 11), 'Unit 1 test')
  assert.equal(core.headingAt(paid, 13), 'Answers for the teacher')
  assert.equal(core.headingAt(paid, 40), 'Back cover')
  assert.equal(core.headingAt(unpaid, 20), 'Made-up 2')
  assert.equal(core.headingAt(paid, 1), 'Front cover')
})
ok('lessons, test, answers', () => {
  assert.deepEqual([7, 11, 13].map((p) => core.partAt(paid.units[0], p)), ['lessons', 'test', 'answers'])
  assert.equal(core.partAt(core.frontOf(paid), 2), '')
})
ok('a page from the address stays inside the book', () => {
  assert.deepEqual(['7', '0', '-3', '999', '1e3', 'x', null, '7.5', '99999'].map((t) => core.pageFrom(t, paid)), [7, 1, 1, 40, 1, 1, 1, 1, 1])
})
ok('words for the free units', () => {
  assert.deepEqual([1, 2, 3].map(core.freeUnitsText), ['Unit 1', 'Units 1 and 2', 'Units 1 to 3'])
})
ok('the shape of the screen picks one page, two, or a scroll', () => {
  assert.equal(core.boxFor(390, 844).mode, 'one')
  assert.equal(core.boxFor(1366, 768).mode, 'two')
  assert.equal(core.boxFor(844, 390).mode, 'scroll')
  assert.equal(core.boxFor(820, 1180).mode, 'one')
})
ok('no page is ever wider or taller than its place, on any screen', () => {
  for (let W = 300; W <= 2560; W += 113) {
    for (let H = 280; H <= 1600; H += 97) {
      const box = core.boxFor(W, H)
      for (const p of [1, 5, 9, 40]) {
        const { S, vis, h } = core.sizeOf(p, box, paid)
        const f = core.faceOf(p, box, paid)
        assert.ok(vis <= (box.mode === 'two' ? W / 2 : W) + 0.01, `${W}x${H} page ${p}: ${vis} wide`)
        if (box.mode !== 'scroll') assert.ok(h <= H + 0.01)
        // The words are never cut: at most the plain margin each side goes.
        assert.ok((S - vis) / 2 / S <= core.TRIM + 1e-9, `${W}x${H} page ${p}: too much of the side is cut`)
        assert.ok(f.body.top >= 0 && f.body.top + f.body.height <= f.height - f.foot.height + 1.01, `${W}x${H} page ${p}: the body meets the foot`)
      }
    }
  }
})
ok('the place is kept for one reader and one book', () => {
  const kept = new Map()
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  core.writePlace('a', 'b', 12, storage)
  assert.equal(core.readPlace('a', 'b', storage), 12)
  assert.equal(core.readPlace('other', 'b', storage), null)
  assert.equal(core.readPlace('a', 'b', { getItem: () => { throw new Error('shut') } }), null)
})

console.log(`teacher books, on the screen: ${checks} checks passed`)
