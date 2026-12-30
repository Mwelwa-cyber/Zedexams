import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  LEARNER_TEXT_SIZES, applyLearnerText, isLearnerPage, learnerTextName, normalizeLearnerText,
  readLearnerText, textPx, writeLearnerText,
} from './learnerTextSize.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('Normal, Large, Largest, each bigger than the last; anything unknown is Normal', () => {
  assert.deepEqual(LEARNER_TEXT_SIZES.map((s) => s.name), ['Normal', 'Large', 'Largest'])
  assert.deepEqual(LEARNER_TEXT_SIZES.map((s) => s.scale), [1, 1.15, 1.3])
  for (const bad of ['huge', '', null, undefined, 2]) assert.equal(normalizeLearnerText(bad), 'normal')
  assert.equal(learnerTextName('largest'), 'Largest')
})

test('with no storage and no page, reading gives Normal and writing does not throw', () => {
  assert.equal(readLearnerText(), 'normal')
  assert.equal(writeLearnerText('large'), 'large')
  assert.equal(writeLearnerText('huge'), 'normal')
})

test('the size goes on <html>; Normal, or a page that is not a learner page, takes it off', () => {
  const attrs = {}
  globalThis.document = {
    documentElement: {
      setAttribute: (k, v) => { attrs[k] = v },
      removeAttribute: (k) => { delete attrs[k] },
    },
  }
  try {
    applyLearnerText({ id: 'large' })
    assert.deepEqual(attrs, { 'data-learner-text': 'large' })
    applyLearnerText({ id: 'large', on: false })
    assert.deepEqual(attrs, {})
    applyLearnerText({ id: 'largest' })
    applyLearnerText({ id: 'normal' })
    assert.deepEqual(attrs, {})
  } finally { delete globalThis.document }
})

test('the stylesheet gives --tx the same numbers, and Normal has no rule', () => {
  const css = read('../styles/learnerTextSize.css')
  for (const { id, scale } of LEARNER_TEXT_SIZES) {
    const rule = css.match(new RegExp(`\\[data-learner-text='${id}'\\] \\{ --tx: ([\\d.]+); \\}`))
    if (scale === 1) assert.equal(rule, null)
    else assert.equal(Number(rule[1]), scale)
  }
  assert.match(read('../../main.jsx'), /import '\.\/shared\/styles\/learnerTextSize\.css'/)
  assert.match(read('../../app/App.jsx'), /<LearnerTextSize \/>/)
})

test('every page inside the learner shell or behind the learner guard is a learner page', () => {
  const app = read('../../app/App.jsx')
  const learner = new Set()
  for (const block of app.matchAll(/<Route element=\{<LearnerLayout \/>\}>([\s\S]*?)\n {10}<\/Route>/g)) {
    for (const [, path] of block[1].matchAll(/<Route path="(\/[^"]*)" *element=\{(?!<Navigate)/g)) learner.add(path)
  }
  for (const [, path] of app.matchAll(/<Route path="(\/[^"]*)"[^\n]*<LearnerOnlyRoute>/g)) learner.add(path)
  assert.ok(learner.size > 25, `found only ${learner.size} learner routes in App.jsx`)
  // Zedphonics sizes its letters to fill the screen, so it is left out.
  const missed = [...learner].filter((p) => !p.startsWith('/zedphonics') && !isLearnerPage(p))
  assert.deepEqual(missed, [], 'add these to LEARNER_PAGES')
})

test('teacher, admin, marketing and sign-in pages are not', () => {
  for (const p of ['/', '', null, '/teacher', '/teacher/register', '/admin/papers', '/pricing', '/blog/x', '/login', '/zedphonics', '/teachers']) {
    assert.equal(isLearnerPage(p), false, String(p))
  }
  for (const p of ['/papers', '/papers/abc/quiz', '/quiz/1', '/games/play/x', '/settings/text-size']) assert.equal(isLearnerPage(p), true, p)
})

test('textPx is the size times --tx', () => assert.equal(textPx(14.5), 'calc(14.5px * var(--tx, 1))'))

test('the Android app lets a page be zoomed with two fingers', () => {
  assert.equal(JSON.parse(read('../../../capacitor.config.json')).android.zoomEnabled, true)
  const viewport = read('../../../index.html').match(/<meta name="viewport" content="([^"]+)"/)[1]
  assert.doesNotMatch(viewport, /user-scalable|maximum-scale/)
})

console.log(`learner-text-size: ${passed} tests passed`)
