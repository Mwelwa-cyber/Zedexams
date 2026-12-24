/**
 * Scheme-of-work export layout guard. Run: node src/engines/export-engine/schemeOfWorkLayout.test.js
 *
 * Pins the properties behind "the table doesn't cover the A4 page and words are
 * cut off": landscape page geometry, full-width fixed columns, real bullets,
 * and a landscape PDF canvas.
 */
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) } catch (err) {
      if (err?.code === 'ERR_MODULE_NOT_FOUND' && /^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier)) {
        return nextResolve(`${specifier}.js`, context)
      }
      throw err
    }
  },
})

const { buildOfficialSchemeOfWorkDocument, columnTwips, CONTENT_WIDTH } = await import('./schemeOfWorkToDocx.js')
const { schemeColumns } = await import('../../shared/utils/schemeFormat.js')
const { unzipDoc } = await import('../../utils/docxExportChecks.js')

for (const curriculum of ['cbc', 'obc']) {
  const w = columnTwips(schemeColumns(curriculum))
  assert.equal(w.reduce((n, x) => n + x, 0), CONTENT_WIDTH, `${curriculum}: columns fill the content width exactly`)
  assert.ok(w.every((x) => x > 600), `${curriculum}: no column narrower than ~11mm`)
}
assert.ok(CONTENT_WIDTH >= 15000, 'content area uses >= 264mm of the 297mm sheet')

const scheme = {
  schemaVersion: '2.0',
  header: { subject: 'Mathematics', grade: 'G4', term: 2, year: 2026 },
  weeks: [{ week: 1, topic: 'T', subtopic: 'S', specificCompetences: ['a'], learningActivities: ['b'], expectedStandard: 'c', methods: ['d'], tlAids: ['e'], references: 'f' }],
}
const { docXml } = await unzipDoc(buildOfficialSchemeOfWorkDocument(scheme))
assert.match(docXml, /<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/, 'page is A4 landscape (297 x 210mm)')
assert.match(docXml, /<w:tblLayout w:type="fixed"/, 'table layout is fixed')
assert.ok(docXml.includes(`w:w="${CONTENT_WIDTH}"`), 'table is the full content width')
assert.match(docXml, /<w:cantSplit/, 'week rows do not split across pages')
assert.ok(!docXml.includes('w:bullet'), 'no Symbol-font default bullets')

// The forecast and the record print on the same grid: fixed columns with real
// widths on every cell, wide enough for "Wednesday" (about 17 mm at 9 pt).
const { buildWeeklyForecastDocument } = await import('./weeklyForecastToDocx.js')
const { buildRecordOfWorkDocument } = await import('./recordOfWorkToDocx.js')
const columnsOf = (xml) => [...xml.matchAll(/<w:gridCol w:w="(\d+)"/g)].map((m) => Number(m[1]))
const day = { day: 'Wednesday', topic: 'T', subtopic: 'S', specificCompetence: 'c', learningActivities: ['a'], expectedStandard: 'e', resources: ['r'], remarks: '' }
for (const curriculum of ['cbc', 'obc']) {
  const { docXml: xml } = await unzipDoc(buildWeeklyForecastDocument({ header: { grade: 'G5', subject: 'Mathematics', curriculum }, days: [day, { ...day, day: 'Friday' }] }))
  const cols = columnsOf(xml)
  assert.match(xml, /<w:tblLayout w:type="fixed"/, `${curriculum} forecast: fixed columns`)
  assert.equal(cols.reduce((n, x) => n + x, 0), CONTENT_WIDTH, `${curriculum} forecast: columns fill the page`)
  assert.ok(cols[0] >= 800 && cols[1] >= 1200, `${curriculum} forecast: WEEK and DAY hold their words`)
  assert.equal((xml.match(/<w:tcW w:type="dxa"/g) || []).length, cols.length * 3, `${curriculum} forecast: every cell has its width`)
}
{
  const { docXml: xml } = await unzipDoc(buildRecordOfWorkDocument({ header: { grade: 'G5' }, weeks: [{ week: '1', weekEnding: '22 Jan 2027', topic: 'T', subtopic: 'S', workDone: ['w'] }] }))
  const cols = columnsOf(xml)
  assert.match(xml, /<w:tblLayout w:type="fixed"/, 'record: fixed columns')
  assert.equal(cols.reduce((n, x) => n + x, 0), CONTENT_WIDTH, 'record: columns fill the page')
  assert.ok(cols[0] >= 800, 'record: WEEK holds its word')
}

assert.match(
  readFileSync(new URL('./schemeOfWorkToPdf.js', import.meta.url), 'utf8'),
  /orientation:\s*'landscape'/,
  'the real-PDF path renders on a landscape canvas',
)
for (const f of ['rubricToPdf.js', 'classTimetableToPdf.js']) {
  assert.match(readFileSync(new URL(`./${f}`, import.meta.url), 'utf8'), /orientation:\s*'landscape'/, `${f}: landscape canvas`)
}
for (const f of ['sbaTaskToDocx', 'recordOfWorkToDocx', 'weeklyForecastToDocx', 'lessonPlanToDocx', 'notesToDocx']) {
  const src = readFileSync(new URL(`./${f}.js`, import.meta.url), 'utf8')
  assert.ok(!/^\s*bullet:\s*\{\s*level/m.test(src), `${f}: no Symbol-font bullets`)
}
console.log('scheme-of-work export layout: all checks passed')
