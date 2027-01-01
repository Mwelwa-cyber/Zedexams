/** test:teacher-books-core: units, the lock as it is drawn, and the size of a page. */
import assert from 'node:assert/strict'
import * as core from './bookCore.js'
import { pickPages } from './pickPages.js'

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
// A made-up workbook: its cover before page 1, units that are not 1, 2, 3, and notes at the end.
const workbook = (whole) => ({
  id: 'w', kind: 'workbook', title: 'A workbook', pages: 24, numbered: 20, add: 2, whole, freeTo: whole ? 24 : 6,
  shape: { ratio: 1.4, foot: 0.93, trim: 0.05 }, topics: [{ n: 1, colour: '' }],
  units: [
    { n: 1, word: 'Week', title: 'One', topic: 1, from: 1, to: 10, headings: [[1, 'First work']] },
    { n: 4, title: 'Four', topic: 1, from: 11, to: 20, headings: [] },
    { n: 90, title: 'Notes for the teacher', plain: true, topic: 1, from: 21, to: 24, headings: [] },
  ],
})
ok('a workbook says the number printed on the page, and none for the notes', () => {
  const w = workbook(true)
  assert.equal(core.numberOf(w, 1), 3)
  assert.equal(core.numberOf(w, 21), '')
  assert.equal(core.lastNumberOf(w), 22)
  assert.equal(core.pagesText(w, [1, 2]), 'Pages 3 and 4')
  assert.equal(core.pagesText(w, [21, 22]), 'Notes for the teacher')
  assert.equal(core.numberOf(paid, 7), 7)
  assert.equal(core.lastNumberOf(paid), 40)
})
ok('a workbook: names, neighbours, and page 1 is no cover', () => {
  const w = workbook(true)
  assert.deepEqual(w.units.map(core.nameOf), ['Week 1: One', 'Unit 4: Four', 'Notes for the teacher'])
  assert.equal(core.besideOf(w, w.units[0], 1).n, 4)
  assert.equal(core.besideOf(w, w.units[0], -1), null)
  assert.equal(core.besideOf(paid, core.frontOf(paid), 1).n, 1)
  assert.equal(core.isCover(w, 1), false)
  assert.equal(core.headingAt(w, 1), 'First work')
  assert.equal(core.headingAt(w, 24), 'Notes for the teacher')
})
ok('a workbook: the free pages end inside a unit, and nothing past them is drawn or asked for', () => {
  const w = workbook(false)
  const sheets = core.sheetsOf(w, w.units[0], 'one')
  assert.deepEqual(sheets.flat(), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(core.sheetsOf(w, w.units[1], 'one'), [])
  for (let at = 0; at <= sheets.length; at += 1) assert.ok(core.pagesToLoad(sheets, at).every((p) => p <= 6))
  assert.equal(core.lastOpenOf(w, w.units[0]), 6)
  assert.equal(core.lastOpenOf(unpaid, unpaid.units[0]), 14)
})
ok('a workbook opens on its front cover, alone on its sheet, and the numbers stay as printed', () => {
  const w = workbook(true)
  assert.equal(core.pageFrom(null, w), 0)
  assert.equal(core.pageFrom('0', w), 0)
  assert.equal(core.pageFrom('5', w), 5)
  assert.equal(core.pageFrom('99', w), 24)
  assert.equal(core.pageFrom('0', paid), 1)
  assert.deepEqual(core.sheetsOf(w, w.units[0], 'two').slice(0, 3), [[0], [1, 2], [3, 4]])
  assert.deepEqual(core.sheetsOf(w, w.units[1], 'two')[0], [11, 12])
  assert.equal(core.unitAt(w, 0).n, 1)
  assert.deepEqual([core.isCover(w, 0), core.isCover(w, 24)], [true, false])
  assert.equal(core.isLocked(workbook(false), 0), false)
  assert.equal(core.headingAt(w, 0), 'Front cover')
  assert.equal(core.pagesText(w, [0]), 'Front cover')
  assert.equal(core.numberOf(w, 0), '')
  assert.deepEqual([core.startOf(w, w.units[0]), core.startOf(w, w.units[1]), core.startOf(paid, paid.units[0])], [0, 11, paid.units[0].from])
})
ok("a workbook's cover is drawn whole on every screen", () => {
  const w = workbook(true)
  for (const [W, H] of [[360, 740], [390, 844], [820, 1180], [844, 390], [1366, 768]]) {
    const f = core.faceOf(0, core.boxFor(W, H), w)
    assert.equal(f.foot.height, 0)
    assert.ok(Math.abs(f.body.height - f.picture[1]) < 0.01, `${W}x${H}: in one piece`)
    assert.ok(f.width <= W + 0.01 && f.picture[0] <= f.width + 0.01, `${W}x${H}: not cut at the sides`)
    assert.ok(f.body.top >= 0 && f.body.top + f.body.height <= f.height + 0.01, `${W}x${H}: not cut above or below`)
  }
})
ok("a workbook's page is drawn by its own shape, and its foot meets its body", () => {
  const w = workbook(true)
  const f = core.faceOf(5, core.boxFor(390, 844), w)
  assert.ok(Math.abs(f.picture[0] * 0.9 - 390) < 0.01)
  assert.ok(Math.abs(f.picture[1] / f.picture[0] - 1.4) < 1e-9)
  assert.ok(f.body.top + f.body.height <= f.height - f.foot.height + 0.01)
})
ok('the shelf puts each workbook under its book, the early ones apart, and loses none', () => {
  const w = (id, more) => ({ id, kind: 'workbook', term: 1, ...more })
  const list = [{ id: 'b' }, w('m', { goesWith: 'b' }), w('s', { goesWith: 'b', term: 2 }), w('e', { section: 'early-childhood' }), w('x', { goesWith: 'gone' })]
  const { books, early, others } = core.shelfOf(list)
  assert.deepEqual(books[0].workbooks.map((x) => x.id), ['m', 's'])
  assert.deepEqual([early, others].map((l) => l.map((x) => x.id)), [['e'], ['x']])
  assert.deepEqual(core.termsOf(books[0].workbooks).map((t) => t.term), [1, 2])
  assert.equal(core.unitsText([1, 4, 22]), 'Units 1, 4 and 22')
  assert.equal(core.unitsText([7]), 'Unit 7')
})
ok('search ideas are the open units of the book, short titles only', () => {
  assert.deepEqual(core.searchIdeas(paid), ['Made-up 1', 'Made-up 2', 'Made-up 3'])
  assert.deepEqual(core.searchIdeas(unpaid), ['Made-up 1'], 'a locked unit is not offered')
  const long = { ...paid, units: [{ ...paid.units[0], title: 'A very long unit title that wraps' }, paid.units[1], { ...paid.units[2], title: 'made-up 2' }] }
  assert.deepEqual(core.searchIdeas(long), ['Made-up 2'])
  assert.deepEqual(core.searchIdeas(paid, 2), ['Made-up 1', 'Made-up 2'])
  assert.deepEqual(core.searchIdeas(null), [])
})
ok('the shelf knows each grade and class, in its own order', () => {
  const list = [
    { id: 'grade-3-maths-science' }, { id: 'w1', kind: 'workbook', goesWith: 'grade-3-maths-science' },
    { id: 'e1', kind: 'workbook', className: 'Nursery One' }, { id: 'e2', kind: 'workbook', className: 'Nursery Two' },
    { id: 'e3', kind: 'workbook', className: 'Nursery One' }, { id: 'made-up' },
  ]
  assert.equal(core.classOf(list[1]), 'Grade 3')
  assert.equal(core.classOf(list[5]), '')
  assert.deepEqual(core.classesOf(list), ['Grade 3', 'Nursery One', 'Nursery Two'])
  assert.deepEqual(core.byClass(list.slice(2, 5)).map((c) => [c.name, c.workbooks.map((w) => w.id)]), [['Nursery One', ['e1', 'e3']], ['Nursery Two', ['e2']]])
})
// Loose worksheets: 9 of them under 3 topics.
const sheets = (whole) => ({
  id: 's', kind: 'workbook', worksheets: 9, title: 'Sheets', pages: 9, numbered: 9, whole, freeTo: whole ? 9 : 4, topics: [{ n: 1, title: '', colour: '' }],
  units: [1, 4, 7].map((from, i) => ({ n: i + 1, word: 'Topic', title: `Made-up ${i + 1}`, topic: 1, from, to: from + 2, headings: [[from, `Sheet ${from}`]] })),
})
ok('worksheets have no cover: they begin at sheet 1 and end at the last', () => {
  const s = sheets(true)
  assert.deepEqual([core.isWorksheets(s), core.isWorksheets(workbook(true)), core.isWorksheets(paid)], [true, false, false])
  assert.deepEqual([core.firstPageOf(s), core.startOf(s, s.units[0]), core.pageFrom(null, s), core.pageFrom('0', s)], [1, 1, 1, 1])
  assert.deepEqual([0, 1, 9].map((p) => core.isCover(s, p)), [false, false, false])
  assert.deepEqual(core.sheetsOf(s, s.units[0], 'one'), [[1], [2], [3]])
  assert.deepEqual(core.sheetsOf(sheets(false), s.units[1], 'one'), [[4]])
  assert.deepEqual([core.pagesText(s, [4]), core.pagesText(s, [4, 5]), core.nameOf(s.units[1])], ['Sheet 4', 'Sheets 4 and 5', 'Topic 2: Made-up 2'])
  assert.deepEqual([core.kindName(s), core.kindName(workbook(true))], ['worksheets', 'workbook'])
})
ok('the picked worksheets come as a file of those pages only, in the order asked for', () => {
  const text = (bytes) => new TextDecoder('latin1').decode(bytes)
  const whole = new TextEncoder().encode('%PDF-1.4\nmade-up\nstartxref\n8\n%%EOF\n')
  const inFile = { kids: [3, 5, 8, 9], pages: 20, root: 19, size: 21, xref: 8 }
  const out = pickPages(whole, inFile, [2, 4])
  assert.equal(text(out.slice(0, whole.length)), text(whole), 'the file itself is left as it is')
  const said = text(out)
  assert.match(said, /20 0 obj\n<< \/Type \/Pages \/Count 2 \/Kids \[ 5 0 R 9 0 R \] >>/)
  // Every place it names is where the thing is.
  const table = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(said)[1])
  assert.ok(said.slice(table).startsWith('xref\n0 1\n0000000000 65535 f \n20 1\n'))
  assert.ok(said.slice(Number(/20 1\n(\d{10}) 00000 n \n/.exec(said)[1])).startsWith('20 0 obj'))
  assert.match(said, /trailer\n<< \/Size 21 \/Root 19 0 R \/Prev 8 >>/)
  for (const bad of [[], [0], [5], [1, 7]]) assert.throws(() => pickPages(whole, inFile, bad))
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
ok('the last three books opened are kept, newest first, one reader apart from another', () => {
  const kept = new Map()
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  for (const id of ['a', 'b', 'c', 'a', 'd']) core.writePlace('u1', id, 5, store)
  assert.deepEqual(core.readRecent('u1', store), ['d', 'a', 'c'])
  assert.deepEqual(core.readRecent('u2', store), [])
  kept.set('zedexams:book-recent:u3', 'not a list')
  assert.deepEqual(core.readRecent('u3', store), [])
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
