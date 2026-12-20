/**
 * Tests for Label It, the Grade 7 labelling game:
 *   - the diagrams (src/data/labelDiagramBank.js) are complete, every map box
 *     points at a real place in the Know Zambia datasets, every picture file
 *     exists, and every question's answer is one of its options
 *   - the map questions' answers agree with the map that is drawn
 *   - the rules in src/features/games/lib/labelItCore.js: placing a name,
 *     taking it back, marking, and what a round scores
 *   - the boxes on a phone: laid out as the CSS lays them out, for pictures
 *     280px (a 320px phone) to 580px wide, no two boxes overlap, none leaves
 *     the picture, and every name fits every box.
 *
 * Run: node scripts/test-label-it.mjs
 * Plain node script, throws on assertion failure — repo test convention.
 */
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LABEL_DIAGRAMS, MAP_VIEWBOX } from '../src/data/labelDiagramBank.js'
import { ZAMBIA_FACTS, ZAMBIA_PHYSICAL, ZAMBIA_PROVINCES_GEO } from '../src/data/zambiaGeography.js'
import {
  POINTS_PER_ANSWER,
  SLOT,
  allPlaced,
  bankOrder,
  boxPercent,
  clearSlot,
  compassDirection,
  diagramProblems,
  featurePoint,
  mapLayers,
  chooserProgress,
  cleanStars,
  markPlacement,
  readDone,
  subjectTag,
  placeLabel,
  roundResult,
  slotLayout,
  starsFor,
  textEm,
  unplacedItems,
} from '../src/features/games/lib/labelItCore.js'

const DATA = { geo: ZAMBIA_PROVINCES_GEO, facts: ZAMBIA_FACTS, physical: ZAMBIA_PHYSICAL }
const PUBLIC = fileURLToPath(new URL('../public', import.meta.url))

let passed = 0
function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
  passed++
}

/* ── the diagrams ──────────────────────────────────────────────── */

assert(LABEL_DIAGRAMS.length >= 3, 'there are at least three diagrams to choose from')
assert(new Set(LABEL_DIAGRAMS.map((d) => d.id)).size === LABEL_DIAGRAMS.length, 'diagram ids are unique')
for (const d of LABEL_DIAGRAMS) {
  const problems = diagramProblems(d, DATA)
  assert(problems.length === 0, `${d.id}: ${problems.join('; ')}`)
  if (d.kind === 'picture') {
    assert(existsSync(PUBLIC + d.src), `${d.id}: ${d.src} is not in public/`)
    for (const item of d.items) {
      assert(item.x > 0.05 && item.x < 0.95, `${d.id}: "${item.label}" box would hang off the side`)
    }
  }
}

const map = LABEL_DIAGRAMS.find((d) => d.kind === 'map')
assert(map, 'one diagram is the map of Zambia')
// Every box stays inside the drawn map, so none is cut off on a phone.
for (const item of map.items) {
  const { left, top } = boxPercent(item.box, MAP_VIEWBOX)
  const half = (map.boxWidth || 22) / 2
  assert(left - half >= 0 && left + half <= 100, `map box "${item.label}" runs off the side (${left}%)`)
  assert(top > 3 && top < 97, `map box "${item.label}" runs off the top or bottom (${top}%)`)
}
// Every place the boxes point at is inside the map's own drawing area.
for (const item of map.items) {
  const [x, y] = featurePoint(item.at, DATA)
  assert(x >= MAP_VIEWBOX.x && x <= MAP_VIEWBOX.x + MAP_VIEWBOX.w, `"${item.label}" is off the map sideways`)
  assert(y >= MAP_VIEWBOX.y && y <= MAP_VIEWBOX.y + MAP_VIEWBOX.h, `"${item.label}" is off the map up or down`)
}

/* ── the boxes fit on a phone ──────────────────────────────────── */

// A picture's real size, read from its PNG or JPEG header.
function imageSize(file) {
  const b = readFileSync(file)
  if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  let i = 2
  while (i < b.length) {
    const marker = b[i + 1]
    const len = b.readUInt16BE(i + 2)
    // SOF0–SOF15, less DHT (C4), JPG (C8) and DAC (CC), hold the size.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) }
    }
    i += 2 + len
  }
  throw new Error(`no size in ${file}`)
}

// The pixel sizes in gamesProto.css that slotLayout counts on.
const css = readFileSync(new URL('../src/features/games/gamesProto.css', import.meta.url), 'utf8')
const slotRule = css.match(/\.lhx-li-slot \{([^}]*)\}/)?.[1] || ''
const markRule = css.match(/\.lhx-li-mark \{([^}]*)\}/)?.[1] || ''
assert(slotRule.includes(`border: ${SLOT.border}px dashed`), 'the box border in the CSS is SLOT.border')
assert(slotRule.includes(`padding: 0 ${SLOT.padX}px;`), 'the box padding in the CSS is SLOT.padX')
assert(slotRule.includes(`line-height: ${SLOT.lineHeight};`), 'the box line height in the CSS is SLOT.lineHeight')
assert(!/min-height|transform/.test(slotRule), 'a box has no min-height or centring transform of its own')
assert(markRule.includes(`width: ${SLOT.mark}px; height: ${SLOT.mark}px;`), 'the ✓ / ✗ disc in the CSS is SLOT.mark')
assert(css.includes(`.lhx-li-slot.mark-left .lhx-li-mark { right: calc(100% + ${SLOT.border + SLOT.markGap}px); }`), 'the disc sits SLOT.markGap from the box')
assert(/\.lhx-li-fig \{[^}]*container-type: inline-size;/.test(css), 'the picture is the container the text is sized against')

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (r, W, H) => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H
// Lines a browser needs for `label` in a box `inner` px wide: it breaks only at a space.
function linesNeeded(label, fontPx, inner) {
  const fits = (text) => textEm(text) * SLOT.textSafety * fontPx <= inner
  let lines = 1
  let line = ''
  for (const word of label.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (fits(next)) line = next
    else if (!line || !fits(word)) return Infinity
    else {
      lines += 1
      line = word
    }
  }
  return lines
}

for (const d of LABEL_DIAGRAMS) {
  let aspect = MAP_VIEWBOX.h / MAP_VIEWBOX.w
  if (d.kind === 'picture') {
    const real = imageSize(PUBLIC + d.src)
    assert(real.width === d.width && real.height === d.height, `${d.id}: the bank says ${d.width}×${d.height}, the picture is ${real.width}×${real.height}`)
    aspect = real.height / real.width
  }
  const layout = slotLayout(d, MAP_VIEWBOX)
  for (let W = SLOT.refWidth; W <= 580; W += 2) {
    const H = W * aspect
    const fontPx = Math.min(SLOT.maxFont, (layout.font / 100) * W)
    const w = (layout.width / 100) * W
    const h = Math.min((layout.height / 100) * H, SLOT.maxHeight)
    const inner = w - 2 * (SLOT.border + SLOT.padX)
    const at = `${d.id} at ${W}px`
    assert(fontPx >= 8, `${at}: the names are ${fontPx.toFixed(1)}px, too small to read`)
    const rects = d.items.map((item) => {
      const box = layout.boxes[item.id]
      const r = { id: item.id, x: (box.left / 100) * W, y: (box.middle / 100) * H - h / 2, w, h }
      const mx = box.markSide === 'left' ? r.x - SLOT.markGap - SLOT.mark : r.x + w + SLOT.markGap
      r.mark = { x: mx, y: r.y + h / 2 - SLOT.mark / 2, w: SLOT.mark, h: SLOT.mark }
      return r
    })
    for (const r of rects) {
      assert(inside(r, W, H), `${at}: box "${r.id}" leaves the picture`)
      assert(inside(r.mark, W, H), `${at}: the ✓ / ✗ beside "${r.id}" leaves the picture`)
      for (const o of rects) {
        if (o === r) continue
        assert(!overlaps(r, o), `${at}: boxes "${r.id}" and "${o.id}" overlap`)
        assert(!overlaps(r.mark, o), `${at}: the ✓ / ✗ beside "${r.id}" covers box "${o.id}"`)
      }
    }
    // A learner can put any name in any box, so every name must fit every box.
    for (const item of d.items) {
      const lines = linesNeeded(item.label, fontPx, inner)
      assert(lines <= layout.lines, `${at}: "${item.label}" does not fit a box (${inner.toFixed(1)}px inside, ${fontPx.toFixed(1)}px text)`)
      assert(lines * SLOT.lineHeight * fontPx + 2 * SLOT.border <= h, `${at}: "${item.label}" is taller than its box`)
    }
  }
}

/* ── the map questions agree with the map ──────────────────────── */

const letter = (L) => featurePoint(map.letters.find((l) => l.letter === L).at, DATA)
const question = (id) => map.questions.find((q) => q.id === id)
assert(map.letters.map((l) => l.letter).join('') === 'PCLM', 'the map shows the letters P, C, L and M')
assert(question('m_to_p').answer === compassDirection(letter('M'), letter('P')),
  `the direction from M to P is ${compassDirection(letter('M'), letter('P'))}, not ${question('m_to_p').answer}`)
// The letters name what the questions say they name.
assert(map.letters.find((l) => l.letter === 'P').at.lake === 'bangweulu', 'P marks Lake Bangweulu')
assert(map.letters.find((l) => l.letter === 'C').at.province === 'no', 'C marks Northern Province')
assert(map.letters.find((l) => l.letter === 'L').at.lake === 'kariba', 'L marks Lake Kariba')
assert(map.letters.find((l) => l.letter === 'M').at.falls === 'victoria', 'M marks the Victoria Falls')
// The ECZ-style questions say which paper they follow; our own say nothing.
const exam = map.questions.filter((q) => q.exam)
assert(exam.length >= 3, 'at least three questions follow the ECZ papers')
assert(map.questions.length - exam.length >= 2, 'at least two questions are our own')

/* ── compass ───────────────────────────────────────────────────── */

assert(compassDirection([0, 0], [0, -5]) === 'North', 'up the map is north')
assert(compassDirection([0, 0], [5, 0]) === 'East', 'right is east')
assert(compassDirection([0, 0], [-4, 4]) === 'South-west', 'down-left is south-west')
assert(compassDirection([0, 0], [1, -6]) === 'North', 'a little east of north is still north')

/* ── map layers ────────────────────────────────────────────────── */

const layers = mapLayers(DATA)
assert(layers.provinces.length === 10, 'the map draws all ten provinces')
assert(layers.lakes.some((l) => l.id === 'kariba') && layers.lakes.some((l) => l.id === 'bangweulu'), 'the map draws Kariba and Bangweulu')
assert(layers.rivers.some((r) => r.id === 'zambezi' && r.points.split(' ').length >= 3), 'the map draws the Zambezi')

/* ── placing names ─────────────────────────────────────────────── */

const items = [
  { id: 'b', label: 'Banana' },
  { id: 'a', label: 'Apple' },
  { id: 'c', label: 'Cherry' },
]
assert(bankOrder(items).map((i) => i.id).join('') === 'abc', 'the bank is alphabetical, not box order')

let placed = {}
placed = placeLabel(placed, 'a', 'b')
assert(placed.a === 'b', 'a name goes in the box it is dropped on')
const before = placed
placed = placeLabel(placed, 'c', 'b')
assert(before.a === 'b', 'placing never changes the old object')
assert(placed.c === 'b' && !('a' in placed), 'moving a name empties the box it came from')
placed = placeLabel(placed, 'c', 'a')
assert(placed.c === 'a' && !Object.values(placed).includes('b'), 'a name dropped on a full box sends the old one back')
assert(unplacedItems(items, placed).map((i) => i.id).join('') === 'bc', 'the bank shows only names not in a box')
placed = clearSlot(placed, 'c')
assert(Object.keys(placed).length === 0, 'tapping a full box takes its name back')

placed = { a: 'a', b: 'c', c: 'b' }
assert(allPlaced(items, placed), 'all three boxes are filled')
const marked = markPlacement(items, placed)
assert(marked.marks.a === 'ok' && marked.marks.b === 'no' && marked.marks.c === 'no', 'each box is marked right or wrong')
assert(marked.correct === 1 && marked.total === 3 && !marked.allRight, 'one of three right')
assert(markPlacement(items, { a: 'a' }).marks.b === 'empty', 'an empty box is marked empty')
assert(!allPlaced(items, { a: 'a' }), 'two empty boxes means not all placed')
assert(markPlacement(items, { a: 'a', b: 'b', c: 'c' }).allRight, 'all right when every box holds its own name')

/* ── scoring ───────────────────────────────────────────────────── */

assert(starsFor(10, 10) === 3 && starsFor(9, 10) === 3, '90% or better is three stars')
assert(starsFor(6, 10) === 2, '60% is two stars')
assert(starsFor(5, 10) === 1 && starsFor(0, 0) === 1, 'under 60% is one star')
const result = roundResult({ game: { id: 'g' }, labelsRight: 4, labelsTotal: 6, questionsRight: 5, questionsTotal: 6, bestStreak: 3, timeSpent: 80.6 })
assert(result.correct === 9 && result.wrong === 3, 'labels and questions add up')
assert(result.score === 9 * POINTS_PER_ANSWER, 'ten points per right answer')
assert(result.accuracy === 75 && result.bestStreak === 3 && result.timeSpent === 80, 'accuracy, streak and time pass through')

// The picture list's progress (the games mock-up: "1 of 3 pictures done").
{
  const three = [{ id: 'map' }, { id: 'flower' }, { id: 'gut' }]
  const none = chooserProgress(three, {})
  assert(none.finished === 0 && none.total === 3 && none.stars === 0 && none.starsTotal === 9, 'nothing done yet')
  assert(none.nextId === 'map', 'the first picture is up next')
  const one = chooserProgress(three, { map: 2 })
  assert(one.finished === 1 && one.stars === 2 && one.nextId === 'flower', 'one done: its stars count and the next one is up')
  const mid = chooserProgress(three, { flower: 3 })
  assert(mid.nextId === 'map', 'up next is the FIRST picture not done, not the one after the last done')
  const all = chooserProgress(three, { map: 3, flower: 1, gut: 2 })
  assert(all.finished === 3 && all.stars === 6 && all.nextId === null, 'all done: nothing is up next')
  assert(chooserProgress(three, { map: 9, flower: 'x', gone: 3 }).finished === 0, 'bad or stray saved values count for nothing')
  assert(chooserProgress(null, null).total === 0, 'no list is an empty list')

  assert(cleanStars(3) === 3 && cleanStars('2') === 2 && cleanStars(0) === 0 && cleanStars(4) === 0 && cleanStars(-1) === 0, 'stars are 1 to 3 or nothing')
  assert(JSON.stringify(readDone('{"map":2,"x":7,"y":"1"}')) === '{"map":2,"y":1}', 'saved stars are read back clean')
  assert(JSON.stringify(readDone('not json')) === '{}' && JSON.stringify(readDone(null)) === '{}' && JSON.stringify(readDone('[1]')) === '{}', 'a broken record reads as nothing done')
  assert(subjectTag('social') === 'Social Studies' && subjectTag('science') === 'Science' && subjectTag('') === '', 'subject tags')
}

console.log(`test-label-it: ${passed} checks passed`)
