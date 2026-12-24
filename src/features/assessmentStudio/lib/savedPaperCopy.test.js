import assert from 'node:assert/strict'

const data = new Map()
globalThis.localStorage = {
  get length() { return data.size },
  key: i => [...data.keys()][i] ?? null,
  getItem: k => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => { if (globalThis.localStorage.full) throw new Error('quota'); data.set(k, String(v)) },
  removeItem: k => data.delete(k),
}
const {
  clearPaperCopy, noteSaveStarted, paperCopyDecision, pruneOldPaperCopies, readPaperCopy, samePaper, timeMs, writePaperCopy,
} = await import('./savedPaperCopy.js')
const { createStandaloneSection, hydrateQuizSections, serializeQuizSections } = await import('../../../utils/quizSections.js')

const question = (text, extra = {}) => createStandaloneSection({ text, options: ['a', 'b', 'c', 'd'], ...extra })
const paper = (...texts) => ({ form: { subject: 'Mathematics', term: '2' }, sections: texts.map(t => question(t)), parts: [] })

// Kept per account and per paper, and read back whole.
assert.equal(writePaperCopy('t1', 'p1', paper('One')), true)
assert.equal(readPaperCopy('t1', 'p1').sections[0].question.text, 'One')
assert.equal(readPaperCopy('t2', 'p1'), null)
assert.equal(readPaperCopy('t1', 'p2'), null)
clearPaperCopy('t1', 'p1')
assert.equal(readPaperCopy('t1', 'p1'), null)

// It says so when it could not keep everything, so the page can still ask.
globalThis.localStorage.full = true
assert.equal(writePaperCopy('t1', 'p1', paper('One')), false)
globalThis.localStorage.full = false
const withPicture = paper('One')
withPicture.sections[0].question.imageUrl = 'blob:http://x/1'
assert.equal(writePaperCopy('t1', 'p1', withPicture), false)

// Reopening gives new ids and stores empty fields its own way: still one paper.
const stored = paper('One', 'Two')
const saved = serializeQuizSections(stored.sections, stored.parts)
const reopened = {
  form: { ...stored.form, topic: '' },
  ...hydrateQuizSections(saved.questions.map((q, i) => ({ ...q, _id: `d${i}` })), saved.passages, saved.parts, saved.pagebreaks),
}
assert.equal(samePaper(stored, reopened), true)
assert.equal(samePaper(paper('One', 'Three'), reopened), false)
assert.equal(samePaper({ ...stored, form: { ...stored.form, term: '3' } }, reopened), false)

const at = 1_000_000
assert.equal(paperCopyDecision({ copy: null, saved: reopened }), 'none')
assert.equal(paperCopyDecision({ copy: { ...stored, savedAt: at + 5 }, saved: reopened, savedAtMs: at }), 'none')
const edited = paper('One', 'Two', 'Three')
assert.equal(paperCopyDecision({ copy: { ...edited, savedAt: at + 5 }, saved: reopened, savedAtMs: at }), 'restore')
assert.equal(paperCopyDecision({ copy: { ...edited, savedAt: at - 5 }, saved: reopened, savedAtMs: at }), 'ask')

// Refreshed while this device's own save was on its way: put back, not asked.
writePaperCopy('t1', 'p9', edited)
const kept = readPaperCopy('t1', 'p9').savedAt
assert.equal(paperCopyDecision({ copy: readPaperCopy('t1', 'p9'), saved: reopened, savedAtMs: kept + 900 }), 'ask')
noteSaveStarted('t1', 'p9', kept + 500)
assert.equal(paperCopyDecision({ copy: readPaperCopy('t1', 'p9'), saved: reopened, savedAtMs: kept + 900 }), 'restore')
// Typing on while it runs keeps the note; a save long after it is somebody else's.
writePaperCopy('t1', 'p9', edited)
assert.equal(readPaperCopy('t1', 'p9').saveStartedAt, kept + 500)
assert.equal(paperCopyDecision({ copy: readPaperCopy('t1', 'p9'), saved: reopened, savedAtMs: kept + 10 * 60 * 1000 }), 'ask')
clearPaperCopy('t1', 'p9')

// Old copies go; a fresh one and everybody else's keys stay.
data.set('examprep:assessmentstudio:paper:t1:old', JSON.stringify({ savedAt: 1, sections: [{}] }))
data.set('other:key', '1')
writePaperCopy('t1', 'new', paper('One'))
pruneOldPaperCopies()
assert.equal(data.has('examprep:assessmentstudio:paper:t1:old'), false)
assert.equal(data.has('other:key'), true)
assert.ok(readPaperCopy('t1', 'new'))

assert.equal(timeMs({ toMillis: () => 5 }), 5)
assert.equal(timeMs({ seconds: 2 }), 2000)
assert.equal(timeMs(null), 0)
assert.equal(timeMs('nonsense'), 0)

console.log('savedPaperCopy: all checks passed')
