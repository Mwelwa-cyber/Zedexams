// node src/features/notes/reader/solidViewsCore.test.js
import assert from 'node:assert/strict'
import {
  SOLID_KEYS, VIEW_ANGLES, facePicture, flatPicture, getSolid, isoBuildSteps, isoPicture, projectPoint, sheet, sheetLayout, sheetSteps, viewBasis, viewOf,
} from './solidViewsCore.js'
import { coerceStudyBlocks, studyBlockSchema } from '../lib/studySchema.js'
import { newStudyBlock } from '../lib/studyBlocks.js'

let passed = 0
const test = (name, fn) => {
  try { fn(); passed += 1 } catch (err) { console.error(`✗ ${name}`); throw err }
}
/** "x1,y1>x2,y2" for every straight line, in a steady order. */
const straight = (lines) => lines.filter((l) => l.length === 2).map((l) => l.map((p) => p.join(',')).sort().join('>')).sort()
const see = (key, view) => {
  const s = getSolid(key)
  return viewOf(s, view, { hidden: s.hiddenIn.includes(view) })
}
const has = (lines, a, b) => straight(lines).includes([a.join(','), b.join(',')].sort().join('>'))

test('the L-shaped block: an L from the front, one line across the end, one across the plan', () => {
  assert.equal(see('lblock', 'front').solid.length, 6)
  assert.ok(has(see('lblock', 'end').solid, [0, 15], [30, 15]))
  assert.equal(see('lblock', 'end').solid.length, 5)
  assert.ok(has(see('lblock', 'plan').solid, [20, 0], [20, 30]))
  for (const v of ['front', 'end', 'plan']) assert.equal(see('lblock', v).dashed.length, 0)
})

test('hidden detail: the tunnel and the hole in the bridge block', () => {
  assert.deepEqual(straight(see('bridge', 'front').dashed), ['27,20>27,40', '43,20>43,40'])
  assert.deepEqual(straight(see('bridge', 'end').dashed), ['0,20>40,20', '12,20>12,40', '28,20>28,40'])
  assert.deepEqual(straight(see('bridge', 'plan').dashed), ['20,0>20,40', '50,0>50,40'])
  // From above the hole is open, so its circle is an outline.
  assert.equal(see('bridge', 'plan').solid.filter((l) => l.length > 2).length, 1)
})

test('the F-shaped block: three lines across the end view, a dashed one in the plan', () => {
  const end = see('fblock', 'end')
  for (const z of [14, 26, 38]) assert.ok(has(end.solid, [0, z], [12, z]), `line at ${z}`)
  assert.deepEqual(straight(see('fblock', 'plan').dashed), ['12,0>12,12'])
})

test('a house: roof wider than the walls, a gable at the end, walls dashed in the plan', () => {
  const plan = see('house', 'plan')
  assert.ok(has(plan.solid, [-5, 25], [95, 25]), 'the ridge')
  assert.deepEqual(straight(plan.dashed), ['0,0>0,50', '0,0>90,0', '0,50>90,50', '90,0>90,50'])
  assert.ok(see('house', 'end').solid.some((l) => l.some((p) => p[0] === 25 && p[1] === 45)), 'the top of the gable')
  assert.equal(see('house', 'front').dashed.length, 0)
  assert.equal(see('leanto', 'plan').solid.length, 4, 'a one-slope roof has no ridge')
})

test('a round hut is a circle from above and the same from the front and the end', () => {
  assert.equal(see('hut', 'plan').solid.length, 1)
  assert.deepEqual(straight(see('hut', 'front').solid), straight(see('hut', 'end').solid))
})

test('isometric: upright edges upright, the others at 30°, and all in true length', () => {
  const b = viewBasis(VIEW_ANGLES.iso)
  const o = projectPoint([0, 0, 0], b)
  const to = (p) => { const q = projectPoint(p, b); return [q[0] - o[0], q[1] - o[1]] }
  const [x, y, z] = [to([10, 0, 0]), to([0, 10, 0]), to([0, 0, 10])]
  const deg = (v) => (Math.atan2(v[1], v[0]) * 180) / Math.PI
  assert.ok(Math.abs(deg(x) + 30) < 1e-6 && Math.abs(deg(y) - 30) < 1e-6 && Math.abs(deg(z) - 90) < 1e-6)
  for (const v of [x, y, z]) assert.ok(Math.abs(Math.hypot(...v) - 10) < 1e-6)
})

test('nothing drawn or written runs off the edge of its paper', () => {
  // A letter is about 0.6 of its size wide. Lined paper on a phone has no room to spare.
  const check = (what, { viewBox: [x, y, w, h], font }, shapes) => {
    for (const s of shapes) {
      const pts = []
      if (s.k === 'text') {
        const size = s.cls.startsWith('letter') ? font * 1.35 : font
        const [a, half] = [((s.rot || 0) * Math.PI) / 180, String(s.s).length * size * 0.3]
        for (const e of [-half, half]) pts.push([s.x + e * Math.cos(a), s.y + e * Math.sin(a)])
      } else if (!s.d.includes('A')) {
        const n = s.d.match(/-?\d+(\.\d+)?/g).map(Number)
        for (let i = 0; i < n.length; i += 2) pts.push([n[i], n[i + 1]])
      }
      for (const [px, py] of pts) assert.ok(px > x && px < x + w && py > y && py < y + h, `${what}: ${s.s || s.cls || s.tone} is cut off`)
    }
  }
  for (const key of SOLID_KEYS) {
    const solid = getSolid(key)
    for (const opts of [{ arrows: ['F', 'E', 'P'] }, { dims: true, letters: true }]) { const p = isoPicture(solid, opts); check(`${key} isometric`, p, p.shapes) }
    for (const front of ['left', 'right']) { const p = facePicture(solid, { front }); check(`${key} faces`, p, p.shapes) }
    for (const angle of ['first', 'third']) { const p = sheet(solid, angle); check(`${key} ${angle} angle`, p, Object.values(p.layers).flat()) }
  }
  const b = isoBuildSteps()
  check('isometric box', b, b.steps.flatMap((s) => s.shapes))
})

test('the front face is the one arrow F points at, on either side', () => {
  const roles = (front) => Object.fromEntries(facePicture(getSolid('box'), { front }).faces.map((f) => [f.side, f.role]))
  assert.deepEqual(roles('left'), { left: 'front', right: 'end', top: 'plan' })
  assert.deepEqual(roles('right'), { left: 'end', right: 'front', top: 'plan' })
  assert.equal(facePicture(getSolid('lblock')).faces.filter((f) => f.role === 'plan').length, 2)
})

test('first angle flips the views, third angle keeps them on their own side', () => {
  for (const key of SOLID_KEYS) {
    const s = getSolid(key)
    const first = sheetLayout(s, 'first')
    const third = sheetLayout(s, 'third')
    assert.ok(first.planY(first.y1) < first.z0 && first.endX(first.y1) < first.x0, `${key} first angle`)
    assert.ok(third.planY(third.y0) > third.z1 && third.endX(third.y0) > third.x1, `${key} third angle`)
    // The 45° line really carries the width: every depth meets it.
    for (const at of [first, third]) for (const y of [at.y0, at.y1]) {
      assert.ok(Math.abs((at.endX(y) - at.corner[0]) - (at.planY(y) - at.corner[1])) < 1e-9, `${key} 45° line`)
    }
  }
})

test('the three views agree on every size', () => {
  for (const key of SOLID_KEYS) {
    const [f, e, p] = ['front', 'end', 'plan'].map((v) => see(key, v).box)
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${key} ${what}: ${a} and ${b}`)
    near(f.x0, p.x0, 'length'); near(f.x1, p.x1, 'length')
    near(f.y0, e.y0, 'height'); near(f.y1, e.y1, 'height')
    near(e.x0, p.y0, 'width'); near(e.x1, p.y1, 'width')
  }
})

test('every solid draws in every picture without a broken number', () => {
  for (const key of SOLID_KEYS) {
    const s = getSolid(key)
    const all = [isoPicture(s, { dims: true, letters: true }), isoPicture(s, { arrows: ['F', 'E', 'P'], ground: true }),
      ...['front', 'end', 'plan'].map((v) => flatPicture(s, v, { mirror: true })), sheet(s, 'first'), sheet(s, 'third')]
    assert.ok(!/NaN|Infinity|undefined/.test(JSON.stringify(all.map((a) => ({ ...a, views: 0 })))), key)
  }
  assert.ok(!/NaN/.test(JSON.stringify(isoBuildSteps(60, 30, 40))))
})

test('hidden detail is a step only where there is some, and can be switched off', () => {
  const says = (k) => sheetSteps(getSolid(k), 'third').map((s) => s.say).join(' ')
  assert.ok(says('bridge').includes('hidden detail'))
  assert.ok(!says('lblock').includes('hidden detail'))
  assert.equal(sheet(getSolid('house2'), 'third').hasHidden, false)
  assert.equal(getSolid('no-such-solid'), null)
  assert.equal(getSolid('toString'), null)
})

test('the block is valid, and a bad one is dropped', () => {
  assert.ok(studyBlockSchema.safeParse(newStudyBlock('viewslab')).success)
  assert.equal(coerceStudyBlocks([{ type: 'viewslab', mode: 'spin', solid: 'box' }]).length, 0)
  assert.equal(coerceStudyBlocks([{ type: 'viewslab', mode: 'spot', solid: 'box', view: 'end', options: [] }]).length, 0)
})

console.log(`solidViewsCore: ${passed} tests passed`)
