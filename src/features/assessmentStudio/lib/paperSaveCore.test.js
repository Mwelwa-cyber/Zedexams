import assert from 'node:assert/strict'
import {
  createPaperSession, isSaveFold, recordSave, removesPicture, restoresDeletedPicture, settleWithin,
} from './paperSaveCore.js'
import { pendingDeletionsAfterRestore, restoreSavedIds } from './undoSavedIds.js'

const single = (localId, _id = null, extra = {}) => ({ id: `s-${localId}`, kind: 'standalone', question: { localId, _id, ...extra } })
const ids = sections => sections.map(s => s.question._id)
// What the studio does at every save.
const plan = (sections, session) => {
  const forSave = restoreSavedIds(sections, session)
  return { ids: ids(forSave), deletes: pendingDeletionsAfterRestore([...session.storedIds], [], forSave) }
}

// Replaced by ANY route (AI paper, import, template): the old ones are deleted.
assert.deepEqual(plan([single('new')], createPaperSession(['A', 'B'])), { ids: [null], deletes: ['A', 'B'] })

// Delete, save, undo: created again, nothing deleted, and the old snapshot then
// follows the new document.
{
  const session = createPaperSession(['A', 'B'])
  const before = [single('a', 'A'), single('b', 'B')]
  assert.deepEqual(plan([before[0]], session).deletes, ['B'])
  recordSave(session, { questions: [before[0].question], idMap: [{ localId: 'a', id: 'A' }], deleted: ['B'] })
  assert.deepEqual(plan(before, session), { ids: ['A', null], deletes: [] })
  recordSave(session, { questions: [{ _id: 'A' }, { _id: null }], idMap: [{ localId: 'a', id: 'A' }, { localId: 'b', id: 'B2' }] })
  assert.deepEqual(plan(before, session), { ids: ['A', 'B2'], deletes: [] })
}

// A second save that starts before the first one's ids reach the screen.
{
  const session = createPaperSession()
  recordSave(session, { questions: [{ localId: 'a', _id: null }], idMap: [{ localId: 'a', id: 'A' }] })
  assert.deepEqual(plan([single('a')], session), { ids: ['A'], deletes: [] })
}

// Pictures: a removal is held back for Undo, and the teacher is warned only when
// the restored picture's file is already gone — once, not on every later undo.
for (const field of [{ imageUrl: 'u' }, { optionMedia: [null, { imageUrl: 'u' }] }, { images: [{ url: 'u' }] }]) {
  const pictured = [single('a', 'A', field)]
  const bare = [single('a', 'A')]
  const session = createPaperSession(['A'], pictured)
  assert.equal(removesPicture(pictured, session), false)
  // The picture alone, or the whole question.
  assert.equal(removesPicture(bare, session), true)
  assert.equal(removesPicture([{ kind: 'pagebreak' }], session), true)
  assert.equal(restoresDeletedPicture(pictured, bare, session), false)
  recordSave(session, { questions: [bare[0].question], idMap: [] })
  assert.equal(removesPicture(bare, session), false)
  assert.equal(restoresDeletedPicture(pictured, bare, session), true)
  assert.equal(restoresDeletedPicture(pictured, pictured, session), false)
}

// Folds chain; an edit in between breaks the chain.
{
  const folds = new WeakMap()
  const a = [], b = [], c = [], edited = []
  folds.set(b, a); folds.set(c, b)
  assert.equal(isSaveFold(c, a, folds), true)
  assert.equal(isSaveFold(edited, a, folds), false)
}

assert.equal(await settleWithin(Promise.resolve(), 50), 'done')
assert.equal(await settleWithin(Promise.reject(new Error('x')), 50), 'failed')
assert.equal(await settleWithin(new Promise(() => {}), 5), 'waiting')

console.log('✓ paper save core')
