/**
 * Tick-on-the-paper questions — the pure rules, and the property the whole
 * design rests on: a tick-page question is marked by the ordinary MCQ path.
 *
 * `markSubmission` / `stripForExam` are the SERVER's own modules
 * (functions/shared/paperQuiz/marking.js), imported here so "the key is not in
 * the exam payload" and "tapping the right circle scores" are proven against
 * the real marker rather than a copy of it.
 */
import assert from 'node:assert/strict'
import {
  TICK_MAX_ZONES, alignAxis, snapPoint, tidyZones, upcomingTickPageUrls, tickFigureFallback, normalizeTickPage, hasTickPage, tickDraftProblems,
  buildTickPageQuestion, tickLetter,
} from './tickPageCore.js'
import { stripForExam, markSubmission } from '../../functions/shared/paperQuiz/marking.js'

const zones = [{ x: 0.68, y: 0.2 }, { x: 0.83, y: 0.2 }, { x: 0.68, y: 0.38 }, { x: 0.83, y: 0.38 }]
const base = { number: 8, imageUrl: 'https://x/p4.jpg', page: 4, zones, correctIndex: 1 }

let checks = 0
const t = (name, fn) => { fn(); checks += 1; console.log('  ok', name) }

t('letters', () => { assert.equal(tickLetter(0), 'A'); assert.equal(tickLetter(3), 'D'); assert.equal(tickLetter(-1), '') })

t('normalize: clamps, rounds, defaults the size', () => {
  const n = normalizeTickPage({ imageUrl: ' u ', zones: [{ x: -1, y: 2 }, { x: '0.5', y: 0.25 }], zoneSize: 9 })
  assert.deepEqual(n.zones, [{ x: 0, y: 1 }, { x: 0.5, y: 0.25 }])
  assert.equal(n.zoneSize, 0.14, 'size capped')
  assert.equal(n.imageUrl, 'u')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones }).zoneSize, 0.062, 'default size')
})

t('normalize: null when it cannot draw a usable question', () => {
  assert.equal(normalizeTickPage(null), null)
  assert.equal(normalizeTickPage({ zones }), null, 'no image')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones: [{ x: 0.1, y: 0.1 }] }), null, 'one circle is not a choice')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones: [{ x: 'a', y: 1 }, { x: 0, y: 0 }] }), null, 'junk dropped, leaving one')
  assert.equal(hasTickPage({ tickPage: { imageUrl: 'u', zones: [] } }), false)
  assert.equal(hasTickPage({}), false)
})

t('normalize: never more than the maximum circles', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: 0.5 }))
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones: many }).zones.length, TICK_MAX_ZONES)
})

t('draft problems say what is left to do', () => {
  assert.equal(tickDraftProblems({ placed: 4, correctIndex: 1 }).length, 0)
  assert.match(tickDraftProblems({ placed: 2, correctIndex: 1 })[0], /2 more circles/)
  assert.match(tickDraftProblems({ placed: 3, correctIndex: 1 })[0], /1 more circle\b/)
  assert.match(tickDraftProblems({ placed: 4, correctIndex: null })[0], /correct answer/)
  assert.equal(tickDraftProblems({ placed: 4, correctIndex: 4 }).length, 1, 'index past the letters')
})

t('built question is an ordinary MCQ keyed by index', () => {
  const q = buildTickPageQuestion(base)
  assert.equal(q.type, 'mcq')
  assert.deepEqual(q.options, ['A', 'B', 'C', 'D'])
  assert.equal(q.correctAnswer, 1)
  assert.equal(q.sourceQuestionNumber, 8)
  assert.match(q.text, /Question 8/)
  assert.equal(q.tickPage.page, 4)
})

t('building refuses an unusable draft rather than saving a dead question', () => {
  assert.throws(() => buildTickPageQuestion({ ...base, correctIndex: null }), /correct answer/)
  assert.throws(() => buildTickPageQuestion({ ...base, zones: [zones[0]] }), /two circles/)
  assert.throws(() => buildTickPageQuestion({ ...base, imageUrl: '' }), /page image/)
  assert.equal(buildTickPageQuestion({ ...base, number: null }).sourceQuestionNumber, null)
})

t('exam payload carries geometry but NOT the answer', () => {
  const stored = { id: 'q8', ...buildTickPageQuestion(base) }
  const sent = stripForExam(stored)
  assert.ok(sent.tickPage, 'circles still travel')
  assert.equal(sent.correctAnswer, undefined, 'key stripped')
  assert.equal(JSON.stringify(sent).includes('"correctAnswer"'), false)
  // The only place the right circle could leak is the zones themselves: they must not mark it.
  assert.deepEqual(Object.keys(sent.tickPage.zones[1]).sort(), ['x', 'y'])
})

t('the server marker scores a tap on the right / wrong circle', () => {
  const q8 = { id: 'q8', ...buildTickPageQuestion(base) }
  const q9 = { id: 'q9', ...buildTickPageQuestion({ ...base, number: 9, correctIndex: 1 }) }
  const out = markSubmission({ questions: [q8, q9], answers: { q8: 1, q9: 2 } })
  assert.equal(out.right, 1)
  assert.equal(out.total, 2)
})

t('a small box beside small print: tiny size and the box shape survive', () => {
  const n = normalizeTickPage({ imageUrl: 'u', zones, zoneSize: 0.02, zoneShape: 'box' })
  assert.equal(n.zoneSize, 0.02, 'a small mark is allowed')
  assert.equal(n.zoneShape, 'box')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones, zoneSize: 0.001 }).zoneSize, 0.015, 'floor')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones }).zoneShape, 'circle', 'old documents are circles')
  assert.equal(normalizeTickPage({ imageUrl: 'u', zones, zoneShape: 'star' }).zoneShape, 'circle', 'unknown shape falls back')
  assert.equal(buildTickPageQuestion({ ...base, zoneShape: 'box', zoneSize: 0.02 }).tickPage.zoneShape, 'box')
})

t('snap: the second mark falls into line with the first, vertical or horizontal', () => {
  const first = [{ x: 0.30, y: 0.40 }]
  const col = snapPoint({ x: 0.305, y: 0.44 }, first)
  assert.equal(col.x, 0.30); assert.equal(col.snappedX, true); assert.equal(col.y, 0.44, 'y is left alone')
  const row = snapPoint({ x: 0.36, y: 0.404 }, first)
  assert.equal(row.y, 0.40); assert.equal(row.snappedY, true); assert.equal(row.x, 0.36)
  const far = snapPoint({ x: 0.36, y: 0.46 }, first)
  assert.deepEqual([far.x, far.y, far.snappedX, far.snappedY], [0.36, 0.46, false, false], 'out of range: untouched')
})

t('snap: once a column is established only x snaps', () => {
  const col = [{ x: 0.3, y: 0.40 }, { x: 0.3, y: 0.44 }]
  assert.equal(alignAxis(col), 'x')
  const p = snapPoint({ x: 0.307, y: 0.401 }, col, { axis: alignAxis(col) })
  assert.equal(p.x, 0.3)
  assert.equal(p.y, 0.401, 'must not jump onto the first mark\'s row')
  assert.equal(alignAxis([{ x: 0.2, y: 0.4 }, { x: 0.3, y: 0.4 }]), 'y')
  assert.equal(alignAxis([{ x: 0.2, y: 0.4 }, { x: 0.3, y: 0.5 }]), null)
  assert.equal(alignAxis([{ x: 0.2, y: 0.4 }]), null)
})

t('tidy: straight and evenly spaced, in placed order', () => {
  const t1 = tidyZones([{ x: 0.30, y: 0.40 }, { x: 0.305, y: 0.43 }, { x: 0.298, y: 0.50 }, { x: 0.302, y: 0.52 }])
  assert.ok(t1.every((z) => z.x === t1[0].x), 'one column')
  const gaps = t1.slice(1).map((z, i) => Math.round((z.y - t1[i].y) * 10000) / 10000)
  assert.ok(gaps.every((g) => Math.abs(g - gaps[0]) < 0.0002), 'even gaps')
  assert.equal(t1[0].y, 0.4); assert.equal(t1[3].y, 0.52, 'ends stay where they were put')
  const row = tidyZones([{ x: 0.2, y: 0.40 }, { x: 0.3, y: 0.41 }, { x: 0.4, y: 0.39 }])
  assert.ok(row.every((z) => z.y === row[0].y), 'one row')
  assert.deepEqual(tidyZones([{ x: 0.1, y: 0.1 }]), [{ x: 0.1, y: 0.1 }])
})

t('look-ahead: the next few DISTINCT tick pages, nothing else', () => {
  const tick = (u) => ({ tickPage: { imageUrl: u, zones } })
  const qs = [tick('a'), tick('a'), { text: 'plain' }, tick('b'), tick('c'), tick('d')]
  assert.deepEqual(upcomingTickPageUrls(qs, 0, 3), ['a', 'b'], 'same page once; plain question skipped; window is current + 3')
  assert.deepEqual(upcomingTickPageUrls(qs, 3, 3), ['b', 'c', 'd'])
  assert.deepEqual(upcomingTickPageUrls(qs, 5, 3), ['d'])
  assert.deepEqual(upcomingTickPageUrls(null, 0), [])
  assert.deepEqual(upcomingTickPageUrls([{ tickPage: { imageUrl: '', zones } }], 0), [], 'a corrupt page is not fetched')
})

t('older apps still get the page: a tick question carries it as an ordinary figure', () => {
  const q = buildTickPageQuestion({ ...base, imageUrl: 'https://x/p2.jpg' })
  assert.equal(q.imageUrl, 'https://x/p2.jpg')
  assert.ok(q.imageAlt)
  assert.deepEqual(tickFigureFallback({ tickPage: q.tickPage, imageUrl: 'https://own/pic.png' }), {}, 'an existing figure is never replaced')
  assert.deepEqual(tickFigureFallback({ text: 'plain' }), {}, 'ordinary questions untouched')
  assert.deepEqual(tickFigureFallback({ tickPage: { imageUrl: '', zones } }), {}, 'corrupt: nothing')
})

t('the source file is kept, so a replaced paper never reuses an old page picture', () => {
  assert.equal(buildTickPageQuestion({ ...base, sourcePath: 'papers/u/p/assets/a.pdf' }).tickPage.sourcePath, 'papers/u/p/assets/a.pdf')
  assert.equal('sourcePath' in buildTickPageQuestion(base).tickPage, false, 'older questions stay as they were')
})

console.log(`tickPageCore: ${checks} checks passed`)
