/**
 * src/features/adminPastPapers/lib/paperCoverCore.test.js → test:paper-cover-pictures
 *
 * Plain node. Which papers get a cover picture for the Papers list, and how
 * page 1 is cropped.
 */
import assert from 'node:assert/strict'
import {
  COVER_TOP_FRACTION, COVER_WIDTH, coverAssets, coverCropRect, coverRunSummary, hasCover, papersNeedingCover,
} from './paperCoverCore.js'

let failures = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}

console.log('Paper cover pictures')

test('the crop keeps the top of page 1 and saves it at most 720px wide', () => {
  const r = coverCropRect(1500, 2121)
  assert.equal(r.sx, 0)
  assert.equal(r.sy, 0)
  assert.equal(r.sw, 1500)
  assert.equal(r.sh, Math.round(2121 * COVER_TOP_FRACTION))
  assert.equal(r.dw, COVER_WIDTH)
  assert.equal(r.dh, Math.round((r.sh * COVER_WIDTH) / 1500))
  // A small scan is never blown up.
  assert.equal(coverCropRect(600, 848).dw, 600)
  assert.equal(coverCropRect(0, 100), null)
  assert.equal(coverCropRect(NaN, 100), null)
})

test('the picture is wide, like the card band', () => {
  const r = coverCropRect(1500, 2121)
  assert.ok(r.dw / r.dh > 2 && r.dw / r.dh < 2.6, `ratio ${r.dw / r.dh}`)
})

test('only question-paper files are used, never the mark scheme', () => {
  const p = { assets: [{ path: 'a/ms.pdf', role: 'mark-scheme', contentType: 'application/pdf' }, { path: 'a/p1.jpg', role: 'paper', contentType: 'image/jpeg' }] }
  assert.deepEqual(coverAssets(p).map((a) => a.path), ['a/p1.jpg'])
  assert.deepEqual(coverAssets({ assets: [], pdfPath: 'x/paper.pdf' }).map((a) => a.path), ['x/paper.pdf'])
  assert.deepEqual(coverAssets({ assets: [{ path: 'a/ms.pdf', role: 'mark-scheme' }] }), [])
  assert.deepEqual(coverAssets({}), [])
})

test('papers needing a picture: published, with a file, without one yet', () => {
  const papers = [
    { id: 'a', status: 'published', pdfPath: 'a.pdf' },
    { id: 'b', status: 'published', pdfPath: 'b.pdf', coverTop: { url: 'https://firebasestorage.googleapis.com/x' } },
    { id: 'c', status: 'draft', pdfPath: 'c.pdf' },
    { id: 'd', status: 'published', assets: [] },
    { id: 'e', status: 'published', assets: [{ path: 'e/p1.jpg', role: 'paper', contentType: 'image/jpeg' }] },
  ]
  assert.deepEqual(papersNeedingCover(papers).map((p) => p.id), ['a', 'e'])
  assert.deepEqual(papersNeedingCover(papers, { redo: true }).map((p) => p.id), ['a', 'b', 'e'])
  assert.equal(hasCover(papers[1]), true)
  assert.equal(hasCover(papers[0]), false)
})

test('the run says what happened in plain words', () => {
  assert.equal(coverRunSummary({ made: 1 }), 'Made 1 cover picture.')
  assert.equal(coverRunSummary({ made: 12, failed: 2 }), 'Made 12 cover pictures. 2 could not be made.')
})

if (failures) {
  console.error(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall passing')
