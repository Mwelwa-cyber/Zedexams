// Run: npm run test:note-image-core  (also via npm run test:all)
//
// Where note pictures load from on the website and in the Android app.

import assert from 'node:assert/strict'
import { bundledNotePath, noteImageSources, withWebNotePictures } from './noteImageCore.js'

const ORIGIN = 'https://zedexams.com'

let pass = 0
function test(name, fn) {
  try { fn(); pass += 1; console.log(`  ok  ${name}`) }
  catch (err) { console.error(`  XX  ${name} — ${err.message}`); process.exitCode = 1 }
}

console.log('\nnote image core')

test('bundledNotePath accepts the bundled path and the full site address', () => {
  assert.equal(bundledNotePath('/notes/a.jpg', ORIGIN), '/notes/a.jpg')
  assert.equal(bundledNotePath('https://zedexams.com/notes/a.jpg', ORIGIN), '/notes/a.jpg')
  assert.equal(bundledNotePath('https://www.zedexams.com/notes/a.jpg', ORIGIN), '/notes/a.jpg')
  assert.equal(bundledNotePath('https://firebasestorage.googleapis.com/v0/b/x/o/notes%2Fa.jpg', ORIGIN), null)
  assert.equal(bundledNotePath('https://evil.example/notes/a.jpg', ORIGIN), null)
  assert.equal(bundledNotePath('/images/a.jpg', ORIGIN), null)
  assert.equal(bundledNotePath(undefined, ORIGIN), null)
})

test('website loads its own copy with no fallback', () => {
  assert.deepEqual(noteImageSources('/notes/a.jpg', { native: false, origin: ORIGIN }), { src: '/notes/a.jpg', fallback: null })
  assert.deepEqual(noteImageSources('https://zedexams.com/notes/a.jpg', { native: false, origin: ORIGIN }), { src: '/notes/a.jpg', fallback: null })
})

test('app tries the bundled copy, then the live site', () => {
  assert.deepEqual(noteImageSources('/notes/a.jpg', { native: true, origin: ORIGIN }), { src: '/notes/a.jpg', fallback: 'https://zedexams.com/notes/a.jpg' })
  assert.deepEqual(noteImageSources('https://www.zedexams.com/notes/a.jpg', { native: true, origin: ORIGIN }), { src: '/notes/a.jpg', fallback: 'https://zedexams.com/notes/a.jpg' })
})

test('other pictures pass through untouched', () => {
  const up = 'https://firebasestorage.googleapis.com/v0/b/x/o/a.png?alt=media'
  assert.deepEqual(noteImageSources(up, { native: true, origin: ORIGIN }), { src: up, fallback: null })
  assert.deepEqual(noteImageSources('data:image/png;base64,AA', { native: true, origin: ORIGIN }), { src: 'data:image/png;base64,AA', fallback: null })
})

test('withWebNotePictures writes bundled urls as site addresses, deep, without mutating', () => {
  const blocks = [
    { type: 'image', url: '/notes/a.jpg', caption: 'A /notes/ mention stays' },
    { type: 'tapexplore', items: [{ name: 'x', url: '/notes/b.jpg' }, { name: 'y', url: 'https://cdn.example/c.png' }] },
    { type: 'labeldiagram', url: '/notes/d.jpg', items: [] },
  ]
  const out = withWebNotePictures(blocks, ORIGIN)
  assert.equal(out[0].url, 'https://zedexams.com/notes/a.jpg')
  assert.equal(out[0].caption, 'A /notes/ mention stays')
  assert.equal(out[1].items[0].url, 'https://zedexams.com/notes/b.jpg')
  assert.equal(out[1].items[1].url, 'https://cdn.example/c.png')
  assert.equal(out[2].url, 'https://zedexams.com/notes/d.jpg')
  assert.equal(blocks[0].url, '/notes/a.jpg')
})

console.log(`\n${pass} passed`)
