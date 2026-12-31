/**
 * Regression tests for the Assessment Studio Word (.docx) export.
 *
 * Guards two bugs:
 *   1. Question pictures showed in the studio preview but were missing from
 *      the downloaded Word paper: docx v9 requires `ImageRun.type`, and an
 *      undefined type makes Word silently drop the embedded image (the media
 *      part is written as `<hash>.undefined`).
 *   2. The whole Word download produced a file Word couldn't open ("unreadable
 *      content") when any question carried characters XML 1.0 forbids — stray
 *      control bytes from imported/pasted/OCR'd papers. sanitizeXmlText strips
 *      them at the single run-text funnel.
 *
 * Run: node src/utils/assessmentToDocx.test.js
 */

import { Document, ImageRun, Packer, Paragraph } from 'docx'
import { unzipSync, strFromU8 } from 'fflate'
import { buildDocxDocument, buildAnswerSheetDocument, buildDiagramIdentifySvg, detectImageType, sanitizeXmlText } from './assessmentToDocx.js'
import { DEFAULT_ANSWER_LINES } from './assessmentPaperLayout.js'
import { clearImageBytesCache } from './fetchImageBytes.js'

// fetchImageBytes caches successful byte results per URL for the session.
// These scenarios deliberately reuse the same imageUrl with different fetch
// stubs (success in one case, failure in another), so each clears the cache
// first — otherwise a prior success leaks in and masks the case under test.

let failures = 0
function assert(cond, msg) {
  if (cond) {
    console.log(`  ✓ ${msg}`)
  } else {
    failures += 1
    console.error(`  ✗ ${msg}`)
  }
}

// Minimal valid PNG (1×1 transparent pixel).
const PNG_1x1 = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
])

console.log('detectImageType — magic-byte sniffing')
assert(detectImageType(PNG_1x1) === 'png', 'PNG header → png')
assert(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) === 'jpg', 'JPEG header → jpg')
assert(detectImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38])) === 'gif', 'GIF header → gif')
assert(detectImageType(new Uint8Array([0x42, 0x4d, 0x00, 0x00])) === 'bmp', 'BMP header → bmp')
assert(detectImageType(new Uint8Array([0x00, 0x01, 0x02, 0x03])) === 'png', 'unknown header → png fallback')
assert(detectImageType(null) === 'png', 'null bytes → png fallback')
// WEBP (RIFF....WEBP) must be recognised so it can be transcoded to PNG —
// docx cannot embed WEBP, and the picture bank stores uploads in their
// original format. Mislabelling it as png would write a broken media part.
const WEBP_HEADER = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
assert(detectImageType(WEBP_HEADER) === 'webp', 'WEBP header → webp')

console.log('\nPacked .docx embeds a real image part (not <hash>.undefined)')
const doc = new Document({
  sections: [{
    children: [new Paragraph({
      children: [new ImageRun({
        type: detectImageType(PNG_1x1),
        data: PNG_1x1,
        transformation: { width: 100, height: 100 },
      })],
    })],
  }],
})

const buf = await Packer.toBuffer(doc)
// Zip stores entry filenames as plain bytes in local/central headers, so
// we can scan the raw buffer for the media part name.
const asText = Buffer.from(buf).toString('latin1')
assert(asText.includes('media/'), 'document contains a word/media image part')
assert(asText.includes('.png'), 'image part carries the .png extension')
assert(!asText.includes('.undefined'), 'no .undefined media part (the dropped-image bug)')

console.log('\nWEBP picture is never embedded as a broken media part')
// Transcoding WEBP→PNG needs a browser canvas. Without a DOM (this node
// harness) the exporter must skip the WEBP image rather than ship raw WEBP
// bytes under a .png/.undefined name that Word would render broken.
const realFetch = globalThis.fetch

// A ruled answer line: a tab to the right-hand margin with an underscore leader.
const RULED_LINE = /<w:tab w:val="right" w:pos="\d+" w:leader="underscore"\/>/g
clearImageBytesCache()
globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => WEBP_HEADER.buffer.slice(0) })
try {
  const webpDoc = await buildDocxDocument(
    { title: 'Pic Test', subject: 'Science', showNameField: true, showDateField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Identify the picture.', imageUrl: 'https://example/pic.webp', marks: 1 }],
    { mode: 'paper' },
  )
  const webpText = Buffer.from(await Packer.toBuffer(webpDoc)).toString('latin1')
  assert(!webpText.includes('.undefined'), 'WEBP question → no .undefined media part')
  assert(!webpText.includes('media/'), 'WEBP question → no broken media part when transcoding is unavailable')
} finally {
  globalThis.fetch = realFetch
}

console.log('\nCORS-poisoned cache → exporter retries and still embeds the image')
// The studio preview loads the image with a plain <img>, poisoning the HTTP
// cache with a no-CORS (header-less) response. The first mode:'cors' fetch
// therefore rejects with a CORS error; the exporter must retry with
// `cache: 'reload'` and recover the bytes so the diagram still lands in the
// download. Without the retry the image silently vanished from the paper even
// though it showed in the preview.
{
  let calls = 0
  clearImageBytesCache()
  globalThis.fetch = async (_url, opts) => {
    calls += 1
    // First attempt mimics the poisoned-cache CORS rejection; the reload
    // attempt (cache:'reload') gets a fresh response with the bytes.
    if ((opts && opts.cache) !== 'reload') throw new TypeError('Failed to fetch (CORS)')
    return { ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) }
  }
  try {
    const recoveredDoc = await buildDocxDocument(
      { title: 'Pic Test', subject: 'Science', showNameField: true, showDateField: true },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Identify the diagram.', imageUrl: 'https://example/diagram.png', marks: 1 }],
      { mode: 'paper' },
    )
    const recoveredText = Buffer.from(await Packer.toBuffer(recoveredDoc)).toString('latin1')
    assert(calls >= 2, 'first (poisoned-cache) fetch failed, exporter retried with cache:reload')
    assert(recoveredText.includes('media/') && recoveredText.includes('.png'), 'retried fetch → image embedded as a real media part')
    assert(!recoveredText.includes('could not be embedded'), 'retried fetch → no fallback placeholder')
  } finally {
    globalThis.fetch = realFetch
  }
}

console.log('\nBucket CORS missing → exporter falls back to the same-origin image proxy')
// When the bucket returns NO CORS headers at all (config missing or applied to
// the wrong bucket name), every direct fetch — including the cache:'reload'
// retry — rejects. The exporter must then read the bytes through the same-origin
// /api/image-proxy and still embed the figure, instead of dropping a placeholder.
{
  let proxyHit = false
  clearImageBytesCache()
  globalThis.fetch = async (url, _opts) => {
    if (String(url).includes('/api/image-proxy')) {
      proxyHit = true
      return { ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) }
    }
    // Every direct (cross-origin) attempt fails with a CORS error.
    throw new TypeError('Failed to fetch (CORS)')
  }
  try {
    const proxiedDoc = await buildDocxDocument(
      { title: 'Pic Test', subject: 'Science', showNameField: true, showDateField: true },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Identify the diagram.', imageUrl: 'https://firebasestorage.googleapis.com/v0/b/examsprepzambia.firebasestorage.app/o/x.png?alt=media&token=t', marks: 1 }],
      { mode: 'paper' },
    )
    const proxiedText = Buffer.from(await Packer.toBuffer(proxiedDoc)).toString('latin1')
    assert(proxyHit, 'direct CORS fetch failed → exporter requested the same-origin proxy')
    assert(proxiedText.includes('media/') && proxiedText.includes('.png'), 'proxy fetch → image embedded as a real media part')
    assert(!proxiedText.includes('could not be embedded'), 'proxy fetch → no fallback placeholder')
  } finally {
    globalThis.fetch = realFetch
  }
}

console.log('\nProxy returns the SPA fallback (rewrite not live) → fail closed, no garbage embed')
// If the /api/image-proxy Hosting rewrite isn't live yet, the request resolves
// to the SPA's index.html (HTTP 200, text/html). The exporter must NOT embed
// those HTML bytes as a PNG (a fresh broken-image bug) — it must reject the
// non-image response and drop the visible placeholder instead.
{
  clearImageBytesCache()
  globalThis.fetch = async (url) => {
    if (String(url).includes('/api/image-proxy')) {
      return {
        ok: true,
        headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
        arrayBuffer: async () => new TextEncoder().encode('<!doctype html><html><body>app</body></html>').buffer,
      }
    }
    throw new TypeError('Failed to fetch (CORS)')
  }
  try {
    const htmlDoc = await buildDocxDocument(
      { title: 'Pic Test', subject: 'Science', showNameField: true, showDateField: true },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Identify the diagram.', imageUrl: 'https://firebasestorage.googleapis.com/v0/b/examsprepzambia.firebasestorage.app/o/x.png?alt=media&token=t', marks: 1 }],
      { mode: 'paper' },
    )
    const docXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(htmlDoc)))['word/document.xml'])
    assert(docXml.includes('could not be embedded'), 'HTML fallback response → visible placeholder, not embedded')
    assert(!docXml.includes('media/'), 'HTML fallback response → no media part written')
  } finally {
    globalThis.fetch = realFetch
  }
}

console.log('\nUnreadable image → visible fallback placeholder (not a silent gap)')
// When the image bytes can't be read (e.g. Storage CORS not applied, or a
// dead URL), fetchImageBytes returns null. The exporter must drop a visible
// dashed placeholder into the paper so the diagram gap is obvious — this is
// the belt to the cors.json braces.
clearImageBytesCache()
globalThis.fetch = async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })
try {
  const stats = { failedImages: [] }
  const failDoc = await buildDocxDocument(
    { title: 'Pic Test', subject: 'Science', showNameField: true, showDateField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Identify the diagram.', imageUrl: 'https://example/diagram.png', imageAlt: 'water cycle', marks: 1 }],
    { mode: 'paper', stats },
  )
  const buf = await Packer.toBuffer(failDoc)
  const docXml = strFromU8(unzipSync(new Uint8Array(buf))['word/document.xml'])
  assert(docXml.includes('could not be embedded'), 'unreadable image → fallback placeholder text in the paper')
  assert(!docXml.includes('media/'), 'unreadable image → no broken media part')
  // The failure must also be REPORTED, not just marked in the document —
  // downloadAssessmentDocx counts these so the studio can toast a warning
  // instead of shipping a silently-degraded paper.
  assert(stats.failedImages.length === 1, 'unreadable image → counted in stats.failedImages')
  assert(stats.failedImages[0] === 'water cycle', 'failure records the figure label')
} finally {
  globalThis.fetch = realFetch
}

console.log('\nXML-illegal control characters are stripped (the corrupt-.docx bug)')
// Word reports "unreadable content" and refuses to open a .docx whose XML
// carries characters XML 1.0 forbids. Imported papers (scanned PDFs, pasted
// Word, OCR) routinely smuggle in stray control bytes, so a single one
// silently broke the whole Word download. The control bytes are built via
// fromCharCode so this source file stays free of raw control characters.
const NUL = String.fromCharCode(0)
const BS = String.fromCharCode(8)
const US = String.fromCharCode(31)
const NONCHAR = String.fromCharCode(0xfffe) + String.fromCharCode(0xffff)
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/

assert(sanitizeXmlText(`a${NUL}b${BS}c${US}d`) === 'abcd', 'control chars (NUL / BS / US) are removed')
assert(sanitizeXmlText('keep\tthese\nlegal\rchars') === 'keep\tthese\nlegal\rchars', 'tab / newline / CR are kept (legal XML)')
assert(sanitizeXmlText('emoji 🦅 stays') === 'emoji 🦅 stays', 'surrogate pairs (emoji) survive')
assert(sanitizeXmlText(`non${NONCHAR}char`) === 'nonchar', 'the two XML non-characters are removed')

// End-to-end: a question whose title / text / options carry control bytes
// must still pack into a well-formed document.xml (no raw control char leaks).
const dirtyDoc = await buildDocxDocument(
  { title: `Dirty${US}Paper`, subject: 'Science', showNameField: true },
  [{
    id: 'q1', order: 1, type: 'mcq',
    text: `Pick the${BS} right one`,
    options: [`good${NUL}`, 'bad', 'ugly', 'fine'],
    correctAnswer: 0, marks: 1,
  }],
  { mode: 'paper' },
)
const dirtyXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(dirtyDoc)))['word/document.xml'])
assert(!CONTROL_RE.test(dirtyXml), 'packed document.xml contains no raw XML-illegal control characters')
assert(dirtyXml.includes('right one'), 'sanitised question text still renders')

console.log('\nIdentify-mode markers are composited onto the Word image (buildDiagramIdentifySvg)')
// Word can't overlay positioned elements on an inline image, so identify
// papers used to embed a bare image whose numbered answer blanks pointed at
// invisible markers. We now bake numbered circles + leader lines into one PNG;
// this guards the pure SVG builder (the raster step is browser-only).
{
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA',
    width: 400,
    height: 300,
    labels: [
      { x: 0.25, y: 0.25, tx: 0.4, ty: 0.4, text: '' },
      { x: 0.5, y: 0.5, text: 'Aorta' },
      { x: 0.75, y: 0.75, tx: 0.6, ty: 0.6, text: '' },
    ],
  })
  assert(svg.startsWith('<svg') && svg.includes('viewBox="0 0 400 300"'), 'emits an SVG with the image viewBox')
  assert(svg.includes('<image href="data:image/png;base64,AAAA"'), 'inlines the image as the base layer')
  // One numbered <text> per hotspot, numbered 1..N in placement order — even
  // the two blank-text hotspots get a number (that is the whole point).
  assert((svg.match(/<text /g) || []).length === 3, 'one numbered marker per hotspot (blank text included)')
  assert(svg.includes('>1</text>') && svg.includes('>2</text>') && svg.includes('>3</text>'), 'markers are numbered 1, 2, 3 in order')
  // Leader lines only for hotspots that carry a target tip (2 of the 3 here).
  assert((svg.match(/<line /g) || []).length === 2, 'a leader line is drawn only for hotspots with a target tip')
}
{
  // No labels → just the image, no markers (defensive: never throws on empty).
  const svg = buildDiagramIdentifySvg({ href: 'data:image/png;base64,AAAA', width: 100, height: 100, labels: [] })
  assert((svg.match(/<text /g) || []).length === 0, 'no labels → no numbered markers')
  assert(svg.includes('<image '), 'no labels → still renders the base image')
}

console.log('\nTrue/False renders as a 2-option list + a marking-key answer')
// A true/false question used to print only its stem in the Word paper — no
// True/False options, no answer in the marking key — because renderQuestion
// had no `tf` branch. It now renders through the MCQ branch.
{
  const paperDoc = await buildDocxDocument(
    { title: 'TF Test', subject: 'Science', showNameField: true },
    [{ id: 'q1', order: 1, type: 'tf', text: 'The sun is a star.', options: ['True', 'False'], correctAnswer: 0, marks: 1 }],
    { mode: 'paper' },
  )
  const paperXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(paperDoc)))['word/document.xml'])
  assert(paperXml.includes('True') && paperXml.includes('False'), 'tf paper prints the True / False options')

  const schemeDoc = await buildDocxDocument(
    { title: 'TF Test', subject: 'Science', showNameField: true },
    [{ id: 'q1', order: 1, type: 'tf', text: 'The sun is a star.', options: ['True', 'False'], correctAnswer: 0, marks: 1 }],
    { mode: 'scheme' },
  )
  const schemeXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(schemeDoc)))['word/document.xml'])
  assert(schemeXml.includes('Answer'), 'tf marking key prints an Answer line')
}
{
  // The legacy 'truefalse' spelling folds onto 'tf' in buildQuestionBlock, so
  // it renders the same — even without an explicit options array.
  const doc = await buildDocxDocument(
    { title: 'TF Test', subject: 'Science', showNameField: true },
    [{ id: 'q1', order: 1, type: 'truefalse', text: 'Water boils at 100°C.', correctAnswer: 1, marks: 1 }],
    { mode: 'paper' },
  )
  const xml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
  assert(xml.includes('True') && xml.includes('False'), "aliased 'truefalse' still prints True / False options")
}

console.log('\nThe paper banner is a REAL Word header, not body text')
// The school / title / subject banner used to be the first few lines of body
// text. It is now a real Word first-page header (paperSectionShell), so it sits
// in the header region and prints once at the top — matching the preview / PDF.
{
  const doc = await buildDocxDocument(
    { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7', assessmentType: 'end_of_term', term: '2', showNameField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Name a planet.', marks: 1 }],
    { mode: 'paper' },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(doc)))
  const headerParts = Object.keys(files).filter((n) => /word\/header\d+\.xml/.test(n))
  const headerXml = headerParts.map((n) => strFromU8(files[n])).join('\n')
  const docXml = strFromU8(files['word/document.xml'])
  assert(headerParts.length >= 1, 'document carries a real Word header part')
  // "GRADE 7", not "GRADE SEVEN": the paper prints the grade the teacher typed
  // unless it has selected the written-number style (§9, paperMetadata.js). The
  // unconditional word lookup this replaced was a rename nobody asked for.
  assert(headerXml.includes('KABULONGA PRIMARY') && headerXml.includes('GRADE 7'), 'school name + paper title live in the header part')
  assert(!headerXml.includes('GRADE SEVEN'), 'the grade is not silently reworded')
  assert(!docXml.includes('KABULONGA PRIMARY'), 'banner is NOT duplicated into the document body')
  assert(docXml.includes('<w:titlePg/>'), 'section is flagged titlePage so the banner prints once (page 1)')
  // "Name", not "Pupil's Name": Word used to hard-code its own label while the
  // preview and the PDF printed "NAME", so the same paper said two different
  // things depending on where you read it. All three now take the label off the
  // block (§9), and a paper that wants "Pupil's Name" selects it.
  assert(docXml.includes('Name'), 'the document body still begins at the learner fields')
}

{
  const doc = await buildDocxDocument(
    { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7', nameFieldStyle: 'pupil', showNameField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Name a planet.', marks: 1 }],
    { mode: 'paper' },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(doc)))
  const docXml = strFromU8(files['word/document.xml'])
  assert(docXml.includes("Pupil"), 'the chosen name-field label reaches Word')
}

// …and the written-number style is still available to a school whose house
// style wants it, on the same paper.
{
  const doc = await buildDocxDocument(
    { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7', gradeNumberStyle: 'word', assessmentType: 'end_of_term', term: '2' },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Name a planet.', marks: 1 }],
    { mode: 'paper' },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(doc)))
  const headerXml = Object.keys(files)
    .filter((n) => /word\/header\d+\.xml/.test(n))
    .map((n) => strFromU8(files[n])).join('\n')
  assert(headerXml.includes('GRADE SEVEN'), 'the written-number style still produces GRADE SEVEN')
}

console.log('\nFree-plan export composes the watermark INTO the paper headers')
{
  const doc = await buildDocxDocument(
    { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7', showNameField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Q', marks: 1 }],
    { mode: 'paper', attribution: true },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(doc)))
  const headerXmls = Object.keys(files).filter((n) => /word\/header\d+\.xml/.test(n)).map((n) => strFromU8(files[n]))
  const footerParts = Object.keys(files).filter((n) => /word\/footer\d+\.xml/.test(n))
  // A first-page header (banner + watermark) AND a running header (watermark)
  // for pages 2+ — a Word section has one header per type, so the banner and the
  // watermark must share the first-page header.
  assert(headerXmls.length >= 2, 'free-plan paper has both a first-page and a running header')
  assert(headerXmls.every((x) => x.includes('textpath')), 'every header part carries the diagonal watermark')
  assert(headerXmls.some((x) => x.includes('GRADE')), 'the first-page header still carries the banner')
  assert(footerParts.length >= 1, 'free-plan paper carries the attribution footer')
}
{
  // Paid / admin export stays completely clean.
  const doc = await buildDocxDocument(
    { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7', showNameField: true },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Q', marks: 1 }],
    { mode: 'paper', attribution: false },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(doc)))
  const headerXml = Object.keys(files).filter((n) => /word\/header\d+\.xml/.test(n)).map((n) => strFromU8(files[n])).join('')
  assert(!headerXml.includes('textpath'), 'paid export has no watermark in the header')
  const footerXml = Object.keys(files).filter((n) => /word\/footer\d+\.xml/.test(n)).map((n) => strFromU8(files[n])).join('')
  assert(footerXml.includes('NUMPAGES') && !footerXml.includes('ZedExams'), 'paid export has the page number in its footer and no attribution')
}

console.log('\nInstructions box matches the preview label (Instructions vs Marking key)')
{
  const paper = await buildDocxDocument(
    { subject: 'Science', grade: '7', coverInstructions: 'Answer all questions.' },
    [{ id: 'q1', order: 1, type: 'mcq', text: 'Q', options: ['a', 'b'], correctAnswer: 0, marks: 1 }],
    { mode: 'paper' },
  )
  const paperXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(paper)))['word/document.xml'])
  assert(paperXml.includes('Instructions') && !/marking key/i.test(paperXml), 'paper mode prints the "Instructions" label')

  // The marking key always says so, with or without cover instructions.
  const scheme = await buildDocxDocument(
    { subject: 'Science', grade: '7' },
    [{ id: 'q1', order: 1, type: 'mcq', text: 'Q', options: ['a', 'b'], correctAnswer: 0, marks: 1 }],
    { mode: 'scheme' },
  )
  const schemeXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(scheme)))['word/document.xml'])
  assert(schemeXml.includes('MARKING KEY'), 'scheme mode prints "MARKING KEY" even with no cover text')
}

console.log('\nEssay answer space honours the shared line-count constant (preview parity)')
{
  // Learner fields off, so the only ruled lines in the body are the essay's.
  const doc = await buildDocxDocument(
    { subject: 'English', grade: '7', showNameField: false, showDateField: false, showMarksField: false },
    [{ id: 'q1', order: 1, type: 'essay', text: 'Write about your school.', marks: 10 }],
    { mode: 'paper' },
  )
  const docXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
  const ruled = (docXml.match(RULED_LINE) || []).length
  assert(ruled === DEFAULT_ANSWER_LINES.essay, `essay prints DEFAULT_ANSWER_LINES.essay (${DEFAULT_ANSWER_LINES.essay}) ruled lines, got ${ruled}`)
}

console.log('\nA lettered part has room for its answer, and a gap never starts a row by itself')
{
  const doc = await buildDocxDocument(
    { subject: 'Biology', grade: '7', showNameField: false, showDateField: false, showMarksField: false },
    [
      { id: 'q1', order: 1, type: 'short_answer', text: 'A flower was cut open.', subParts: [
        { text: 'Name ONE type of gamete.', marks: 1 },
        { text: 'Describe the process of fertilisation.', marks: 3 },
        { text: 'Pollen lands on the ____.', marks: 1 },
      ] },
      { id: 'q2', order: 2, type: 'fill_blanks', text: 'Complete.', marks: 1, statements: [{ text: 'Food goes to the ____.', answers: ['stomach'] }] },
    ],
    { mode: 'paper' },
  )
  const docXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
  const ruled = (docXml.match(RULED_LINE) || []).length
  assert(ruled === 4, `one full line for each mark of the two questions, got ${ruled}`)
  assert((docXml.match(/>the\u00a0</g) || []).length === 2, 'each gap is held to the word before it')
  assert(docXml.includes('……….<') && docXml.includes('__________.<'), 'the full stop stays with its gap')
}

console.log('\nDrawing canvas prints ABOVE the ruled answer lines (preview block order)')
{
  const doc = await buildDocxDocument(
    { subject: 'Art', grade: '7', showNameField: false, showDateField: false, showMarksField: false },
    [{ id: 'q1', order: 1, type: 'essay', text: 'Sketch and describe a plant.', marks: 10, drawingHeight: 160 }],
    { mode: 'paper' },
  )
  const docXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
  const canvasAt = docXml.indexOf('w:trHeight')   // the fixed-height drawing-canvas table row
  const firstLineAt = docXml.search(RULED_LINE)      // the first ruled answer line
  assert(canvasAt > -1 && firstLineAt > -1, 'both the drawing canvas and the ruled lines are present')
  assert(canvasAt < firstLineAt, 'drawing canvas comes before the ruled answer lines, like the preview')
}

console.log('\nLabelled-diagram markers composite onto the Word image (buildDiagramIdentifySvg mode:labeled)')
{
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA',
    width: 400, height: 300, mode: 'labeled',
    labels: [
      { x: 0.25, y: 0.25, tx: 0.4, ty: 0.4, text: 'Aorta' },
      { x: 0.6, y: 0.6, text: 'Vena cava' },
      { x: 0.8, y: 0.8, text: '' }, // empty → no pill
    ],
  })
  assert((svg.match(/<rect /g) || []).length === 2, 'one pill box per non-empty label (the blank one is skipped)')
  assert(svg.includes('>Aorta</text>') && svg.includes('>Vena cava</text>'), 'pills carry the label TEXT, not a number')
  assert((svg.match(/<line /g) || []).length === 1, 'a leader line is drawn only for the label with a target tip')
  assert(!svg.includes('>1</text>'), 'labelled mode does not number the markers (that is identify mode)')
}
{
  // Special characters in a label are XML-escaped so the composited SVG stays valid.
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 100, height: 100, mode: 'labeled',
    labels: [{ x: 0.5, y: 0.5, text: 'H2O <gas> & air' }],
  })
  assert(svg.includes('H2O &lt;gas&gt; &amp; air'), 'label text is XML-escaped in the pill')
}

console.log('\nThe printability check never reports a false clean bill (§4.2)')
{
  // The sampler needs a canvas, which this node harness has not got. What must
  // hold in that case is that nothing is claimed: an unsampled figure is
  // reported as neither printable nor unprintable, so a teacher is never told
  // a paper is fine when it was never checked.
  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  try {
    const stats = { failedImages: [], unprintableFigures: [] }
    await buildDocxDocument(
      { subject: 'Science', grade: '7', showNameField: false, showDateField: false, showMarksField: false },
      [{
        id: 'q1', order: 1, type: 'diagram', marks: 1, text: 'Name the parts.',
        imageUrl: 'https://example/heart.png',
      }],
      { mode: 'paper', stats },
    )
    assert(stats.unprintableFigures.length === 0,
      'no DOM to sample with → no printability claim either way')
  } finally {
    globalThis.fetch = realFetch
  }
}

console.log('\nThe Word marking key names the parts on the figure (§4.3)')
{
  const labels = [
    { x: 0.25, y: 0.3, text: 'Aorta' },
    { x: 0.6, y: 0.55, text: 'Left ventricle' },
  ]
  const learner = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 400, height: 300, labels, mode: 'identify',
  })
  const key = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 400, height: 300, labels,
    mode: 'identify', answerKey: true,
  })
  // The assertion that matters most: an answer must never reach the learner.
  assert(!learner.includes('Aorta') && !learner.includes('Left ventricle'),
    'the learner overlay carries no answer text')
  assert(key.includes('>Aorta</text>') && key.includes('>Left ventricle</text>'),
    'the marking key names the parts on the picture')
  // Correspondence: the numbered markers must be in identical positions, or the
  // learner's "2" and the marker's "2" would be different parts.
  const circles = (svg) => (svg.match(/<circle cx="[\d.]+" cy="[\d.]+" r="\d+" fill="#000"/g) || [])
  assert(circles(learner).length === 2, 'the learner copy has both numbered markers')
  assert(circles(learner).join('|') === circles(key).join('|'),
    'and the key puts them in exactly the same places')
  assert(key.includes('#047857'), 'the answers are drawn in the marking-key green')
}
{
  // answerKey is meaningless for a labelled (annotation) diagram — "5 cm" is
  // part of the question, not an answer to withhold.
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 200, height: 200, mode: 'labeled',
    answerKey: true, labels: [{ x: 0.5, y: 0.9, text: '5 cm' }],
  })
  assert((svg.match(/>5 cm</g) || []).length === 1, 'an annotation is drawn once, not duplicated')
  assert(!svg.includes('#047857'), 'and never restyled as an answer')
}

console.log('\nThe level\'s band is scoped to one document, not the process (§4.2)')
{
  // The band is module state — the figure sizing sits a dozen frames below the
  // entry point. That made it leak: the SBA export called the shared block
  // renderer directly and never set a band, so its figures were sized against
  // whatever an earlier assessment download happened to leave behind. Every
  // entry point now scopes it and restores the previous value on the way out.
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  const figureQ = [{
    id: 'q1', order: 1, type: 'diagram', marks: 1, text: 'Look at the picture.',
    imageUrl: 'https://example/pic.png', imageWidth: 'small',
  }]
  const emu = async (grade) => {
    const doc = await buildDocxDocument(
      { subject: 'Science', grade, showNameField: false, showDateField: false, showMarksField: false },
      figureQ, { mode: 'paper' },
    )
    const xml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
    const m = /<wp:extent cx="(\d+)"/.exec(xml)
    return m ? Number(m[1]) : 0
  }
  const nurseryFirst = await emu('ECE_N')
  const formFour = await emu('11')
  const nurseryAgain = await emu('ECE_N')
  assert(nurseryFirst > formFour, `Nursery figures are bigger than Form 4 ones (${nurseryFirst} vs ${formFour})`)
  assert(nurseryFirst === nurseryAgain, 'and a Nursery paper renders the same after a Form 4 one (no leak)')
  // The Form 4 paper must not have inherited the Nursery floor from the run
  // before it either — that is the same bug in the other direction.
  const formFourAgain = await emu('11')
  assert(formFour === formFourAgain, 'a Form 4 paper renders the same after a Nursery one')
}

console.log('\nThe Word overlay places labels through the shared resolver (§4.2)')
{
  // A leader line must LEAVE the pill. It used to start at the label's centre,
  // so its first third ran underneath the box and struck through the text.
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 400, height: 300, mode: 'labeled',
    labels: [{ x: 0.25, y: 0.5, tx: 0.85, ty: 0.5, text: 'Aorta' }],
  })
  const line = /<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/.exec(svg)
  assert(line, 'a leader line is drawn')
  const centre = 0.25 * 400
  assert(Number(line[1]) > centre + 8, `the line starts outside the pill (x1=${line[1]}, centre=${centre})`)
  assert(Math.abs(Number(line[2]) - 0.85 * 400) < 0.5, 'and ends exactly on the part')
}
{
  // Two labels dropped on the same point printed on top of each other in every
  // renderer. They are separated now — and the resolver is shared, so the Word
  // file and the studio preview separate them the same way.
  const svg = buildDiagramIdentifySvg({
    href: 'data:image/png;base64,AAAA', width: 400, height: 300, mode: 'labeled',
    labels: [{ x: 0.5, y: 0.5, text: 'Atrium' }, { x: 0.5, y: 0.5, text: 'Ventricle' }],
  })
  const ys = [...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)"/g)].map(m => Number(m[1]))
  assert(ys.length === 2, 'both pills are drawn')
  assert(Math.abs(ys[0] - ys[1]) > 1, `and they no longer sit at the same spot (${ys.join(' vs ')})`)
}

console.log('\nLabelled diagram keeps its labels as a text list when the composite is unavailable')
{
  // No canvas in this node harness, so the on-image composite can't render; the
  // labels must still survive as a "Labels:" text list so the Word download
  // doesn't silently lose them.
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  try {
    const doc = await buildDocxDocument(
      { subject: 'Science', grade: '7', showNameField: false, showDateField: false, showMarksField: false },
      [{
        id: 'q1', order: 1, type: 'diagram', marks: 3, text: 'Study the heart.',
        imageUrl: 'https://example/heart.png', diagramMode: 'labeled',
        diagramLabels: [{ x: 0.3, y: 0.3, text: 'Aorta' }, { x: 0.6, y: 0.6, text: 'Vena cava' }],
      }],
      { mode: 'paper' },
    )
    const docXml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
    assert(docXml.includes('Labels:') && docXml.includes('Aorta') && docXml.includes('Vena cava'), 'labelled diagram falls back to a text list when the composite is unavailable')
  } finally {
    globalThis.fetch = realFetch
  }
}

console.log('\nschoolLogoUrl in header → image embedded in Word header (not dropped)')
// The Word export used to omit the school logo from the paper header even when
// the PDF/preview rendered it. buildDocxDocument now pre-fetches the logo
// bytes and passes an ImageRun into headerParagraphs so the .docx header matches.
{
  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  try {
    const logoDoc = await buildDocxDocument(
      { title: 'Logo Test', subject: 'Science', schoolName: 'ZedExams Academy',
        schoolLogoUrl: 'https://example.com/logo.png', showNameField: false },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Answer.', marks: 1 }],
      { mode: 'paper' },
    )
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(logoDoc)))
    // The logo must land as a media part inside the packed docx.
    const mediaKeys = Object.keys(files).filter((k) => k.startsWith('word/media/'))
    assert(mediaKeys.length > 0, 'schoolLogoUrl → image embedded as a media part in the header')
    // The header XML must reference an image relationship (an a:blip element).
    const headerXmls = Object.keys(files)
      .filter((k) => /word\/header\d+\.xml$/.test(k))
      .map((k) => strFromU8(files[k]))
      .join('\n')
    assert(headerXmls.includes('blip'), 'schoolLogoUrl → header XML carries an image relationship (a:blip)')
    assert(headerXmls.includes('ZEDEXAMS ACADEMY'), 'school name is still present in the header alongside the logo')
  } finally {
    globalThis.fetch = realFetch
    clearImageBytesCache()
  }
}

console.log('\nschoolLogoUrl fetch fails → document still packs, failure counted, no throw')
// When the logo URL is unreachable the export must degrade gracefully: the
// text-only header renders as normal and the failure is counted in stats.failedImages
// so the studio can warn the teacher — matching the pattern for question images.
{
  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })
  let threw = false
  const failStats = { failedImages: [] }
  try {
    const failLogoDoc = await buildDocxDocument(
      { title: 'Logo Fail Test', subject: 'Science', schoolName: 'ZedExams Academy',
        schoolLogoUrl: 'https://example.com/missing-logo.png', showNameField: false },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Answer.', marks: 1 }],
      { mode: 'paper', stats: failStats },
    )
    await Packer.toBuffer(failLogoDoc) // must not throw
  } catch {
    threw = true
  } finally {
    globalThis.fetch = realFetch
    clearImageBytesCache()
  }
  assert(!threw, 'logo fetch failure → buildDocxDocument does not throw')
  assert(failStats.failedImages.length === 1, 'logo fetch failure → counted in stats.failedImages')
  assert(failStats.failedImages[0] === 'school logo', 'logo fetch failure → label is "school logo"')
}

console.log('\nAn option picture that fails to load is counted and marked in the paper')
for (const [name, options] of [['picture options', ['', '']], ['picture and text options', ['cat', 'dog']]]) {
  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })
  const stats = { failedImages: [] }
  try {
    const doc = await buildDocxDocument(
      { title: 'T', subject: 'Science', showNameField: false },
      [{ id: 'q1', order: 1, type: 'mcq', text: 'Which one?', marks: 1, options, correctAnswer: 0,
        optionMedia: [{ imageUrl: 'https://example.com/a.png' }, { imageUrl: 'https://example.com/b.png' }] }],
      { mode: 'paper', stats },
    )
    const body = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
    assert(stats.failedImages.join('|') === 'option A of question 1|option B of question 1', `${name}: both failures are counted`)
    assert(/figure missing|figure could not be embedded/i.test(body), `${name}: the paper says a picture is missing`)
  } finally {
    globalThis.fetch = realFetch
    clearImageBytesCache()
  }
}

console.log('\nNo logo URL → output unchanged (no regression for papers without a logo)')
// Papers without a schoolLogoUrl must pack identically to before — the logo
// paragraph must not appear in the header.
{
  const noLogoDoc = await buildDocxDocument(
    { title: 'No Logo Test', subject: 'Science', schoolName: 'ZedExams Academy', showNameField: false },
    [{ id: 'q1', order: 1, type: 'short_answer', text: 'Answer.', marks: 1 }],
    { mode: 'paper' },
  )
  const files = unzipSync(new Uint8Array(await Packer.toBuffer(noLogoDoc)))
  const mediaKeys = Object.keys(files).filter((k) => k.startsWith('word/media/'))
  assert(mediaKeys.length === 0, 'no schoolLogoUrl → no media part in the packed docx')
  const headerXmls = Object.keys(files)
    .filter((k) => /word\/header\d+\.xml$/.test(k))
    .map((k) => strFromU8(files[k]))
    .join('\n')
  assert(headerXmls.includes('ZEDEXAMS ACADEMY'), 'no logo → school name still present in header')
  assert(!headerXmls.includes('blip'), 'no logo → header XML carries no image relationship')
}

console.log('\nThe paper font reaches Word')
{
  // It used to be a fixed 'Times New Roman' whatever the paper was set in, so
  // the preview and the PDF could say Arial while the download said Times.
  const fontOf = async (layout) => {
    const built = await buildDocxDocument(
      { title: 'Font Test', subject: 'English', ...(layout ? { layout } : {}) },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Answer.', marks: 1 }],
      { mode: 'paper' },
    )
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(built)))
    const styles = strFromU8(files['word/styles.xml'])
    const match = styles.match(/<w:docDefaults>[\s\S]*?<w:rFonts[^>]*w:ascii="([^"]+)"/)
    return match ? match[1] : null
  }
  assert(await fontOf(null) === 'Times New Roman', 'a paper with no font set stays in Times New Roman')
  assert(await fontOf({ bodyFont: 'sans' }) === 'Arial', 'a paper set in Arial downloads in Arial')
  assert(await fontOf({ bodyFont: 'rounded' }) === 'Century Gothic', 'an early-years paper downloads in Century Gothic')
}

console.log('\nAn early-years paper reaches Word big, round and lettered a / b')
{
  const pack = async (assessment, questions) => {
    const built = await buildDocxDocument(assessment, questions, { mode: 'paper' })
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(built)))
    return { doc: strFromU8(files['word/document.xml']), styles: strFromU8(files['word/styles.xml']) }
  }
  const qs = [
    { id: 'q1', order: 1, type: 'mcq', text: 'Where does a car move?', options: ['In the sky', 'On the road'], correctAnswer: 1, marks: 1 },
    { id: 'q2', order: 2, type: 'short_answer', text: 'Sound out the alphabet.', oral: true, marks: 2 },
  ]
  const ece = await pack({ title: 'Reception Literacy', subject: 'Literacy', grade: 'ECE_R', answerChoiceCount: 2 }, qs)
  const g4 = await pack({ title: 'Grade 4 English', subject: 'English', grade: '4', answerChoiceCount: 2 }, qs)
  assert(/w:ascii="Century Gothic"/.test(ece.styles), 'early years: Century Gothic by default')
  const sizes = (xml) => [...xml.matchAll(/<w:sz w:val="(\d+)"/g)].map((m) => Number(m[1]))
  assert(Math.max(...sizes(ece.doc)) > Math.max(...sizes(g4.doc)), 'early years: text is larger than the same paper at Grade 4')
  assert(ece.doc.includes('>a.<') || ece.doc.includes('a. <'), 'early years: choices lettered a.')
  assert(!g4.doc.includes('>a.<'), 'Grade 4: choices stay A.')
  assert(ece.doc.includes('Can do'), 'oral item: the teacher tick line reaches Word')
}

console.log('\nHeader designs (paperHeaderDesign.js) — the current header is untouched; A, B and D reach Word')
// The preview and the print window draw designs A, B and D from one shared
// tree; Word builds its own paragraphs and tables from the same block. These
// check that each design packs into a well-formed .docx, puts the right things
// in the header part, and that a paper which never chose a design is unchanged.
{
  const paper = {
    schoolName: 'Kabulonga Primary', motto: 'Learn and serve', subject: 'Integrated Science', grade: '4',
    assessmentType: 'end_of_term', term: '1', year: 2026, duration: 60,
    showNameField: true, showDateField: true, showClassField: true, showMarksField: true,
  }
  const qs = [{ id: 'q1', order: 1, type: 'short_answer', text: 'Name a planet.', marks: 5 }]
  const pack = async (extra = {}) => {
    const built = await buildDocxDocument({ ...paper, ...extra }, qs, { mode: 'paper' })
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(built)))
    const header = Object.keys(files)
      .filter((k) => /word\/header\d+\.xml$/.test(k))
      .map((k) => strFromU8(files[k]))
      .join('\n')
    return { header, body: strFromU8(files['word/document.xml']), media: Object.keys(files).filter((k) => k.startsWith('word/media/')) }
  }

  // Counted, not just looked for: the body may already hold tables of its own.
  const tables = (xml) => (xml.match(/<w:tbl>/g) || []).length

  const plain = await pack()
  const current = await pack({ headerStyle: { design: 'current', accent: 'navy', titleAlign: 'left' } })
  assert(current.header === plain.header && current.body === plain.body,
    'design "current" packs exactly what a paper with no headerStyle packs')
  // The current header's grey band (2026-12-20): its lines sit in ONE
  // borderless cell shaded the same light grey the print window uses.
  assert(tables(plain.header) === 1 && plain.header.includes('w:fill="ECECEC"'),
    'the current header is one light grey band, as it prints')
  assert(plain.header.includes('KABULONGA PRIMARY') && plain.header.includes('Learn and serve'),
    'the band holds the school name and motto')

  const classic = await pack({ headerStyle: { design: 'classic', accent: 'maroon' } })
  assert(classic.header.includes('KABULONGA PRIMARY') && classic.header.includes('GRADE 4'), 'A: school name and title are in the header part')
  assert(classic.header.includes('w:val="double"') && classic.header.includes('w:color="7A1F2B"'), 'A: double rules in the chosen line colour')
  assert(classic.header.includes('INTEGRATED SCIENCE') && classic.header.includes('Learn and serve'), 'A: subject and motto are printed')
  assert(classic.body === plain.body, 'A: the name line is the standard one')
  const classicLeft = await pack({ headerStyle: { design: 'classic', titleAlign: 'left' } })
  assert(!classicLeft.header.includes('<w:jc w:val="center"/>') && classic.header.includes('<w:jc w:val="center"/>'),
    'A: title position Left / Centre reaches Word')

  const badge = await pack({ headerStyle: { design: 'badge', accent: 'navy' } })
  assert(badge.header.includes('KABULONGA PRIMARY') && badge.header.includes('TIME: 60 MINUTES'), 'B: school name and the time line are in the header')
  assert(badge.header.includes('w:color="1F3A5F"'), 'B: the rule takes the chosen line colour')
  assert(tables(badge.header) === 1, 'B: the title and the time share one ruled row, the time in its own right-hand cell')
  const badgeNoTime = await pack({ headerStyle: { design: 'badge' }, duration: '' })
  assert(tables(badgeNoTime.header) === 0 && !badgeNoTime.header.includes('TIME:'), 'B with no duration: no time, and no table is needed')
  // Column widths are a real grid, not equal shares: the boxed row gives the
  // name the widest cell.
  const grid = [...badge.body.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]))
  assert(grid.length === 4 && grid[0] > grid[1] && grid[0] > grid[2] && grid[0] > grid[3], 'B: the name cell is the widest of the four')
  assert(tables(badge.body) === tables(plain.body) + 1 && badge.body.includes('Name:') && badge.body.includes('Class:') && badge.body.includes('Date:'),
    'B: the name line is one boxed row')
  assert(/Total marks:\s+\/ 5/.test(badge.body), 'B: the boxed row carries the paper total')
  assert(!badge.body.includes('TOTAL MARKS: _________'), 'B: the standard marks line is not printed as well')
  const badgeBare = await pack({ headerStyle: { design: 'badge' }, showNameField: false, showDateField: false, showClassField: false, showMarksField: false })
  assert(!badgeBare.body.includes('Name:') && !badgeBare.body.includes('Total marks'), 'B with every field off: no name line at all')

  const bold = await pack({ headerStyle: { design: 'bold' } })
  assert(bold.header.includes('Integrated Science'), 'D: the subject prints as typed, as the big title')
  assert(bold.header.includes('<w:tbl>') && bold.header.includes('TOTAL MARKS') && bold.header.includes('/ 5'), 'D: a marks box sits in the header with the paper total')
  assert(bold.header.includes('60 MINUTES'), 'D: the time is on the details line')
  assert(bold.body.includes('Name:') && tables(bold.body) === tables(plain.body) && !/TOTAL MARKS/i.test(bold.body),
    'D: the name line is ruled, with no second marks line')
  const boldNoMarks = await pack({ headerStyle: { design: 'bold' }, showMarksField: false })
  assert(!boldNoMarks.header.includes('<w:tbl>') && !/TOTAL MARKS/i.test(boldNoMarks.header), 'D without a marks field: no marks box')

  // The badge: drawn by every design when the paper has one, and left off when
  // the header setting says so — the stored URL is not what decides.
  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  try {
    for (const id of ['classic', 'badge', 'bold']) {
      const withBadge = await pack({ schoolLogoUrl: 'https://example.com/logo.png', headerStyle: { design: id } })
      assert(withBadge.media.length > 0 && withBadge.header.includes('blip'), `${id}: the school badge is embedded in the header`)
    }
    const off = await pack({ schoolLogoUrl: 'https://example.com/logo.png', headerStyle: { design: 'badge', showBadge: false } })
    assert(off.media.length === 0 && !off.header.includes('blip'), 'showBadge: false leaves the badge out of Word')
    const offCurrent = await pack({ schoolLogoUrl: 'https://example.com/logo.png', headerStyle: { showBadge: false } })
    assert(offCurrent.media.length === 0, 'showBadge: false also applies to the current header')
  } finally {
    globalThis.fetch = realFetch
    clearImageBytesCache()
  }
}

console.log('\nCover pages (paperCoverDesign.js) — a full first sheet in Word, then a page break')
{
  const paper = {
    schoolName: 'Kabulonga Primary', motto: 'Learn and serve', subject: 'Integrated Science', grade: '4',
    assessmentType: 'end_of_term', term: '1', year: 2026, duration: 60,
    showNameField: true, showDateField: true, showClassField: true, showMarksField: true,
    coverInstructions: 'Answer all the questions.\nUse a pen.',
    parts: [{ id: 'pA', order: 0, title: 'Section A' }],
  }
  const qs = [{ id: 'q1', order: 1, partId: 'pA', type: 'short_answer', text: 'Name a planet.', marks: 5 }]
  const pack = async (extra = {}, mode = 'paper') => {
    const built = await buildDocxDocument({ ...paper, ...extra }, qs, { mode })
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(built)))
    const header = Object.keys(files)
      .filter((k) => /word\/header\d+\.xml$/.test(k))
      .map((k) => strFromU8(files[k]))
      .join('\n')
    return { header, body: strFromU8(files['word/document.xml']), media: Object.keys(files).filter((k) => k.startsWith('word/media/')) }
  }
  const PAGE_BREAK = '<w:br w:type="page"/>'

  const plain = await pack()
  const headerOnly = await pack({ firstPage: { kind: 'header', cover: 'bold' } })
  assert(headerOnly.header === plain.header && headerOnly.body === plain.body, 'first page "header" packs exactly what no choice packs')
  assert(!plain.body.includes(PAGE_BREAK), 'a paper with no cover and no page breaks has none in Word')

  for (const cover of ['classic', 'framed', 'bold', 'banner', 'sidebar']) {
    const out = await pack({ firstPage: { kind: 'cover', cover } })
    assert(out.body.includes('KABULONGA PRIMARY') && !out.header.includes('KABULONGA PRIMARY'),
      `${cover}: the school name is on the cover, in the body, not in a Word header`)
    assert(/INTEGRATED SCIENCE|Integrated Science/.test(out.body) && out.body.includes('END OF TERM 1 TEST'), `${cover}: subject and test line`)
    assert(out.body.includes('Answer all the questions.') && out.body.includes('Use a pen.'), `${cover}: the paper\'s own instructions`)
    // The framed cover is a Word section of its own, because its frame is a page
    // border; the end of a section is its page break.
    const breakTag = cover === 'framed' ? '<w:sectPr' : PAGE_BREAK
    const inBody = cover === 'framed' ? 2 : 1
    assert(out.body.split(breakTag).length - 1 === inBody, `${cover}: one page break, after the cover`)
    assert(out.body.indexOf(breakTag) < out.body.indexOf('Name a planet.'), `${cover}: the questions start after the break`)
    assert(out.body.includes('w:pgBorders') === (cover === 'framed'), `${cover}: only the framed cover has a page border`)
    assert(!out.body.includes('TOTAL MARKS: _________'), `${cover}: the standard marks line is not printed as well`)
  }

  const bold = await pack({ firstPage: { kind: 'cover', cover: 'bold' } })
  assert(bold.body.includes('FOR THE TEACHER') && bold.body.includes('Section A') && bold.body.includes('/ 5'), 'C: the teacher\'s marks table has the section and the total')
  const banner = await pack({ firstPage: { kind: 'cover', cover: 'banner' } })
  assert(banner.body.includes('SCORE') && banner.body.includes('TOTAL MARKS'), 'D: the three boxes for time, total marks and score')
  const sidebar = await pack({ firstPage: { kind: 'cover', cover: 'sidebar' }, headerStyle: { accent: 'navy' } })
  assert(sidebar.body.includes('This paper has 1 question.') && sidebar.body.includes('w:color="1F3A5F"'), 'E: the question count, and lines in the chosen colour')

  // The marking key keeps the ordinary Word header and gets no cover.
  const scheme = await pack({ firstPage: { kind: 'cover', cover: 'classic' } }, 'scheme')
  assert(scheme.header.includes('KABULONGA PRIMARY') && !scheme.body.includes(PAGE_BREAK), 'the marking key keeps its header and has no cover page')

  clearImageBytesCache()
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => PNG_1x1.buffer.slice(0) })
  try {
    const withBadge = await pack({ schoolLogoUrl: 'https://example.com/logo.png', firstPage: { kind: 'cover', cover: 'banner' } })
    assert(withBadge.media.length > 0 && withBadge.body.includes('blip'), 'a cover embeds the school badge in the body')
    const off = await pack({ schoolLogoUrl: 'https://example.com/logo.png', firstPage: { kind: 'cover', cover: 'banner' }, headerStyle: { showBadge: false } })
    assert(off.media.length === 0, 'showBadge: false leaves the badge off the cover')
  } finally {
    globalThis.fetch = realFetch
    clearImageBytesCache()
  }
}

console.log('\nPages, choices, passages and headings in Word')
{
  const pack = async (extra, qs, mode = 'paper') => {
    const built = await buildDocxDocument({
      schoolName: 'Kabulonga Primary', subject: 'English', grade: '5', footerCode: 'G5/English/T1', ...extra,
    }, qs, { mode })
    const files = unzipSync(new Uint8Array(await Packer.toBuffer(built)))
    const footers = Object.keys(files).filter((k) => /word\/footer\d+\.xml$/.test(k)).map((k) => strFromU8(files[k]))
    return { body: strFromU8(files['word/document.xml']), footers }
  }
  const paragraphWith = (xml, text) => xml.split('<w:p>').find((p) => p.includes(`>${text}</w:t>`)) || ''

  const parts = [{ id: 'pA', order: 0, title: 'Reading' }]
  const passages = [{ id: 'ps1', partId: 'pA', order: 0, title: 'The river', passageText: 'One day.\nIt rained.\n\nThe river rose.' }]
  const mcq = { id: 'q1', order: 1, partId: 'pA', type: 'mcq', text: 'Pick one.', options: ['alpha', 'beta', 'gamma', 'delta'], correctAnswer: 1, marks: 1 }
  const written = { id: 'q2', order: 2, partId: 'pA', type: 'short_answer', text: 'Say why.', correctAnswer: 'Because', marks: 2 }
  const out = await pack({ parts, passages }, [mcq, written])

  assert(out.footers.length === 2 && out.footers.every((x) => x.includes('G5/English/T1') && x.includes('NUMPAGES') && x.includes('PAGE')),
    'every sheet carries the paper code and "Page X of Y" in its footer')
  assert(!out.body.includes('G5/English/T1'), 'the code is not printed again under the last question')

  assert(['alpha', 'beta', 'gamma'].every((t) => paragraphWith(out.body, t).includes('<w:keepNext/>')),
    'each choice is kept with the next, so a question is not split between A-B and C-D')
  assert(!paragraphWith(out.body, 'delta').includes('<w:keepNext/>'), 'the last choice is not, or the paper would be one block')

  assert(paragraphWith(out.body, 'One day.').includes('It rained.') && paragraphWith(out.body, 'One day.').includes('<w:br/>'),
    'a new line in a passage is a new line in Word')
  assert(!paragraphWith(out.body, 'One day.').includes('The river rose.'), 'a blank line in a passage starts a new paragraph')

  const heading = out.body.split('<w:p>').find((p) => p.includes('SECTION A')) || ''
  assert(heading.includes('w:color w:val="000000"'), 'section headings print black, not in Word blue')

  const name = out.body.split('<w:p>').find((p) => p.includes('Date: ')) || ''
  assert((name.match(/w:leader="underscore"/g) || []).length === 2 && name.includes('<w:tab w:val="left"'),
    'the Name and Date lines are two ruled tabs with a space between them')

  const key = await pack({ parts, passages, coverInstructions: 'Write your name.' }, [mcq, written], 'scheme')
  assert(key.body.includes('MARKING KEY') && key.body.includes('Total marks: 3'), 'the marking key is headed and gives the total')
  assert(!key.body.includes('Write your name.') && !key.body.includes('w:leader="underscore"'),
    'the marking key has no learner instructions, no name line and no answer lines')

  const oral = await pack({}, [{ id: 'o1', order: 1, type: 'short_answer', text: 'Count to ten.', oral: true, marks: 1 }])
  assert(oral.body.split('<w:p>').find((p) => p.includes('Count to ten.')).includes('<w:keepNext/>'), 'an oral item stays with its tick line')
  assert(!oral.body.includes('<w:tab w:val="right" w:pos="9026"'), 'ruled lines use the paper\'s own width')

  const tf = await pack({}, [{ id: 't1', order: 1, type: 'mcq', text: 'Ice is cold.', options: ['True', 'False', '', ''], correctAnswer: 0, marks: 1 }])
  assert(tf.body.includes('B. ') && !tf.body.includes('C. '), 'a True/False saved with blank C and D prints two choices')
}

console.log('\nThe answer sheet: two to an A4 page when it fits')
{
  const qs = (n) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, order: i, type: 'mcq', text: 'Q', options: ['a', 'b', 'c', 'd'], correctAnswer: 0, marks: 1 }))
  const sheet = async (n, opts) => strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(
    await buildAnswerSheetDocument({ schoolName: 'Kabulonga Primary', subject: 'Science', grade: '7' }, qs(n), opts),
  )))['word/document.xml'])
  const copies = (xml) => xml.split('ANSWER SHEET').length - 1
  const fifty = await sheet(50)
  assert(copies(fifty) === 2 && fifty.includes('Cut here'), 'fifty multiple choice questions: two sheets and a line to cut along')
  assert(copies(await sheet(50, { copies: 1 })) === 1, 'copies: 1 prints one to a page')
  assert(copies(await sheet(90)) === 1, 'ninety questions need the whole page')
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`)
  process.exit(1)
}
console.log('\nAll assessmentToDocx tests passed.')
