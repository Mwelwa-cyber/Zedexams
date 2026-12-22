/** Plain node tests for calcCore: `node src/features/notes/reader/calcCore.test.js`. */
import assert from 'node:assert/strict'
import { CALC_KEYS, START_PATHS, calcLayout, newCalc, nextKey, press, pressAll, showNumber, shown, sumDone, sumLine } from './calcCore.js'
import { coerceStudyBlocks, studyBlockSchema } from '../lib/studySchema.js'
import { newStudyBlock } from '../lib/studyBlocks.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`) }
/** "25+30=" with names in braces for the special keys: "25{SQRT}". */
const keys = (s) => [...s.matchAll(/\{(.+?)\}|(.)/g)].map((m) => m[1] || m[2])
const run = (s, type) => pressAll(newCalc(type), keys(s))
const ans = (s, type) => shown(run(s, type))

test('the four operations, with the sums in the books', () => {
  assert.equal(ans('25+30='), '55')
  assert.equal(ans('220-38='), '182')
  assert.equal(ans('12*12='), '144')
  assert.equal(ans('100/2='), '50')
  assert.equal(ans('23+26='), '49')
  assert.equal(ans('255-44='), '211')
  assert.equal(ans('255*6='), '1530')
  assert.equal(ans('75/15='), '5')
  assert.equal(ans('349+722='), '1071')
  assert.equal(ans('95763*3456='), '330956928')
  assert.equal(ans('370+69+727+33+419+4='), '1622')
})

test('a long decimal answer fits the display', () => {
  assert.equal(ans('7569/98='), '77.2346938776')
  assert.equal(ans('984676/564='), '1745.87943262')
  assert.equal(ans('.1+.2='), '0.3')
})

test('standard works left to right, scientific multiplies first', () => {
  assert.equal(ans('2+3*4='), '20')
  assert.equal(ans('2+3*4=', 'scientific'), '14')
  assert.equal(ans('6*4+12/4-4*5='), '25')
  assert.equal(ans('6*4+12/4-4*5=', 'scientific'), '7')
  assert.equal(ans('(2+3)*4=', 'scientific'), '20')
  assert.equal(ans('2*(3+4)=', 'scientific'), '14')
  assert.equal(sumLine(run('(2+3)*4=', 'scientific')), '( 2 + 3 ) * 4 =')
})

test('squares, cubes and roots, with the words the book shows', () => {
  assert.equal(ans('25{SQRT}'), '5')
  assert.equal(sumLine(run('25{SQRT}')), 'sqrt(25)')
  assert.equal(ans('5{SQR}', 'scientific'), '25')
  assert.equal(ans('8{CBRT}', 'scientific'), '2')
  assert.equal(ans('8{CBRT}=', 'scientific'), '2')
  assert.equal(ans('3{CUBE}', 'scientific'), '27')
  assert.equal(sumLine(run('3{CUBE}', 'scientific')), 'cube(3)')
  for (const [n, r] of [[64, 4], [125, 5], [216, 6]]) assert.equal(ans(`${n}{CBRT}`, 'scientific'), String(r))
  for (const [n, c] of [[8, 512], [14, 2744], [23, 12167]]) assert.equal(ans(`${n}{CUBE}`, 'scientific'), String(c))
  assert.equal(ans('9{SQRT}+16{SQRT}='), '7')
  assert.equal(ans('3{CUBE}'), '3', 'the standard calculator has no cube key')
})

test('percentages both ways', () => {
  assert.equal(ans('5/10{PCT}'), '50')
  assert.equal(ans('5/10{PCT}='), '50')
  assert.equal(ans('32/40=*100='), '80')
  assert.equal(ans('200*15{PCT}'), '30')
  assert.equal(ans('200+10{PCT}='), '220')
  assert.equal(ans('200-10{PCT}='), '180')
  assert.equal(ans('7/25*100='), '28')
})

test('C clears the sum, CE clears only the last number, backspace one figure', () => {
  assert.equal(ans('23+62{CE}26='), '49')
  assert.equal(ans('23+62{C}26='), '26')
  assert.equal(ans('237{BS}+26='), '49')
  assert.equal(shown(pressAll(newCalc(), ['5', 'C'])), '0')
})

test('a second sign replaces the first', () => {
  assert.equal(ans('9+-4='), '5')
  assert.equal(ans('9+*4='), '36')
})

test('memory keeps a number through C', () => {
  assert.equal(ans('12*3={M+}{C}5*4={M+}{MR}'), '56')
  assert.equal(ans('7{MS}{C}{MR}'), '7')
  assert.equal(ans('7{MS}{MC}{C}{MR}'), '0')
  assert.equal(ans('9{M+}{C}4{M-}{MRC}'), '5')
  assert.equal(pressAll(newCalc(), keys('9{M+}{MRC}{MRC}')).mem, 0)
})

test('impossible sums say so and the next number starts afresh', () => {
  assert.equal(ans('5/0='), 'Cannot divide by zero')
  assert.equal(ans('9{SIGN}{SQRT}'), 'Invalid input')
  assert.equal(ans('5/0=7+1='), '8')
  assert.equal(ans('5/0={C}'), '0')
})

test('= again repeats the last step, and a new number starts a new sum', () => {
  assert.equal(ans('5+3=='), '11')
  assert.equal(ans('5+3=4*2='), '8')
  assert.equal(ans('5+3=*2='), '16')
})

test('the display never overflows and pressing never changes the old state', () => {
  const s = run('123456789012345')
  assert.equal(shown(s), '123456789012')
  const before = JSON.stringify(s)
  press(s, '+')
  assert.equal(JSON.stringify(s), before)
  assert.ok(showNumber(1e20).length <= 16)
  assert.equal(showNumber(NaN), 'Error')
})

test('a sum counts only when the calculator worked it out', () => {
  const task = { keys: keys('25+30='), answer: 55 }
  assert.ok(!sumDone(run('55'), task))
  assert.ok(!sumDone(run('55='), task))
  assert.ok(!sumDone(run('25+30'), task))
  assert.ok(sumDone(run('25+30='), task))
  assert.ok(sumDone(run('30+25='), task))
  assert.ok(!sumDone(run('11*5='), task))
  assert.ok(sumDone(run('25{SQRT}'), { keys: keys('25{SQRT}'), answer: 5 }))
})

test('the shown way gives the next key, and none once the learner leaves it', () => {
  const way = keys('25+30=')
  assert.equal(nextKey(newCalc(), way), '2')
  assert.equal(nextKey(run('25'), way), '+')
  assert.equal(nextKey(run('26'), way), null)
  assert.equal(nextKey(run('25+30='), way), null)
  assert.equal(nextKey(press(run('26'), 'C'), way), '2')
})

test('every key on each layout is a real key, and none is there twice', () => {
  for (const [look, type] of [['pocket', 'standard'], ['computer', 'standard'], ['computer', 'scientific']]) {
    const { keys: list } = calcLayout(look, type)
    assert.equal(new Set(list).size, list.length)
    for (const k of list) assert.ok(CALC_KEYS[k], k)
    for (const k of ['+', '-', '*', '/', '=', 'C', 'CE', '.']) assert.ok(list.includes(k), `${look} has no ${k}`)
  }
})

test('every screen on the way to the calculator has one right thing to click', () => {
  for (const p of Object.values(START_PATHS)) {
    for (const s of p.screens) {
      assert.equal(s.items.filter((i) => i.go).length, 1)
      for (const i of s.items) assert.ok(i.go || i.hint, `${i.t} has no hint`)
    }
  }
})

test('the block passes the note schema, and a broken one is dropped', () => {
  assert.ok(studyBlockSchema.safeParse(newStudyBlock('calclab')).success)
  assert.equal(coerceStudyBlocks([{ type: 'calclab', mode: 'fly' }]).length, 0)
  assert.equal(coerceStudyBlocks([{ type: 'calclab', mode: 'keys', asks: [] }]).length, 0)
  assert.equal(coerceStudyBlocks([{ type: 'calclab', mode: 'use', tasks: [{ do: 'sum', q: 'Add', keys: [], answer: 1 }] }]).length, 0)
})

console.log(`\ncalcCore: ${passed} tests passed`)
