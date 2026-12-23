/**
 * The CBC KB row editor, end to end without Firebase: the admin callables write
 * override documents to an in-memory store, and the browser and server merges
 * read them back. The two merges are hand-kept twins, so every step also checks
 * that they agree — the admin must see what the generators are grounded on.
 *
 * Run: npm run test:syllabus-override-merge
 */
import assert from 'node:assert/strict'
import Module, { createRequire } from 'node:module'
import { applySyllabusOverrides as client, syllabusRowIdentities } from '../src/utils/syllabusOverrideMerge.js'

const require = createRequire(import.meta.url)
const SUBJECT = 'Maths'
const SHEET = 'Form 1'

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code }
}
const store = new Map()
const docRef = (id) => {
  assert.ok(id && !id.includes('/'), `invalid document id: ${id}`)
  return {
    get: async () => ({ exists: store.has(id), data: () => store.get(id) }),
    set: async (data) => { store.set(id, { ...(store.get(id) || {}), ...data }) },
    delete: async () => { store.delete(id) },
  }
}
const overridesCol = { doc: docRef }
const stubs = {
  'firebase-functions/v2/https': { HttpsError, onCall: (_opts, handler) => handler },
  'firebase-admin/firestore': {
    FieldValue: { serverTimestamp: () => 'now' },
    getFirestore: () => ({ collection: () => ({ doc: () => ({ collection: () => overridesCol }) }) }),
  },
  '../authGuard': { assertVerifiedAuth: async () => 'admin1' },
  '../aiService': { getUserRole: async () => 'admin', isAdminRole: () => true },
  './cbcKnowledge': { invalidateKbCache() {}, getActiveKbVersion: async () => 'v1' },
}
const realLoad = Module._load
Module._load = function load(request, ...rest) {
  return stubs[request] || realLoad.call(this, request, ...rest)
}
const { applySyllabusOverrides: server } = require('../functions/teacherTools/syllabusOverrideMerge.js')
const api = require('../functions/teacherTools/syllabusOverrides.js')
Module._load = realLoad

const row = (TOPIC, sub, comp = '') => ({
  type: 'data', cells: { TOPIC, 'SUB-TOPIC': sub, 'SPECIFIC COMPETENCES': comp },
})
const base = () => ({
  [SUBJECT]: {
    [SHEET]: {
      columns: [],
      rows: [
        row('1.1 Sets', '1.1.1 a'),
        row('', '1.1.2 b'),
        row('1.2 Shapes', '1.2.1 c'),
        row('', '1.2.2 d/e'),
        row('', '1.2.3 twin', 'first'),
        row('', '1.2.3 twin', 'second'),
      ],
    },
  },
})

/** Rows as the admin page sees them, after checking the server agrees. */
function read() {
  const overrides = [...store].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, d]) => ({ id, ...d }))
  const seen = client(base(), overrides)[SUBJECT][SHEET].rows
  const plain = seen.map(({ type, cells }) => ({ type, cells }))
  assert.deepEqual(server(base(), overrides)[SUBJECT][SHEET].rows, plain, 'server and browser merges differ')
  return seen
}
const find = (rows, sub, comp) => rows.find((r) => r.cells['SUB-TOPIC'] === sub
  && (comp === undefined || r.cells['SPECIFIC COMPETENCES'] === comp))
const labels = (rows) => [...syllabusRowIdentities(rows).values()].map((i) => `${i.topic} > ${i.subtopic}`)

/** What CbcKbAdmin sends for a row on screen. */
function target(rows, r) {
  const { topic, subtopic, occurrence } = r.__base || syllabusRowIdentities(rows).get(r)
  return { studioSubject: SUBJECT, sheet: SHEET, topic, subtopic, occurrence, overrideId: r.__override?.id || '' }
}
const call = (name, data) => api[name]({ data, auth: { uid: 'admin1' } })
const edit = (rows, r, cells) => call('upsertSyllabusRow', { ...target(rows, r), cells: { ...r.cells, ...cells }, mode: 'update' })
const remove = (rows, r) => call('deleteSyllabusRow', target(rows, r))
const restore = (rows, r) => call('restoreSyllabusRow', target(rows, r))

let passed = 0
async function test(name, fn) {
  store.clear()
  await fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

await test('editing a row with a blank TOPIC cell changes that row, not a new one', async () => {
  let rows = read()
  await edit(rows, find(rows, '1.1.2 b'), { 'SPECIFIC COMPETENCES': 'fixed' })
  rows = read()
  assert.equal(rows.length, 6)
  assert.equal(rows[1].cells['SPECIFIC COMPETENCES'], 'fixed')
  assert.equal(rows[1].cells.TOPIC, '')
  await restore(rows, rows[1])
  assert.equal(read()[1].cells['SPECIFIC COMPETENCES'], '')
})

await test('an override already saved under a blank topic lands on its row', async () => {
  store.set('old', {
    studioSubject: SUBJECT, sheet: SHEET, topic: '', subtopic: '1.1.2 b', inserted: false, deleted: false,
    cells: { TOPIC: '', 'SUB-TOPIC': '1.1.2 b', 'SPECIFIC COMPETENCES': 'old fix' },
  })
  let rows = read()
  assert.equal(rows.length, 6)
  assert.equal(rows[1].cells['SPECIFIC COMPETENCES'], 'old fix')
  await restore(rows, rows[1])
  assert.equal(store.size, 0)
})

await test('deleting the first row of a topic keeps the rest under that topic', async () => {
  let rows = read()
  await remove(rows, find(rows, '1.2.1 c'))
  rows = read()
  assert.deepEqual(labels(rows).slice(0, 3), ['1.1 Sets > 1.1.1 a', '1.1 Sets > 1.1.2 b', '1.2 Shapes > 1.2.2 d/e'])
  await remove(rows, find(rows, '1.2.2 d/e'))
  assert.equal(labels(read())[2], '1.2 Shapes > 1.2.3 twin')
})

await test('an added row that was edited is really gone once deleted', async () => {
  await call('upsertSyllabusRow', { studioSubject: SUBJECT, sheet: SHEET, mode: 'insert', cells: { TOPIC: '1.3 New', 'SUB-TOPIC': '1.3.1 n' } })
  let rows = read()
  await edit(rows, find(rows, '1.3.1 n'), { 'SPECIFIC COMPETENCES': 'x' })
  rows = read()
  assert.equal(rows.length, 7)
  await remove(rows, find(rows, '1.3.1 n'))
  assert.equal(store.size, 0)
  assert.equal(read().length, 6)
  // As stored before the fix: marked deleted, cells still there.
  store.set('old', { studioSubject: SUBJECT, sheet: SHEET, topic: '9', subtopic: '9.1', cells: { TOPIC: '9' }, inserted: false, deleted: true })
  assert.equal(read().length, 6)
})

await test('a renamed row can be edited again, deleted and restored', async () => {
  let rows = read()
  await edit(rows, find(rows, '1.1.1 a'), { TOPIC: '1.1 Set theory', 'SUB-TOPIC': '1.1.1 renamed' })
  rows = read()
  assert.deepEqual(labels(rows).slice(0, 2), ['1.1 Set theory > 1.1.1 renamed', '1.1 Set theory > 1.1.2 b'])
  await edit(rows, rows[0], { 'SPECIFIC COMPETENCES': 'again' })
  rows = read()
  assert.equal(rows.length, 6)
  assert.equal(rows[0].cells['SPECIFIC COMPETENCES'], 'again')
  assert.equal(store.size, 1)
  // A row under a renamed topic is still found.
  await edit(rows, rows[1], { 'SPECIFIC COMPETENCES': 'below' })
  rows = read()
  assert.equal(rows[1].cells['SPECIFIC COMPETENCES'], 'below')
  assert.equal(rows.length, 6)
  await restore(rows, rows[0])
  rows = read()
  assert.equal(rows[0].cells['SUB-TOPIC'], '1.1.1 a')
  await assert.rejects(() => restore(rows, rows[0]), /No saved change/)
  await edit(rows, rows[0], { 'SUB-TOPIC': 'z' })
  rows = read()
  await remove(rows, rows[0])
  assert.equal(read().length, 5)
})

await test('a name with a slash can be edited and deleted', async () => {
  let rows = read()
  await edit(rows, find(rows, '1.2.2 d/e'), { 'SPECIFIC COMPETENCES': 'ok' })
  rows = read()
  assert.equal(find(rows, '1.2.2 d/e').cells['SPECIFIC COMPETENCES'], 'ok')
  await remove(rows, find(rows, '1.2.2 d/e'))
  assert.equal(find(read(), '1.2.2 d/e'), undefined)
})

await test('two rows sharing a topic and sub-topic are told apart', async () => {
  let rows = read()
  await edit(rows, rows[5], { 'SPECIFIC COMPETENCES': 'second fixed' })
  rows = read()
  assert.equal(rows[4].cells['SPECIFIC COMPETENCES'], 'first')
  assert.equal(rows[5].cells['SPECIFIC COMPETENCES'], 'second fixed')
  await remove(rows, rows[5])
  rows = read()
  assert.equal(rows.length, 5)
  assert.equal(rows[4].cells['SPECIFIC COMPETENCES'], 'first')
})

console.log(`\nsyllabus override merge: ${passed} passed`)
