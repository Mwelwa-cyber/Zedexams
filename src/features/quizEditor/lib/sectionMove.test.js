import assert from 'node:assert/strict'
import { moveSectionInGroup, moveTargetIndex } from './sectionMove.js'
import { sectionCardKey, withContentRevision } from './contentRevision.js'
import { plainOptionText } from './plainOptionText.js'

const q = (id, partId = null) => ({ id, kind: 'standalone', question: { partId } })
const p = (id, partId = null) => ({ id, kind: 'passage', partId, passage: {} })
const ids = (list) => list.map((s) => s.id).join('')

// a and c share Part 1; b sits between them in the flat list, in Part 2.
const list = [q('a', 'p1'), q('b', 'p2'), p('c', 'p1'), q('d')]
assert.equal(ids(moveSectionInGroup(list, 0, 1)), 'cbad', 'swaps with the next card of the same Part')
assert.equal(ids(moveSectionInGroup(list, 2, -1)), 'cbad')
assert.equal(moveTargetIndex(list, 1, 1), -1, 'alone in its Part: nowhere to go')
assert.equal(moveTargetIndex(list, 0, -1), -1)
assert.equal(moveSectionInGroup(list, 3, 1), list, 'nothing to do returns the same list')
assert.equal(ids(moveSectionInGroup([q('a'), q('b')], 1, -1)), 'ba', 'with no Parts it is a plain swap')

const section = q('a')
assert.equal(sectionCardKey(section), 'a')
const once = withContentRevision(section)
assert.notEqual(sectionCardKey(once), sectionCardKey(section))
assert.notEqual(sectionCardKey(withContentRevision(once)), sectionCardKey(once))

assert.equal(plainOptionText('  Hello , world '), '  Hello , world ', 'exact characters are kept')
assert.equal(plainOptionText('<p>receive</p>'), 'receive')
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'receive' }] }] }
assert.equal(plainOptionText(doc), 'receive')
assert.equal(plainOptionText(JSON.stringify(doc)), 'receive')
assert.equal(plainOptionText(null), '')

console.log('sectionMove tests passed')
