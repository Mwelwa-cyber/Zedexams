import assert from 'node:assert/strict'
import {
  TAG_BATCH, subjectsFor, gradesFor, papersFor, paperLabel, questionRows, taggedCount, buildBatches,
  batchPayload, suggestionsByKey, groupResults, toggleGroup, groupTickState, savePlan, progressLine,
  CALL_GAP_MS, waitBeforeNext, tagDraftKey, packTagDraft, unpackTagDraft,
} from './topicTaggingCore.js'
import { toPlainText } from '../../../editor/richPlainText.js'

let passed = 0
const test = (name, fn) => { fn(); passed += 1 }

const INDEX = [
  { id: 'p1', grade: '7', subject: 'science', year: 2019, quizId: 'qz1', quizStatus: 'attached' },
  { id: 'p2', grade: '7', subject: 'science', year: 2021, quizId: 'qz2' },
  { id: 'p3', grade: '7', subject: 'science', year: 2020, quizStatus: 'pending' },
  { id: 'p4', grade: '7', subject: 'english', year: 2020, quizId: 'qz4' },
  { id: 'p5', grade: '6', subject: 'science', year: 2020, quizId: 'qz5' },
]

test('subjects, grades and papers count only papers with a quiz', () => {
  assert.deepEqual(subjectsFor(INDEX, '7'), [{ slug: 'english', papers: 1 }, { slug: 'science', papers: 2 }])
  assert.deepEqual(gradesFor(INDEX), ['7', '6'])
  assert.deepEqual(papersFor(INDEX, '7', 'science').map((p) => p.id), ['p2', 'p1'])
  assert.equal(paperLabel({ year: 2019, paperNumber: 2 }), '2019 · Paper 2')
  assert.equal(paperLabel({}), 'Undated')
  assert.equal(paperLabel({ year: 2024, source: 'ecz' }), '2024 · ECZ')
  assert.equal(paperLabel({ year: 2024, source: 'prisca' }), '2024 · PRISCA mock')
})

// The page's own projection, so the test reads questions the way the page does.
const strip = toPlainText

test('question rows carry a stable key, a callable id and the current topic', () => {
  const rows = questionRows({ id: 'p1', quizId: 'qz1', year: 2019 }, [
    { id: 'a', text: '<p>Which part  makes pollen?</p>', options: ['<b>Anther</b>', '', 'Stigma'], topic: '' },
    { id: 'b', text: 'Name a planet', options: [], topic: ' The Solar System ' },
    null,
  ], strip)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], {
    key: 'qz1/a', callId: 'qz1__a', quizId: 'qz1', questionId: 'a', paperId: 'p1', paper: '2019',
    number: 1, text: 'Which part makes pollen?', options: ['Anther', 'Stigma'], currentTopic: '',
  })
  assert.equal(rows[1].currentTopic, 'The Solar System')
  assert.equal(taggedCount(rows), 1)
})

const ROWS = Array.from({ length: 65 }, (_, i) => ({
  key: `qz/${i}`, callId: `qz__${i}`, quizId: 'qz', questionId: String(i), text: i === 3 ? '' : `Q${i}`,
  options: [], currentTopic: i === 5 ? 'Fruits' : '',
}))

test('batches hold 30, skip empty text and tagged rows unless replacing', () => {
  const b = buildBatches(ROWS)
  assert.equal(TAG_BATCH, 30)
  assert.deepEqual(b.map((x) => x.length), [30, 30, 3])
  assert.equal(b.flat().some((r) => r.questionId === '3' || r.questionId === '5'), false)
  assert.equal(buildBatches(ROWS, { replaceExisting: true }).flat().length, 64)
  assert.deepEqual(batchPayload([ROWS[0]]), [{ id: 'qz__0', text: 'Q0', options: [] }])
})

test('answers map back to keys; an id not asked about is ignored', () => {
  const batch = ROWS.slice(0, 3)
  assert.deepEqual(suggestionsByKey(batch, [
    { id: 'qz__0', topic: 'Pollination' },
    { id: 'qz__9', topic: 'Fruits' },
    { id: 'qz__1', topic: '  ' },
  ]), { 'qz/0': 'Pollination' })
})

test('groups follow the notes order; untagged rows go to unmatched', () => {
  const asked = ROWS.slice(0, 4)
  const { groups, unmatched } = groupResults(asked, { 'qz/0': 'Seed Dispersal', 'qz/1': 'Pollination', 'qz/2': 'Pollination' }, [
    { label: 'Pollination', grade: '7' }, { label: 'Seed Dispersal', grade: '7' },
  ])
  assert.deepEqual(groups.map((g) => [g.topic, g.rows.length]), [['Pollination', 2], ['Seed Dispersal', 1]])
  assert.deepEqual(unmatched.map((r) => r.key), ['qz/3'])
})

test('nothing starts ticked; tick-all and the tick state', () => {
  const group = { rows: ROWS.slice(0, 2) }
  let t = new Set()
  assert.equal(groupTickState(t, group), 'none')
  t = toggleGroup(t, group, true)
  assert.equal(groupTickState(t, group), 'all')
  t.delete('qz/1')
  assert.equal(groupTickState(t, group), 'some')
  assert.equal(groupTickState(toggleGroup(t, group, false), group), 'none')
})

test('save writes only ticked, suggested rows and never overwrites unless replacing', () => {
  const rows = [
    { key: 'a', quizId: 'q', questionId: 'a', currentTopic: '' },
    { key: 'b', quizId: 'q', questionId: 'b', currentTopic: 'Fruits' },
    { key: 'c', quizId: 'q', questionId: 'c', currentTopic: '' },
    { key: 'd', quizId: 'q', questionId: 'd', currentTopic: 'Seeds' },
  ]
  const sugg = { a: 'Pollination', b: 'Seed Dispersal', d: 'Seeds' }
  const ticked = new Set(['a', 'b', 'c', 'd'])
  assert.deepEqual(savePlan(rows, ticked, sugg), [{ quizId: 'q', questionId: 'a', topic: 'Pollination' }])
  assert.deepEqual(savePlan(rows, ticked, sugg, { replaceExisting: true }), [
    { quizId: 'q', questionId: 'a', topic: 'Pollination' },
    { quizId: 'q', questionId: 'b', topic: 'Seed Dispersal' },
  ])
  assert.deepEqual(savePlan(rows, new Set(), sugg), [])
})

test('the progress line', () => {
  assert.equal(progressLine({ done: 0, total: 0 }), '')
  assert.equal(progressLine({ done: 30, total: 63 }), 'Suggesting topics: 30 of 63 questions…')
  assert.equal(progressLine({ done: 63, total: 63 }), 'Suggested topics for 63 questions.')
  assert.equal(progressLine({ done: 30, total: 63, stopped: true }), 'Stopped after 30 of 63 questions.')
})

test('calls are spaced to stay under the 6-a-minute limit', () => {
  assert.equal(waitBeforeNext(undefined, 1000), 0)
  assert.equal(waitBeforeNext(0, 4000, 10000), 6000)
  assert.equal(waitBeforeNext(0, 12000, 10000), 0)
  assert.ok(CALL_GAP_MS >= 10000, 'six calls a minute means at least 10 s apart')
})

test('unfinished suggestions and ticks survive leaving, and go once saved', () => {
  const rows = [{ key: 'q/a', currentTopic: '' }, { key: 'q/b', currentTopic: '' }]
  const state = { rows, asked: rows, suggestions: { 'q/a': 'Ratio' }, noteTopics: [], ticked: new Set(['q/a']), replaceExisting: true }
  const draft = JSON.parse(JSON.stringify(packTagDraft(state, 5)))
  const back = unpackTagDraft(draft, rows)
  assert.deepEqual([back.at, back.asked, [...back.ticked], back.replaceExisting], [5, rows, ['q/a'], true])
  assert.equal(packTagDraft({ ...state, rows: [{ key: 'q/a', currentTopic: 'Ratio' }, rows[1]] }), null, 'saved: nothing left to keep')
  assert.equal(unpackTagDraft(draft, [{ key: 'other/x' }]), null, 'the questions are gone')
  assert.equal(unpackTagDraft(null, rows), null)
  assert.notEqual(tagDraftKey('7', 'english'), tagDraftKey('6', 'english'))
})

console.log(`topic-tagging: ${passed} tests passed`)
