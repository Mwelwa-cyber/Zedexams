/**
 * Paper header designs — the pure half.
 *
 * What these pin, in order of how much it would cost to get wrong:
 *
 *   1. A paper that never chose a design resolves to NO design. That `null` is
 *      what keeps every existing paper on the header code it has always used,
 *      and so keeps the visual gate's baselines true.
 *   2. Anything a teacher typed is escaped on its way into the print window.
 *   3. Each design draws the fields the paper asked for, and only those.
 *   4. Every accent is a dark line colour, and no design fills a background —
 *      the designs must print clearly on a black-and-white printer.
 *
 * Run:  node src/utils/paperHeaderDesign.test.js
 */

import assert from 'node:assert/strict'
import {
  DEFAULT_HEADER_DESIGN,
  HEADER_ACCENTS,
  HEADER_DESIGNS,
  HEADER_DESIGN_CSS,
  buildHeaderDesignTree,
  buildLearnerFieldsDesignTree,
  designDrawsLearnerFields,
  headerDesignLabel,
  headerDurationText,
  headerFormFields,
  headerStyleFromForm,
  headerTreeToHtml,
  normalizeHeaderStyle,
  resolveHeaderDesign,
  resolveTitleAlign,
} from './paperHeaderDesign.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ✓ ${name}`)
  } catch (err) {
    console.error(`  ✗ ${name}`)
    console.error(err)
    process.exitCode = 1
  }
}

const HEADER = {
  kind: 'header',
  schoolName: 'Jemareen Academy',
  schoolLogoUrl: 'https://example.test/badge.png',
  motto: 'Learn and serve',
  address: 'Plot 4, Lusaka',
  emisNumber: '1234',
  title: 'GRADE 4 END OF TERM 1 TEST - 2026',
  subject: 'INTEGRATED SCIENCE',
  paperName: 'PAPER 1',
  mode: 'paper',
}
const design = (id, extra = {}) => ({
  id, titleAlign: 'centre', accent: '#111111', subjectLabel: 'Integrated Science', durationMinutes: 60, marksBox: null, ...extra,
})
const FIELDS = {
  kind: 'learnerFields',
  name: true, date: true, classField: true, marks: true,
  labels: { name: 'Name', date: 'Date', classField: 'Class', marks: 'Total marks' },
  totalMarks: 20,
}

console.log('\n— the default is not a design —')

test('a paper with no headerStyle resolves to no design', () => {
  assert.equal(resolveHeaderDesign(undefined), null)
  assert.equal(resolveHeaderDesign(null), null)
  assert.equal(resolveHeaderDesign({}), null)
  assert.equal(resolveHeaderDesign({ design: 'current' }), null)
})

test('an unknown design, accent or alignment falls back to the default', () => {
  assert.deepEqual(normalizeHeaderStyle({ design: 'neon', accent: 'pink', titleAlign: 'right', showBadge: 'no' }), {
    design: DEFAULT_HEADER_DESIGN, titleAlign: 'auto', accent: 'black', showBadge: true,
  })
  assert.equal(resolveHeaderDesign({ design: 'neon' }), null)
})

test('the badge shows unless it was switched off', () => {
  assert.equal(normalizeHeaderStyle({}).showBadge, true)
  assert.equal(normalizeHeaderStyle({ showBadge: false }).showBadge, false)
})

test('a header block with no design builds no tree', () => {
  assert.equal(buildHeaderDesignTree(HEADER), null)
  assert.equal(buildHeaderDesignTree({ ...HEADER, design: { id: 'current' } }), null)
  assert.equal(buildLearnerFieldsDesignTree(FIELDS), null)
})

console.log('\n— settings —')

test('the chooser offers the current header first, then A, B and D', () => {
  assert.deepEqual(HEADER_DESIGNS.map((d) => d.id), ['current', 'classic', 'badge', 'bold'])
  assert.deepEqual(HEADER_DESIGNS.map((d) => d.letter), ['Current', 'A', 'B', 'D'])
  assert.equal(headerDesignLabel('badge'), 'Design B · Badge on the left')
  assert.equal(headerDesignLabel('current'), 'Current · Grey band')
})

test('the title is centred unless the design is D or the teacher says left', () => {
  assert.equal(resolveTitleAlign({ design: 'classic' }), 'centre')
  assert.equal(resolveTitleAlign({ design: 'badge' }), 'centre')
  assert.equal(resolveTitleAlign({ design: 'bold' }), 'left')
  assert.equal(resolveTitleAlign({ design: 'classic', titleAlign: 'left' }), 'left')
  assert.equal(resolveTitleAlign({ design: 'bold', titleAlign: 'centre' }), 'centre')
})

test('a chosen design resolves with its alignment and line colour', () => {
  assert.deepEqual(resolveHeaderDesign({ design: 'badge', accent: 'navy' }), {
    id: 'badge', titleAlign: 'centre', accent: '#1F3A5F',
  })
})

test('the form fields and the saved map round-trip', () => {
  const form = { headerDesign: 'bold', headerTitleAlign: 'centre', headerAccent: 'green', headerShowBadge: false }
  const saved = { headerStyle: headerStyleFromForm(form) }
  assert.deepEqual(saved.headerStyle, { design: 'bold', titleAlign: 'centre', accent: 'green', showBadge: false })
  assert.deepEqual(headerFormFields(saved), form)
  // A paper saved before designs existed opens on the defaults.
  assert.deepEqual(headerFormFields({}), {
    headerDesign: 'current', headerTitleAlign: 'auto', headerAccent: 'black', headerShowBadge: true,
  })
})

test('the duration reads as whole minutes, or not at all', () => {
  assert.equal(headerDurationText(60), '60 MINUTES')
  assert.equal(headerDurationText('45'), '45 MINUTES')
  assert.equal(headerDurationText(1), '1 MINUTE')
  assert.equal(headerDurationText(0), '')
  assert.equal(headerDurationText(''), '')
  assert.equal(headerDurationText('soon'), '')
})

console.log('\n— what each design draws —')

const htmlOf = (id, extra = {}, block = HEADER) => headerTreeToHtml(buildHeaderDesignTree({ ...block, design: design(id, extra) }))

test('A · Classic lines: school, title, subject and paper name between ruled lines', () => {
  const html = htmlOf('classic')
  assert.match(html, /^<div class="phd phd-d-classic phd-a-centre" style="--phd-accent:#111111">/)
  assert.ok(html.includes('<div class="phd-band">'))
  assert.ok(html.includes('<div class="phd-school">JEMAREEN ACADEMY</div>'))
  assert.ok(html.includes('<div class="phd-title">GRADE 4 END OF TERM 1 TEST - 2026</div>'))
  assert.ok(html.includes('<div class="phd-subject">INTEGRATED SCIENCE</div>'))
  assert.ok(html.includes('<div class="phd-paper">PAPER 1</div>'))
  assert.ok(html.includes('Plot 4, Lusaka · EMIS: 1234'))
  assert.ok(html.includes('“Learn and serve”'))
  assert.ok(!html.includes('MINUTES'), 'design A does not print the time')
})

test('B · Badge on the left: badge beside the school, title and time on one ruled row', () => {
  const html = htmlOf('badge')
  assert.ok(html.includes('<div class="phd-top"><img class="phd-logo" src="https://example.test/badge.png" alt=""><div class="phd-id">'))
  assert.ok(html.includes('<div class="phd-rule-row"><span class="phd-title">GRADE 4 END OF TERM 1 TEST - 2026</span><span class="phd-time">TIME: 60 MINUTES</span></div>'))
  assert.ok(html.includes('<div class="phd-subject">INTEGRATED SCIENCE</div>'))
})

test('D · Bold subject: the subject as typed, the details on one line, a marks box when asked', () => {
  const without = htmlOf('bold', { titleAlign: 'left' })
  assert.ok(without.includes('<div class="phd-subject">Integrated Science</div>'))
  assert.ok(without.includes('<div class="phd-title">GRADE 4 END OF TERM 1 TEST - 2026 · 60 MINUTES</div>'))
  assert.ok(!without.includes('phd-marks-box'))
  assert.ok(without.endsWith('<div class="phd-thick-rule"></div></div>'))
  const withBox = htmlOf('bold', { marksBox: { label: 'Total marks', total: 20 } })
  assert.ok(withBox.includes('<div class="phd-marks-box"><div class="phd-marks-label">TOTAL MARKS</div><div class="phd-marks-total">/ 20</div></div>'))
})

test('a paper with no badge, motto, address, paper name or duration prints none of them', () => {
  const bare = { ...HEADER, schoolLogoUrl: '', motto: '', address: '', emisNumber: '', paperName: '' }
  for (const id of ['classic', 'badge', 'bold']) {
    const html = htmlOf(id, { durationMinutes: 0 }, bare)
    assert.ok(!html.includes('<img'), `${id}: no badge`)
    assert.ok(!html.includes('phd-motto'), `${id}: no motto`)
    assert.ok(!html.includes('phd-address'), `${id}: no address`)
    assert.ok(!html.includes('phd-paper'), `${id}: no paper name`)
    assert.ok(!html.includes('MINUTE'), `${id}: no time`)
  }
})

test('a blank school name prints the same placeholder as the current header', () => {
  assert.ok(htmlOf('classic', {}, { ...HEADER, schoolName: '' }).includes('YOUR SCHOOL NAME'))
})

test('left and centre reach the root, and the accent is a CSS variable on it', () => {
  assert.match(htmlOf('classic', { titleAlign: 'left', accent: '#7A1F2B' }), /^<div class="phd phd-d-classic phd-a-left" style="--phd-accent:#7A1F2B">/)
})

console.log('\n— the name line —')

test('only designs B and D draw the name line themselves', () => {
  assert.equal(designDrawsLearnerFields('current'), false)
  assert.equal(designDrawsLearnerFields('classic'), false)
  assert.equal(designDrawsLearnerFields('badge'), true)
  assert.equal(designDrawsLearnerFields('bold'), true)
  assert.equal(buildLearnerFieldsDesignTree({ ...FIELDS, design: { id: 'classic', accent: '#111111' } }), null)
})

test('B draws one boxed row with the paper’s own labels and total', () => {
  const html = headerTreeToHtml(buildLearnerFieldsDesignTree({ ...FIELDS, design: { id: 'badge', accent: '#1F5A3A' } }))
  assert.match(html, /^<div class="phd-fields phd-fields-boxed" style="--phd-accent:#1F5A3A">/)
  assert.equal((html.match(/class="phd-cell"/g) || []).length, 4)
  assert.ok(html.includes('<span class="phd-cell-label">Name:</span>'))
  assert.ok(html.includes('<span class="phd-cell-label">Class:</span>'))
  assert.ok(html.includes('<span class="phd-cell-label">Date:</span>'))
  assert.ok(html.includes('<span class="phd-cell-label">Total marks:</span><span class="phd-cell-total">/ 20</span>'))
})

test('B leaves out a field the paper switched off, and its custom label is used', () => {
  const html = headerTreeToHtml(buildLearnerFieldsDesignTree({
    ...FIELDS, classField: false, marks: false,
    labels: { ...FIELDS.labels, name: "Candidate's Name" },
    design: { id: 'badge', accent: '#111111' },
  }))
  assert.equal((html.match(/class="phd-cell"/g) || []).length, 2)
  assert.ok(html.includes('Candidate&#39;s Name:'))
  assert.ok(!html.includes('Class:'))
})

test('D draws ruled lines and never a marks line — the marks are in the header box', () => {
  const html = headerTreeToHtml(buildLearnerFieldsDesignTree({ ...FIELDS, design: { id: 'bold', accent: '#111111' } }))
  assert.match(html, /^<div class="phd-fields phd-fields-lines"/)
  assert.equal((html.match(/class="phd-f-line"/g) || []).length, 3)
  assert.ok(!/marks/i.test(html))
})

test('with every field off, a design draws nothing rather than the standard rows', () => {
  const off = { ...FIELDS, name: false, date: false, classField: false, marks: false }
  assert.equal(buildLearnerFieldsDesignTree({ ...off, design: { id: 'badge', accent: '#111111' } }), null)
  assert.equal(buildLearnerFieldsDesignTree({ ...off, marks: true, design: { id: 'bold', accent: '#111111' } }), null)
  assert.equal(headerTreeToHtml(null), '')
})

console.log('\n— safe to print —')

test('teacher-typed text and the badge address are escaped', () => {
  const html = htmlOf('badge', {}, {
    ...HEADER,
    schoolName: 'St <b>Mary\'s</b> & Sons',
    motto: '"Aim high"',
    schoolLogoUrl: 'https://example.test/a.png" onerror="alert(1)',
  })
  assert.ok(html.includes('ST &lt;B&gt;MARY&#39;S&lt;/B&gt; &amp; SONS'))
  assert.ok(html.includes('&quot;Aim high&quot;'))
  assert.ok(!html.includes('onerror="alert'))
  assert.ok(html.includes('src="https://example.test/a.png&quot; onerror=&quot;alert(1)"'))
})

test('the print window can stamp its block index on the root element', () => {
  // assessmentToPdf.withBlockIndex injects into the first opening tag.
  for (const id of ['classic', 'badge', 'bold']) assert.match(htmlOf(id), /^<div /)
  assert.match(headerTreeToHtml(buildLearnerFieldsDesignTree({ ...FIELDS, design: { id: 'badge', accent: '#111111' } })), /^<div /)
})

test('every accent is a dark line colour', () => {
  for (const accent of HEADER_ACCENTS) {
    assert.match(accent.hex, /^#[0-9A-F]{6}$/i)
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.hex.slice(i, i + 2), 16) / 255)
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    // Contrast against white paper of at least 7:1.
    assert.ok(1.05 / (luminance + 0.05) >= 7, `${accent.label} is dark enough to print`)
  }
  assert.equal(HEADER_ACCENTS[0].id, 'black')
})

test('the stylesheet fills no background, colours no text, and keeps a header on one page', () => {
  assert.ok(!/background/i.test(HEADER_DESIGN_CSS), 'no background fills')
  const colours = HEADER_DESIGN_CSS.match(/(?:^|[\s;{])color:\s*[^;]+/g) || []
  assert.ok(colours.length > 0 && colours.every((c) => /#111\b/.test(c)), 'text is always #111')
  assert.ok(HEADER_DESIGN_CSS.includes('break-inside: avoid'))
  // Every rule is scoped under a .phd class so it cannot leak into the studio.
  const selectors = HEADER_DESIGN_CSS.replace(/\{[^}]*\}/g, '\n').split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  assert.ok(selectors.every((sel) => sel.startsWith('.phd')), 'every selector starts with a .phd class')
})

console.log(`\n${passed} checks passed\n`)
