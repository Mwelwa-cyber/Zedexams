import assert from 'node:assert/strict'
import { isNoteAudioFile, contentTypeFor, planNoteAudioUploads } from './noteAudioUpload.js'

let pass = 0
function test(name, fn) { fn(); pass++; console.log(`  ok  ${name}`) }

test('only recordings and their timings may be uploaded', () => {
  assert.equal(isNoteAudioFile('g7sci_n_4_1-mahenga.mp3'), true)
  assert.equal(isNoteAudioFile('g7sci_n_4_1-mahenga.words.json'), true)
  assert.equal(isNoteAudioFile('notes.json'), false)
  assert.equal(isNoteAudioFile('../secret.mp3'), false)
  assert.equal(isNoteAudioFile('a/b.mp3'), false)
  assert.equal(isNoteAudioFile('.mp3'), false)
  assert.equal(isNoteAudioFile(null), false)
})

test('content types', () => {
  assert.equal(contentTypeFor('a.mp3'), 'audio/mpeg')
  assert.equal(contentTypeFor('a.words.json'), 'application/json')
})

test('uploads what Storage lacks or holds different bytes of, and leaves the rest', () => {
  const local = [
    { name: 'a.mp3', size: 10, md5: 'x' },
    { name: 'a.words.json', size: 5, md5: 'y' },
    { name: 'b.mp3', size: 10, md5: 'z' },
    { name: 'README.md', size: 1, md5: 'q' },
  ]
  const remote = new Map([
    ['a.mp3', { size: 10, md5: 'x' }],
    ['a.words.json', { size: 5, md5: 'old' }],
  ])
  const plan = planNoteAudioUploads(local, remote)
  assert.deepEqual(plan.same, ['a.mp3'])
  assert.deepEqual(plan.upload, ['a.words.json', 'b.mp3'])
  assert.deepEqual(plan.skipped, ['README.md'])
})

console.log(`noteAudioUpload: ${pass} passed`)
