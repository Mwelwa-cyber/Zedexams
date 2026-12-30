#!/usr/bin/env node
/**
 * Tests for the Record of Work DOCX export (Phase 3 slice 5 — export polish).
 * Packs the real document and inspects the produced OOXML, so the assertions
 * cover what Word actually renders: statutory columns unchanged, header row
 * repeating on new pages, week rows never cut across pages, landscape
 * orientation, and Page X of Y in the footer.
 *
 * Run: npm run test:record-of-work-docx
 */
import assert from 'node:assert/strict'
import { Packer } from 'docx'
import { unzipSync, strFromU8 } from 'fflate'
import { buildRecordOfWorkDocument } from '../src/engines/export-engine/recordOfWorkToDocx.js'

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const RECORD = {
  schemaVersion: 'record-of-work-1.0',
  header: { school: 'Kabulonga Primary', teacherName: 'M. Mwelwa', grade: 'G4', subject: 'Mathematics', term: 2, year: '2026' },
  weeks: [
    { week: '1', weekEnding: '22 May 2026', topic: 'Fractions', subtopic: 'Halves', workDone: ['Taught halves', 'Class exercise'], coverage: 'full', remarks: '' },
    { week: '2', weekEnding: '29 May 2026', topic: 'A very long topic name that must wrap inside its column without breaking the table layout at all', subtopic: '', workDone: [], coverage: 'partial', remarks: 're-teach carrying tens' },
  ],
}

async function xmlOf(record, opts) {
  const buf = await Packer.toBuffer(buildRecordOfWorkDocument(record, opts))
  const files = unzipSync(new Uint8Array(buf))
  const read = (name) => (files[name] ? strFromU8(files[name]) : '')
  const footerNames = Object.keys(files).filter((n) => /^word\/footer\d*\.xml$/.test(n))
  return {
    document: read('word/document.xml'),
    footers: footerNames.map(read).join('\n'),
    headers: Object.keys(files).filter((n) => /^word\/header\d*\.xml$/.test(n)).map(read).join('\n'),
  }
}

console.log('recordOfWorkToDocx (OOXML inspection)')

const clean = await xmlOf(RECORD)

await test('statutory columns and wording are unchanged', async () => {
  for (const col of ['WEEK', 'WEEK ENDING', 'TOPIC', 'SUB-TOPIC', 'WORK DONE', 'REMARKS']) {
    assert.ok(clean.document.includes(col), `missing column ${col}`)
  }
  assert.ok(clean.document.includes('GRADE 4 MATHEMATICS RECORD OF WORK'))
  assert.ok(clean.document.includes('TERM 2 · YEAR: 2026'))
  assert.ok(clean.document.includes('CHECKED BY (H.O.D / HEAD TEACHER):'))
})

await test('an early-years or Form level is named, never printed as its code', async () => {
  const xml = async (grade) => (await xmlOf({ ...RECORD, header: { ...RECORD.header, grade } })).document
  const reception = await xml('ECE_R')
  assert.ok(reception.includes('RECEPTION MATHEMATICS RECORD OF WORK'))
  assert.ok(!reception.includes('ECE_R'))
  assert.ok((await xml('ECE_N')).includes('NURSERY MATHEMATICS RECORD OF WORK'))
})

await test('the header row repeats on every page', async () => {
  assert.ok(/w:tblHeader/.test(clean.document), 'w:tblHeader missing — column headers would vanish on page 2')
})

await test('week rows are never cut across a page break', async () => {
  assert.ok(/w:cantSplit/.test(clean.document), 'w:cantSplit missing — a week row could be sliced mid-text')
})

await test('page stays landscape', async () => {
  assert.ok(/w:orient="landscape"/.test(clean.document))
})

await test('footer numbers every page (Page X of Y)', async () => {
  assert.ok(/PAGE/.test(clean.footers), 'PAGE field missing from footer')
  assert.ok(/NUMPAGES/.test(clean.footers), 'NUMPAGES field missing from footer')
})

await test('clean (paid) export carries no attribution branding', async () => {
  assert.ok(!/Made with ZedExams/.test(clean.footers))
  // Stronger than the old `headers.includes('ZedExams.com')`: a paid export
  // carries no brand mark in the header at all, not merely no domain -- the
  // branded case below is what asserts the mark IS there on the free plan.
  //
  // Also not a host-shaped substring check any more: CodeQL reads one as a URL
  // allowlist test that arbitrary hosts could straddle (#65,
  // js/incomplete-url-substring-sanitization), which is not the question here.
  assert.ok(!/ZedExams/i.test(clean.headers), 'brand mark survived into a paid export header')
})

await test('free-plan export keeps the attribution AND gains page numbers', async () => {
  const branded = await xmlOf(RECORD, { attribution: true })
  assert.ok(/Made with ZedExams/.test(branded.footers), 'attribution line missing')
  assert.ok(/PAGE/.test(branded.footers) && /NUMPAGES/.test(branded.footers), 'page numbers missing on free plan')
  assert.ok(/ZedExams/.test(branded.headers), 'watermark header missing')
})

await test('variance: follow-up prints in REMARKS; date/reason/initials stay digital-only', async () => {
  const withVariance = {
    ...RECORD,
    weeks: [{
      ...RECORD.weeks[0],
      variance: { actualDate: '2026-07-14', reason: 'sports day variance-reason-sentinel', followUp: 'follow-up-sentinel', initials: 'ZZ-sentinel' },
    }],
  }
  const xml = await xmlOf(withVariance)
  const everywhere = xml.document + xml.footers + xml.headers
  // Signed-off (2026-07-15): ONLY the follow-up prints, inside REMARKS.
  assert.ok(xml.document.includes('Follow-up: follow-up-sentinel'), 'approved follow-up missing from REMARKS')
  for (const leak of ['variance-reason-sentinel', 'ZZ-sentinel', '2026-07-14']) {
    assert.ok(!everywhere.includes(leak), `digital-only variance field leaked into the export: ${leak}`)
  }
  // No INITIALS column was added — the six statutory columns stand alone.
  assert.ok(!xml.document.includes('INITIALS'), 'unapproved INITIALS column appeared')
  // The statutory content still exports normally alongside it.
  assert.ok(xml.document.includes('Fractions'))
})

await test('an empty WORK DONE cell prints an em-dash, and teacher content survives', async () => {
  assert.ok(clean.document.includes('—'))
  assert.ok(clean.document.includes('Taught halves'))
  assert.ok(clean.document.includes('re-teach carrying tens'))
  assert.ok(clean.document.includes('Partially covered'))
})

await test('a week still to be taught keeps its topic but claims no work done', async () => {
  const { document } = await xmlOf({ ...RECORD, weeks: [
    ...RECORD.weeks,
    { week: '3', weekEnding: '5 Jun 2026', topic: 'Decimals', subtopic: '', workDone: ['Planned drill'], planned: true, coverage: '', remarks: '' },
  ] })
  assert.ok(document.includes('Decimals'))
  assert.ok(!document.includes('Planned drill'))
})

console.log(`\n${passed} tests passed.`)
