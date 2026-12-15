// node src/features/notes/reader/mathBlocksCore.test.js
import assert from 'node:assert/strict'
import {
  barCells, barFine, checkTypedFraction, combinedRows, cutApplies, fractionText, matchTypedHint,
} from './mathBlocksCore.js'
import { planNoteView, replacedBlockIds } from './readerCore.js'

let passed = 0
const test = (name, fn) => {
  try { fn(); passed += 1 } catch (err) { console.error(`✗ ${name}`); throw err }
}

const addBlock = {
  type: 'fractionbars',
  bars: [{ den: 3, shade: 2, prompt: '' }, { den: 4, shade: 3, prompt: '' }],
  cut: { to: 12, button: 'Cut', text: '' },
  combine: { mode: 'join', button: 'Join', text: '' },
}

test('a cut applies only when every bar divides it', () => {
  assert.equal(cutApplies(addBlock), true)
  assert.equal(cutApplies({ ...addBlock, cut: { to: 10 } }), false)
  assert.equal(cutApplies({ ...addBlock, cut: undefined }), false)
  assert.equal(barFine(addBlock, addBlock.bars[0], true), 12)
  assert.equal(barFine(addBlock, addBlock.bars[0], false), 3)
})

test('bar cells shade whole parts and keep the part lines after a cut', () => {
  const plain = barCells({ den: 4, fine: 4, count: 3 })
  assert.deepEqual(plain.map((c) => c.on), [true, true, true, false])
  assert.ok(plain.every((c) => !c.major))
  const cut = barCells({ den: 3, fine: 12, count: 2, cut: true })
  assert.equal(cut.length, 12)
  assert.equal(cut.filter((c) => c.on).length, 8)
  assert.deepEqual(cut.map((c, i) => (c.major ? i : -1)).filter((i) => i >= 0), [4, 8])
  const counted = barCells({ den: 4, fine: 4, count: 4, marks: { from: 5 } })
  assert.deepEqual(counted.map((c) => c.label), ['5', '6', '7', '8'])
})

test('2/3 + 3/4 put together fills one row of twelfths and 5 more', () => {
  const rows = combinedRows(addBlock, [2, 3])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].filter((c) => c.tone).length, 12)
  assert.equal(rows[1].filter((c) => c.tone).length, 5)
  assert.equal(rows[0].filter((c) => c.tone === 'a').length, 8)
})

test('take away and part mark the right pieces', () => {
  const sub = { bars: [{ den: 6, shade: 5 }, { den: 4, shade: 1 }], cut: { to: 12 }, combine: { mode: 'takeaway' } }
  const [row] = combinedRows(sub, [5, 1])
  assert.equal(row.filter((c) => c.tone).length, 10)
  assert.equal(row.filter((c) => c.mark === 'gone').length, 3)
  const part = { bars: [{ den: 4, shade: 3 }], cut: { to: 8 }, combine: { mode: 'part', count: 3 } }
  const [prow] = combinedRows(part, [3])
  assert.equal(prow.filter((c) => c.tone).length, 6)
  assert.equal(prow.filter((c) => c.mark === 'pick').length, 3)
  assert.deepEqual(combinedRows({ bars: [{ den: 4 }], combine: { mode: 'count' } }, [4]), [])
})

test('typed fractions are checked by value', () => {
  const ans = { num: 17, den: 20 }
  assert.equal(checkTypedFraction(ans, { num: 17, den: 20 }).result, 'exact')
  assert.equal(checkTypedFraction(ans, { num: 34, den: 40 }).result, 'equivalent')
  assert.equal(checkTypedFraction(ans, { num: 4, den: 9 }).result, 'wrong')
  assert.equal(checkTypedFraction(ans, { num: NaN, den: 20 }).result, 'empty')
  assert.equal(checkTypedFraction(ans, { num: 3, den: 0 }).result, 'empty')
  const simp = { num: 3, den: 5 }
  assert.equal(checkTypedFraction(simp, { num: 6, den: 10 }, { simplest: true }).result, 'notsimplest')
  assert.equal(checkTypedFraction(simp, { num: 3, den: 5 }, { simplest: true }).result, 'exact')
  const mixed = { whole: 4, num: 1, den: 6 }
  assert.equal(checkTypedFraction(mixed, { whole: 4, num: 1, den: 6 }).result, 'exact')
  assert.equal(checkTypedFraction(mixed, { whole: 3, num: 7, den: 6 }).result, 'equivalent')
  assert.equal(checkTypedFraction(mixed, { whole: 0, num: 25, den: 6 }).result, 'equivalent')
  assert.equal(checkTypedFraction(mixed, { whole: 3, num: 1, den: 6 }).result, 'wrong')
})

test('the hint matched to the mistake wins', () => {
  const hints = [{ den: 9, text: 'added bottoms' }, { num: 4, den: 20, text: 'top not changed' }, { den: 20, text: 'check tops' }]
  assert.equal(matchTypedHint(hints, { num: 4, den: 9 }), 'added bottoms')
  assert.equal(matchTypedHint(hints, { num: 4, den: 20 }), 'top not changed')
  assert.equal(matchTypedHint(hints, { num: 15, den: 20 }), 'check tops')
  assert.equal(matchTypedHint(hints, { num: 1, den: 2 }), '')
})

test('answers read back as fractions', () => {
  assert.equal(fractionText({ num: 3, den: 4 }), '3/4')
  assert.equal(fractionText({ whole: 2, num: 3, den: 4 }), '2 3/4')
  assert.equal(fractionText({ whole: 4, num: 0, den: 1 }), '4')
})

test('a block another block replaces is hidden; headings never are', () => {
  const blocks = [
    { id: 'h1', type: 'heading', level: 2, text: 'One' },
    { id: 'p1', type: 'practice', q: 'q', options: [] },
    { id: 't1', type: 'tryit', q: 'q', answer: { num: 1, den: 2 }, replaces: ['p1', 'h1'] },
  ]
  const ids = replacedBlockIds(blocks)
  assert.ok(ids.has('p1'))
  assert.ok(!ids.has('h1'))
  const view = planNoteView(blocks, 'learn')
  const shown = [...view.top, ...view.main, ...view.practice].map((e) => e.block.id)
  assert.ok(!shown.includes('p1'))
  assert.ok(shown.includes('t1'))
  assert.ok(shown.includes('h1'))
  assert.equal(view.maxStep, 1)
})

console.log(`✓ mathBlocksCore: ${passed} tests passed`)
