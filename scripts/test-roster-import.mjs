#!/usr/bin/env node
/**
 * Tests for the class-register roster importer: text/CSV parsing, header
 * detection, positional + bare-name modes, field normalisers, and the CSV
 * template. Pure logic — no Firebase, no DOM.
 * Run: npm run test:roster-import  (also via npm run test:all)
 */

const {
  ROSTER_HEADERS,
  buildRosterCsv,
  GENDERS,
  ROSTER_STATUSES,
  buildRosterCsvTemplate,
  normalizeGender,
  normalizeStatus,
  normalizePhone,
  parseRosterText,
  rowsToRoster,
  validRosterEntries,
  rosterNameKey,
  partitionNewRosterEntries,
  continueListNumbers,
} = await import('../src/utils/rosterImport.js')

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
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed') }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

// ── normalisers ──────────────────────────────────────────────────

console.log('\nnormalisers')

test('normalizeGender maps common synonyms', () => {
  eq(normalizeGender('M'), 'M')
  eq(normalizeGender('male'), 'M')
  eq(normalizeGender('Boy'), 'M')
  eq(normalizeGender('f'), 'F')
  eq(normalizeGender('Female'), 'F')
  eq(normalizeGender('girl'), 'F')
  eq(normalizeGender('x'), 'other')
  eq(normalizeGender(''), null)
  eq(normalizeGender(null), null)
})

test('normalizeStatus defaults blank to active', () => {
  eq(normalizeStatus(''), 'active')
  eq(normalizeStatus('Active'), 'active')
  eq(normalizeStatus('transferred'), 'transferred')
  eq(normalizeStatus('moved'), 'transferred')
  // 'inactive' was the single catch-all for "no longer in the class" before
  // the vocabulary widened; it now reads as the closest true statement.
  eq(normalizeStatus('inactive'), 'withdrawn')
  eq(normalizeStatus('dropped'), 'withdrawn')
  eq(normalizeStatus('graduated'), 'graduated')
  eq(normalizeStatus('deceased'), 'deceased')
  eq(normalizeStatus('nonsense'), 'active')
})

test('normalizePhone keeps + and digits, drops the rest', () => {
  eq(normalizePhone('0977 123 456'), '0977123456')
  eq(normalizePhone('+260-977-123456'), '+260977123456')
  eq(normalizePhone(''), null)
  eq(normalizePhone('   '), null)
})

test('exported enums are stable', () => {
  eq(GENDERS.join(','), 'M,F,other')
  eq(ROSTER_STATUSES.join(','), 'active,transferred,withdrawn,graduated,deceased')
  eq(ROSTER_HEADERS.join(','),
    'learnerNumber,admissionNumber,fullName,gender,parentPhone,admissionDate,status')
})

test('admission number is its own column, not folded into the list number', () => {
  const parsed = rowsToRoster([
    ['No.', 'Adm No.', 'Full name', 'Gender'],
    ['1', 'ADM-001', 'Mary Banda', 'F'],
  ])
  eq(parsed.headerDetected, true)
  eq(parsed.rows[0].entry.learnerNumber, '1')
  eq(parsed.rows[0].entry.admissionNumber, 'ADM-001')
})

test('admission dates are read day-first, as Zambian paperwork writes them', () => {
  const parsed = rowsToRoster([
    ['Name', 'Admission date'],
    ['Mary Banda', '03/04/2026'],
    ['John Phiri', '2026-01-12'],
    ['Grace Mwale', 'sometime last year'],
  ])
  eq(parsed.rows[0].entry.admissionDate, '2026-04-03', '03/04 is 3 April, not 4 March')
  eq(parsed.rows[1].entry.admissionDate, '2026-01-12')
  eq(parsed.rows[2].entry.admissionDate, null, 'an unreadable date is left blank…')
  assert(parsed.rows[2].warnings.some((w) => w.includes('could not be read')), '…and reported')
})

test('a shared admission number is a duplicate even when the names differ', () => {
  const { fresh, duplicates } = partitionNewRosterEntries(
    [{ fullName: 'C. Mulenga', admissionNumber: 'ADM-004' }],
    [{ fullName: 'Chanda Mulenga', admissionNumber: 'ADM-004' }],
  )
  eq(fresh.length, 0)
  eq(duplicates, 1)
})

// ── bare-name paste ──────────────────────────────────────────────

console.log('\nbare-name paste')

test('one name per line → fullName only, all active', () => {
  const parsed = parseRosterText('Mary Banda\nJohn Phiri\nGrace Mwale')
  eq(parsed.headerDetected, false)
  eq(parsed.rows.length, 3)
  eq(parsed.summary.ok, 3)
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
  eq(parsed.rows[0].entry.status, 'active')
  eq(parsed.rows[0].entry.gender, null)
})

test('leading numbering is split into learnerNumber', () => {
  const parsed = parseRosterText('1. Mary Banda\n2) John Phiri\n3 - Grace Mwale\n4  Peter Zulu')
  eq(parsed.rows.length, 4)
  eq(parsed.rows[0].entry.learnerNumber, '1')
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
  eq(parsed.rows[1].entry.learnerNumber, '2')
  eq(parsed.rows[1].entry.fullName, 'John Phiri')
  eq(parsed.rows[3].entry.learnerNumber, '4')
  eq(parsed.rows[3].entry.fullName, 'Peter Zulu')
})

test('blank lines are ignored', () => {
  const parsed = parseRosterText('Mary Banda\n\n\nJohn Phiri\n')
  eq(parsed.rows.length, 2)
})

// ── header mode ──────────────────────────────────────────────────

console.log('\nheader mode')

test('CSV with header maps columns in any order', () => {
  const csv = 'fullName,gender,parentPhone,status,learnerNumber\nMary Banda,F,0977123456,active,1\nJohn Phiri,M,,transferred,2'
  const parsed = parseRosterText(csv)
  eq(parsed.headerDetected, true)
  eq(parsed.rows.length, 2)
  const a = parsed.rows[0].entry
  eq(a.fullName, 'Mary Banda')
  eq(a.gender, 'F')
  eq(a.parentPhone, '0977123456')
  eq(a.status, 'active')
  eq(a.learnerNumber, '1')
  eq(parsed.rows[1].entry.status, 'transferred')
})

test('friendly header synonyms are recognised', () => {
  const csv = 'No.,Pupil Name,Sex,Parent Phone\n1,Mary Banda,F,0977\n2,John Phiri,M,'
  const parsed = parseRosterText(csv)
  eq(parsed.headerDetected, true)
  eq(parsed.rows[0].entry.learnerNumber, '1')
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
  eq(parsed.rows[0].entry.gender, 'F')
})

test('the downloadable template round-trips through the parser', () => {
  const parsed = parseRosterText(buildRosterCsvTemplate())
  eq(parsed.headerDetected, true)
  eq(parsed.summary.error, 0)
  assert(parsed.rows.length >= 3, 'template should include example rows')
})

test('a name kept in separate columns is joined in the order of the sheet', () => {
  const parsed = parseRosterText('No,Surname,First name,Sex,Date of birth,Guardian phone\n1,BANDA,Mary,F,2014-03-02,0977 123 456\n2,PHIRI,,M,,\n3,,Grace,F,,')
  eq(parsed.headerDetected, true)
  eq(parsed.rows.map((r) => r.entry.fullName).join('|'), 'BANDA Mary|PHIRI|Grace')
  eq(parsed.rows.map((r) => r.entry.gender).join(''), 'FMF')
  eq(parsed.rows[0].entry.parentPhone, '0977123456')
  eq(parsed.summary.error, 0)
  const other = parseRosterText('First Name\tOther names\tLast name\nMary\tChola\tBanda')
  eq(other.rows[0].entry.fullName, 'Mary Chola Banda')
  const plain = parseRosterText('Name,Surname\nMary,Banda')
  eq(plain.rows[0].entry.fullName, 'Mary Banda')
})

test('a full name column wins over the separate ones', () => {
  const parsed = parseRosterText('Full name,Surname,Sex\nMary Banda,Banda,F')
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
})

test('headings under a school and class name are found', () => {
  const parsed = parseRosterText('CHILENJE PRIMARY SCHOOL,,\nGrade 5A class list 2027,,\nS/N,Learner’s Name (surname first),Sex\n1,Banda Mary,F\n2,Phiri John,M')
  eq(parsed.rows.length, 2)
  eq(parsed.rows[0].entry.fullName, 'Banda Mary')
  eq(parsed.rows[1].entry.gender, 'M')
})

test('headings are never a learner, even when none names the learners', () => {
  const parsed = parseRosterText('No.,Class members,Sex\n1,Mary Banda,F\n2,John Phiri,M')
  eq(parsed.rows.map((r) => r.entry.fullName).join('|'), 'Mary Banda|John Phiri')
})

test('a plain list of names still has every name in it', () => {
  eq(parseRosterText('Mary Banda\nJohn Phiri').rows.length, 2)
  eq(parseRosterText('Surname Banda,F\nJohn Phiri,M').rows.length, 2)
  eq(parseRosterText('Names\nMary Banda').rows.length, 1)
})

// ── positional (no header) ───────────────────────────────────────

console.log('\npositional mode')

test('tab-separated Excel paste with leading number column', () => {
  const text = '1\tMary Banda\tF\t0977123456\n2\tJohn Phiri\tM\t'
  const parsed = parseRosterText(text)
  eq(parsed.headerDetected, false)
  eq(parsed.rows[0].entry.learnerNumber, '1')
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
  eq(parsed.rows[0].entry.gender, 'F')
  eq(parsed.rows[0].entry.parentPhone, '0977123456')
})

test('comma columns without a number column treat col0 as name', () => {
  const text = 'Mary Banda,F,0977\nJohn Phiri,M,'
  const parsed = parseRosterText(text)
  eq(parsed.headerDetected, false)
  eq(parsed.rows[0].entry.fullName, 'Mary Banda')
  eq(parsed.rows[0].entry.gender, 'F')
})

// ── validation ───────────────────────────────────────────────────

console.log('\nvalidation')

test('missing name is an error row, excluded from valid entries', () => {
  const csv = 'learnerNumber,fullName,gender\n1,Mary Banda,F\n2,,M'
  const parsed = parseRosterText(csv)
  eq(parsed.summary.error, 1)
  eq(parsed.summary.ok, 1)
  const valid = validRosterEntries(parsed)
  eq(valid.length, 1)
  eq(valid[0].fullName, 'Mary Banda')
})

test('unrecognised gender warns but still imports as other', () => {
  const csv = 'fullName,gender\nMary Banda,unicorn'
  const parsed = parseRosterText(csv)
  eq(parsed.rows[0].status, 'warning')
  eq(parsed.rows[0].entry.gender, 'other')
  eq(validRosterEntries(parsed).length, 1)
})

test('rowsToRoster handles an empty grid', () => {
  const parsed = rowsToRoster([])
  eq(parsed.rows.length, 0)
  eq(parsed.summary.total, 0)
})

// ── duplicate detection ──────────────────────────────────────────

console.log('\nduplicate detection')

test('rosterNameKey collapses case + whitespace', () => {
  eq(rosterNameKey('  Mary   Banda '), 'mary banda')
  eq(rosterNameKey('MARY BANDA'), 'mary banda')
  eq(rosterNameKey(null), '')
})

test('existing names are skipped, new ones kept', () => {
  const existing = [{ fullName: 'Mary Banda', linkedUid: null }]
  const { fresh, duplicates } = partitionNewRosterEntries(
    [{ fullName: 'mary  banda' }, { fullName: 'John Phiri' }],
    existing,
  )
  eq(duplicates, 1)
  eq(fresh.length, 1)
  eq(fresh[0].fullName, 'John Phiri')
})

test('linkedUid match is a duplicate even when names differ', () => {
  const existing = [{ fullName: 'Old Name', linkedUid: 'uid-1' }]
  const { fresh, duplicates } = partitionNewRosterEntries(
    [{ fullName: 'New Name', linkedUid: 'uid-1' }, { fullName: 'Other', linkedUid: 'uid-2' }],
    existing,
  )
  eq(duplicates, 1)
  eq(fresh.length, 1)
  eq(fresh[0].linkedUid, 'uid-2')
})

test('repeats WITHIN one import are de-duplicated', () => {
  const { fresh, duplicates } = partitionNewRosterEntries(
    [{ fullName: 'Grace Mwale' }, { fullName: 'grace mwale' }, { fullName: 'Grace Mwale' }],
    [],
  )
  eq(duplicates, 2)
  eq(fresh.length, 1)
})

test('empty / non-array inputs never throw', () => {
  eq(partitionNewRosterEntries([], []).fresh.length, 0)
  eq(partitionNewRosterEntries(undefined, undefined).duplicates, 0)
  eq(partitionNewRosterEntries([{ fullName: 'A' }]).fresh.length, 1)
})

// ── downloading the list ─────────────────────────────────────────

console.log('\ndownload list')

test('a downloaded list reads back in as the same learners', () => {
  const csv = buildRosterCsv([
    { learnerNumber: '1', admissionNumber: 'ADM-001', fullName: 'Bwalya Banda', gender: 'F', parentPhone: '0977410223', admissionDate: '2027-01-11', status: 'active' },
    { learnerNumber: '2', admissionNumber: '', fullName: 'Tembo, Kondwani', gender: 'M', parentPhone: '', admissionDate: '', status: 'transferred' },
  ])
  eq(csv.split('\n')[0], ROSTER_HEADERS.join(','))
  assert(csv.includes('"Tembo, Kondwani"'), 'a comma in a name is quoted')
  const parsed = parseRosterText(csv)
  eq(parsed.headerDetected, true)
  eq(parsed.rows.length, 2)
  eq(parsed.rows[0].entry.fullName, 'Bwalya Banda')
  eq(parsed.rows[0].entry.admissionNumber, 'ADM-001')
  eq(parsed.rows[0].entry.gender, 'F')
  eq(parsed.rows[0].entry.admissionDate, '2027-01-11')
  eq(parsed.rows[1].entry.fullName, 'Tembo, Kondwani')
  eq(parsed.rows[1].entry.status, 'transferred')
})

test('a learner with no list number gets their place in the list, and empty input still has headings', () => {
  const csv = buildRosterCsv([{ fullName: 'A B' }, { fullName: 'C D' }])
  eq(csv.split('\n')[2].split(',')[0], '2')
  eq(buildRosterCsv(undefined), ROSTER_HEADERS.join(',') + '\n')
})

test('a real Excel date arrives as a day number and is read as a date', () => {
  const grid = [['Full name', 'Admission date'], ['Alex Lobela', '46034'], ['Naomi Chipeta', '46034.5']]
  const parsed = rowsToRoster(grid)
  eq(parsed.rows[0].entry.admissionDate, '2026-01-12')
  eq(parsed.rows[1].entry.admissionDate, '2026-01-12')
  eq(parsed.rows[0].status, 'ok')
  // A workbook made on an old Mac counts from 1904.
  eq(rowsToRoster([grid[0], ['Alex Lobela', '44572']], { date1904: true }).rows[0].entry.admissionDate, '2026-01-12')
})

test('a column headed only "Learner" is the names, unless another one is', () => {
  const names = (grid) => rowsToRoster(grid).rows.map((r) => `${r.entry.learnerNumber || ''}/${r.entry.fullName}`).join()
  eq(names([['Learner', 'Sex', 'Village'], ['Mary Banda', 'F', 'Chawama'], ['John Phiri', 'M', 'Kanyama']]), '/Mary Banda,/John Phiri')
  eq(names([['No.', 'Learner', 'Village'], ['1', 'Mary Banda', 'Chawama'], ['2', 'John Phiri', 'Kanyama']]), '1/Mary Banda,2/John Phiri')
  eq(names([['Learner', 'Name'], ['1', 'Mary Banda'], ['2', 'John Phiri']]), '1/Mary Banda,2/John Phiri')
})

test('a second numbered list carries on after the class, and never repeats a number', () => {
  const nums = (list, taken) => continueListNumbers(list.map((n) => ({ learnerNumber: n })), taken).map((e) => e.learnerNumber).join()
  eq(nums(['1', '2', '3'], ['1', '2', '3', '4']), '5,6,7')
  eq(nums(['5', '6'], ['1', '2', '3', '4']), '5,6')
  eq(nums(['1', '', '2'], ['1', '2', '–']), '3,,4')
  eq(nums(['1', '2'], []), '1,2')
})

// ── summary ──────────────────────────────────────────────────────

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  - ${f.name}: ${f.message}`))
  process.exit(1)
}
