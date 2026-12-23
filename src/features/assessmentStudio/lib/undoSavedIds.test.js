import assert from 'node:assert/strict'
import { dropRemovedIds, pendingDeletionsAfterRestore, restoreSavedIds, samePaperContent } from './undoSavedIds.js'

const q = (localId, _id = null, text = '') => ({ kind: 'standalone', id: `s-${localId}`, question: { localId, _id, text } })
const ids = (sections) => sections.map((s) => s.question._id)

// Undoing past a save: the question keeps the document it was saved to.
assert.deepEqual(ids(restoreSavedIds([q('a'), q('b')], { savedIds: new Map([['a', 'A']]) })), ['A', null])

// Its document has since been deleted: it must be saved as a new question.
assert.deepEqual(ids(restoreSavedIds([q('a', 'A')], { savedIds: new Map([['a', 'A']]), removedIds: new Set(['A']) })), [null])

// Saved again under a new id after that: the new id wins.
assert.deepEqual(ids(restoreSavedIds([q('a', 'A')], { savedIds: new Map([['a', 'A2']]), removedIds: new Set(['A']) })), ['A2'])

// Sub-questions of a passage follow the same rules.
const passage = { kind: 'passage', id: 'p', passage: { questions: [{ localId: 'x', _id: 'X' }, { localId: 'y', _id: 'Y' }] } }
assert.deepEqual(dropRemovedIds([passage], new Set(['X']))[0].passage.questions.map((c) => c._id), [null, 'Y'])

// Undo of a delete takes the question off the deletion list…
assert.deepEqual(pendingDeletionsAfterRestore(['B'], [q('a', 'A')], [q('a', 'A'), q('b', 'B')]), [])
// …redo puts it back on, and undo of an ADD queues the added question.
assert.deepEqual(pendingDeletionsAfterRestore([], [q('a', 'A'), q('b', 'B')], [q('a', 'A')]), ['B'])

// Nothing to do returns the same reference, so no needless render.
const same = [q('a', 'A')]
assert.equal(restoreSavedIds(same, {}), same)

assert.equal(samePaperContent({ sections: [q('a')] }, { sections: [q('a', 'A')] }), true)
assert.equal(samePaperContent({ sections: [q('a')] }, { sections: [q('a', null, 'edited')] }), false)

console.log('undoSavedIds: all checks passed')
