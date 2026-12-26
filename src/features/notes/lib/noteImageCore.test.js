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

test('bundledNotePath gives the small copy for the bundled path and the full site address', () => {
  assert.equal(bundledNotePath('/notes/a.jpg', ORIGIN), '/notes/a.webp')
  assert.equal(bundledNotePath('https://zedexams.com/notes/a.png', ORIGIN), '/notes/a.webp')
  assert.equal(bundledNotePath('https://www.zedexams.com/notes/a.jpg', ORIGIN), '/notes/a.webp')
  assert.equal(bundledNotePath('https://zedexams.com/notes/a.gif', ORIGIN), '/notes/a.gif')
  assert.equal(bundledNotePath('https://zedexams.com/notes/audio/a/v1.mp3', ORIGIN), '/notes/audio/a/v1.mp3')
  assert.equal(bundledNotePath('https://firebasestorage.googleapis.com/v0/b/x/o/notes%2Fa.jpg', ORIGIN), null)
  assert.equal(bundledNotePath('https://evil.example/notes/a.jpg', ORIGIN), null)
  assert.equal(bundledNotePath('/images/a.jpg', ORIGIN), null)
  assert.equal(bundledNotePath(undefined, ORIGIN), null)
})

test('website loads the small copy, then the picture as written', () => {
  assert.deepEqual(noteImageSources('/notes/a.jpg', { native: false, origin: ORIGIN }), { src: '/notes/a.webp', fallback: '/notes/a.jpg' })
  assert.deepEqual(noteImageSources('https://zedexams.com/notes/a.jpg', { native: false, origin: ORIGIN }), { src: '/notes/a.webp', fallback: '/notes/a.jpg' })
})

test('a moving picture has no small copy, so nothing to fall back to on the website', () => {
  assert.deepEqual(noteImageSources('/notes/a.gif', { native: false, origin: ORIGIN }), { src: '/notes/a.gif', fallback: null })
})

test('app tries the bundled copy, then the live site', () => {
  assert.deepEqual(noteImageSources('/notes/a.jpg', { native: true, origin: ORIGIN }), { src: '/notes/a.webp', fallback: 'https://zedexams.com/notes/a.webp' })
  assert.deepEqual(noteImageSources('https://www.zedexams.com/notes/a.jpg', { native: true, origin: ORIGIN }), { src: '/notes/a.webp', fallback: 'https://zedexams.com/notes/a.webp' })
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
