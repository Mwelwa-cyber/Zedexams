/**
 * Tests for Label It, the Grade 7 labelling game:
 *   - the diagrams (src/data/labelDiagramBank.js) are complete, every map box
 *     points at a real place in the Know Zambia datasets, every picture file
 *     exists, and every question's answer is one of its options
 *   - the map questions' answers agree with the map that is drawn
 *   - the rules in src/features/games/lib/labelItCore.js: placing a name,
 *     taking it back, marking, and what a round scores.
 *
 * Run: node scripts/test-label-it.mjs
 * Plain node script, throws on assertion failure — repo test convention.
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LABEL_DIAGRAMS, MAP_VIEWBOX } from '../src/data/labelDiagramBank.js'
import { ZAMBIA_FACTS, ZAMBIA_PHYSICAL, ZAMBIA_PROVINCES_GEO } from '../src/data/zambiaGeography.js'
import {
  POINTS_PER_ANSWER,
  allPlaced,
  bankOrder,
  boxPercent,
  clearSlot,
  compassDirection,
  diagramProblems,
  featurePoint,
  mapLayers,
  markPlacement,
  placeLabel,
  roundResult,
  starsFor,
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

console.log(`test-label-it: ${passed} checks passed`)
