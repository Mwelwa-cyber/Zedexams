#!/usr/bin/env node
/* global console, process */
/**
 * Unit tests for the Upload-Timetable extraction mapping
 * (src/features/classTimetable/services/timetableExtraction.js): subject snapping and the
 * Gemini-JSON → studio-grid normalisation. The network/Gemini call and the
 * browser-only file reading are not exercised here — only the pure helpers,
 * which is where the mapping logic lives.
 *
 * Plain `node` script that throws on failure, per repo convention.
 * Run: npm run test:timetable-extraction   (also via npm run test:all)
 */
import {
  snapSubjectLabel,
  normalizeExtracted,
  fileKind,
  describeExtractionFailure,
  sheetXmlToText,
} from '../src/features/classTimetable/services/timetableExtraction.js'

let pass = 0
let fail = 0
const failures = []

function test(name, fn) {
  try {
    fn()
    pass += 1
    console.log(`  ok  ${name}`)
  } catch (err) {
    fail += 1
    failures.push({ name, message: err.message })
    console.log(`  FAIL ${name}`)
    console.log(`       ${err.message}`)
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }

const UP = ['English Language', 'Mathematics', 'Integrated Science', 'Social Studies', 'Technology Studies']

/* ── subject snapping ─────────────────────────────────────────── */

test('snapSubjectLabel maps common abbreviations to curriculum subjects', () => {
  assert(snapSubjectLabel('Maths', UP) === 'Mathematics', 'Maths → Mathematics')
  assert(snapSubjectLabel('Eng', UP) === 'English Language', 'Eng → English Language')
  assert(snapSubjectLabel('SS', UP) === 'Social Studies', 'SS → Social Studies')
  assert(snapSubjectLabel('ICT', UP) === 'Technology Studies', 'ICT → Technology Studies')
  assert(snapSubjectLabel('Science', UP) === 'Integrated Science', 'Science ⊂ Integrated Science')
})

test('snapSubjectLabel keeps an unknown subject (tidied) so it still shows', () => {
  assert(snapSubjectLabel('library period', UP) === 'Library Period', 'unknown → title-cased')
  assert(snapSubjectLabel('  maths  ', []) === 'Mathematics', 'alias applied even with no candidates')
})

/* ── file kind ────────────────────────────────────────────────── */

test('fileKind classifies uploads by extension and mime', () => {
  assert(fileKind({ name: 'tt.pdf' }) === 'pdf', 'pdf')
  assert(fileKind({ name: 'TT.DOCX' }) === 'docx', 'docx (case-insensitive)')
  assert(fileKind({ name: 'sheet.xlsx' }) === 'xlsx', 'xlsx')
  assert(fileKind({ name: 'photo.JPG' }) === 'image', 'jpg image')
  assert(fileKind({ name: 'scan', type: 'image/png' }) === 'image', 'mime fallback')
  assert(fileKind({ name: 'notes.txt' }) === 'unknown', 'unsupported')
})

/* ── normalisation ────────────────────────────────────────────── */

const RAW = {
  detectedGrade: 'Grade 5',
  days: ['mon', 'Tuesday', 'FRI', 'Funday'],
  startTime: '08:00',
  periodMinutes: 35,
  periodCount: 3,
  lessons: [
    { day: 'Monday', period: 1, subject: 'Maths' },
    { day: 'monday', period: 2, subject: 'Eng' },
    { day: 'Tue', period: 1, subject: 'Science' },
    { day: 'Friday', period: 5, subject: 'PE' }, // period out of range → dropped
    { day: 'Funday', period: 1, subject: 'Maths' }, // invalid day → dropped
  ],
  notes: 'bottom row was faint',
}

test('normalizeExtracted canonicalises days and keeps week order', () => {
  const r = normalizeExtracted(RAW, { candidates: UP })
  assert(r.days.join(',') === 'Monday,Tuesday,Friday', `days wrong: ${r.days.join(',')}`)
})

test('normalizeExtracted carries the detected timing', () => {
  const r = normalizeExtracted(RAW, { candidates: UP })
  assert(r.timing.startTime === '08:00', 'startTime')
  assert(r.timing.periodMinutes === 35, 'periodMinutes')
  assert(r.timing.lessonPeriods === 3, 'lessonPeriods from periodCount')
  // Present but switched off: the School day step can only tick rows it has.
  assert(r.timing.breaks.map((b) => b.event).join(',') === 'assembly,break,lunch,closing', 'the four standard rows')
  assert(r.timing.breaks.every((b) => b.enabled === false), 'breaks start switched off for an upload')
})

test('normalizeExtracted maps lessons to the grid and snaps subjects', () => {
  const r = normalizeExtracted(RAW, { candidates: UP })
  assert(r.slots.p1.Monday === 'Mathematics', `p1 Monday: ${r.slots.p1?.Monday}`)
  assert(r.slots.p2.Monday === 'English Language', `p2 Monday: ${r.slots.p2?.Monday}`)
  assert(r.slots.p1.Tuesday === 'Integrated Science', `p1 Tuesday: ${r.slots.p1?.Tuesday}`)
  // Out-of-range period and invalid day are dropped → 3 lessons total.
  assert(r.lessonCount === 3, `expected 3 lessons, got ${r.lessonCount}`)
  assert(r.detectedSubjects.length === 3, `expected 3 distinct subjects, got ${r.detectedSubjects.length}`)
  assert(r.detectedGrade === 'Grade 5' && r.notes === 'bottom row was faint', 'passthrough fields')
})

test('normalizeExtracted falls back to default days when none parse', () => {
  const r = normalizeExtracted({ days: ['Blursday'], lessons: [] }, { daysFallback: ['Monday', 'Wednesday'] })
  assert(r.days.join(',') === 'Monday,Wednesday', `fallback days wrong: ${r.days.join(',')}`)
})

test('sheetXmlToText keeps every cell in its own column when periods are blank', () => {
  const xml = '<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="1"/><c r="C2" t="s"><v>1</v></c><c r="E2"><v>7</v></c><c r="F2" s="1"/></row>'
  assert(sheetXmlToText(xml, ['P1', 'Maths']) === 'P1 |  | Maths |  | 7', sheetXmlToText(xml, ['P1', 'Maths']))
  assert(sheetXmlToText('<row><c><v>1</v></c><c><v>2</v></c></row>') === '1 | 2', 'cells with no reference still read in order')
  assert(sheetXmlToText('<row><c><v>1</v></c><c/><c><v>3</v></c></row>') === '1 |  | 3', 'a blank cell with no reference keeps its place')
})

/* ── safe aliases ─────────────────────────────────────────────── */

test('safe aliases map to canonical curriculum names, never merging distinct subjects', () => {
  const CANON = ['English Language', 'Mathematics', 'Science', 'Zambian Language', 'Technology Studies', 'Home Economics', 'Expressive Arts']
  assert(snapSubjectLabel('English', CANON) === 'English Language', 'English → English Language')
  assert(snapSubjectLabel('Maths', CANON) === 'Mathematics', 'Maths → Mathematics')
  assert(snapSubjectLabel('Tech Studies', CANON) === 'Technology Studies', 'Tech Studies → Technology Studies')
  assert(snapSubjectLabel('Home Ec', CANON) === 'Home Economics', 'Home Ec → Home Economics')
  assert(snapSubjectLabel('Zambian Lang', CANON) === 'Zambian Language', 'Zambian Lang → Zambian Language')
  assert(snapSubjectLabel('Integrated Science', CANON) === 'Science', 'legacy Integrated Science → canonical Science')
  // A genuinely different subject stays itself — similar-looking names are not merged.
  assert(snapSubjectLabel('French', CANON) === 'French', 'French is not forced onto a curriculum subject')
})

/* ── candidate double periods ─────────────────────────────────── */

test('consecutive repeats are flagged as candidate doubles; separated repeats are not', () => {
  const raw = {
    days: ['Monday', 'Tuesday'],
    periodCount: 4,
    lessons: [
      { day: 'Monday', period: 1, subject: 'English Language' },
      { day: 'Monday', period: 2, subject: 'English Language' }, // consecutive → candidate
      { day: 'Tuesday', period: 1, subject: 'Mathematics' },
      { day: 'Tuesday', period: 2, subject: 'Science' },
      { day: 'Tuesday', period: 3, subject: 'Mathematics' },      // separated → NOT a candidate
    ],
  }
  const r = normalizeExtracted(raw, { candidates: ['English Language', 'Mathematics', 'Science'] })
  assert(Array.isArray(r.possibleDoubles), 'possibleDoubles is reported')
  assert(r.possibleDoubles.length === 1, `only the consecutive pair is a candidate: ${JSON.stringify(r.possibleDoubles)}`)
  assert(r.possibleDoubles[0].day === 'Monday' && r.possibleDoubles[0].subject === 'English Language',
    'the Monday English pair is the candidate')
  // The slots themselves stay as two separate cells — the teacher confirms the join.
  assert(r.slots.p1.Monday === 'English Language' && r.slots.p2.Monday === 'English Language', 'cells stay singles')
})

/* ── error message classification ────────────────────────────── */

test('describeExtractionFailure: timeout keeps its own message', () => {
  const msg = describeExtractionFailure({ code: 'timeout' })
  assert(/took too long/.test(msg), `expected a timeout message, got: ${msg}`)
})

test('describeExtractionFailure: a 429 blames the AI service, not the file', () => {
  const msg = describeExtractionFailure({ code: 'fetch-error', customErrorData: { status: 429 } })
  assert(/busy/.test(msg), `expected a busy/quota message, got: ${msg}`)
  assert(!/photo|file/i.test(msg) || /isn't a problem with your file/.test(msg),
    `must not blame the upload: ${msg}`)
})

test('describeExtractionFailure: a 5xx status is a service outage, not a file problem', () => {
  const msg = describeExtractionFailure({ code: 'fetch-error', customErrorData: { status: 503 } })
  assert(/isn't a problem with your file/.test(msg), `expected a transport message, got: ${msg}`)
})

test('describeExtractionFailure: api-not-enabled and a bare network error are transport failures', () => {
  const notEnabled = describeExtractionFailure({ code: 'api-not-enabled' })
  const network = describeExtractionFailure({ code: 'error' })
  assert(/isn't a problem with your file/.test(notEnabled), `api-not-enabled: ${notEnabled}`)
  assert(/isn't a problem with your file/.test(network), `bare network error: ${network}`)
})

test('describeExtractionFailure: an unrecognised/content failure keeps the original file-facing message', () => {
  const badJson = describeExtractionFailure(new SyntaxError('Unexpected token < in JSON'))
  const blocked = describeExtractionFailure({ code: 'response-error' })
  const unknown = describeExtractionFailure(undefined)
  assert(/Try a clearer photo/.test(badJson), `bad JSON should read as unreadable: ${badJson}`)
  assert(/Try a clearer photo/.test(blocked), `blocked response should read as unreadable: ${blocked}`)
  assert(/Try a clearer photo/.test(unknown), `unknown error should read as unreadable: ${unknown}`)
})

console.log('')
console.log(`─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) {
  failures.forEach((f) => console.log(`  × ${f.name}\n    ${f.message}`))
  process.exit(1)
}
